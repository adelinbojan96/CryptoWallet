import secrets
from datetime import datetime, timezone
import os
import json
import subprocess
import atexit
import traceback
import uuid
import requests
import redis
import pika
import psycopg2
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from pymongo import MongoClient
from dotenv import load_dotenv
from web3 import Web3
import ecies
from decimal import Decimal
from coincurve import PrivateKey as CCPrivateKey

load_dotenv()

client = MongoClient(os.environ.get("MONGO_URI"))
db = client["CryptoWalletDB"]

w3 = Web3(Web3.HTTPProvider(os.environ.get("WEB3_PROVIDER")))
private_key = os.environ.get("PRIVATE_KEY")
my_address = os.environ.get("MY_ADDRESS")
contract_address = os.environ.get("EXCHANGE_ADDRESS")

r = redis.Redis(host=os.getenv("REDIS_HOST", "localhost"), port=6379, db=0, decode_responses=True)

priv_key_bytes = bytes.fromhex(private_key.replace('0x', ''))
pool_public_key = "0x" + CCPrivateKey(priv_key_bytes).public_key.format(False).hex()

base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
try:
    with open(os.path.join(base_dir, "ZkPrivacyExchange_abi.json"), "r") as f:
        exchange_abi = json.load(f)
except:
    with open("ZkPrivacyExchange_abi.json", "r") as f:
        exchange_abi = json.load(f)

exchange_contract = w3.eth.contract(address=contract_address, abi=exchange_abi)

hash_proc = subprocess.Popen(["node", "hash_daemon.js"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
atexit.register(lambda: hash_proc.terminate())


def get_commitment(token_id, balance, salt, nonce):
    hash_proc.stdin.write(f"commit {token_id} {balance} {salt} {nonce}\n")
    hash_proc.stdin.flush()
    return hash_proc.stdout.readline().strip()

def hash_nodes(left, right):
    hash_proc.stdin.write(f"hash {left} {right}\n")
    hash_proc.stdin.flush()
    return hash_proc.stdout.readline().strip()

def build_tree_and_root(leaves):
    current_level = leaves.copy()
    for _ in range(8):
        next_level = []
        for i in range(0, len(current_level), 2):
            next_level.append(hash_nodes(current_level[i], current_level[i+1]))
        current_level = next_level
    return current_level[0]

def get_merkle_proof(leaves, index):
    proof, indices = [], []
    idx = index
    current_level = leaves.copy()
    for _ in range(8):
        indices.append(idx % 2)
        proof.append(current_level[idx + 1] if idx % 2 == 0 else current_level[idx - 1])
        next_level = [hash_nodes(current_level[i], current_level[i+1]) for i in range(0, len(current_level), 2)]
        current_level = next_level
        idx //= 2
    return proof, indices

def submit_client_proof_to_blockchain(proof, pub_signals, enc_sender, enc_receiver):
    pA = [int(proof["pi_a"][0]), int(proof["pi_a"][1])]
    pB = [[int(proof["pi_b"][0][1]), int(proof["pi_b"][0][0])], [int(proof["pi_b"][1][1]), int(proof["pi_b"][1][0])]]
    pC = [int(proof["pi_c"][0]), int(proof["pi_c"][1])]
    
    pub_sigs = [int(x) for x in pub_signals]

    enc_s_bytes = bytes.fromhex(enc_sender.replace('0x', ''))
    enc_r_bytes = bytes.fromhex(enc_receiver.replace('0x', ''))

    tx = exchange_contract.functions.executePrivateTrade(
        pA, pB, pC, pub_sigs, enc_s_bytes, enc_r_bytes
    ).build_transaction({
        "chainId": w3.eth.chain_id,
        "gasPrice": w3.eth.gas_price,
        "gas": 3000000,
        "from": my_address,
        "nonce": w3.eth.get_transaction_count(my_address)
    })
    
    signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
    tx_receipt = w3.eth.send_raw_transaction(signed_tx.raw_transaction)
    
    receipt = w3.eth.wait_for_transaction_receipt(tx_receipt)
    if receipt.status == 0:
        raise Exception("Transaction execution failed on-chain (Revert)")
        
    return tx_receipt.hex()

@csrf_exempt
def get_pool_status(request):
    try:
        token_id = int(request.GET.get('token_id', 0))
        pool_acc = db.accounts.find_one({"user_id": 0, "token_id": token_id})
        
        if not pool_acc:
            return JsonResponse({"status": "error", "message": f"Pool account for token {token_id} not found."}, status=404)

        first_empty = db.accounts.find_one({"user_id": -1, "account_id": {"$mod": [32, 0]}})
        
        leaves = [get_commitment(i % 32, "0", "0", 0) for i in range(256)]
        for acc in db.accounts.find({"account_id": {"$lt": 256}}):
            leaves[acc["account_id"]] = acc["commitment"]

        return JsonResponse({
            "status": "success",
            "pool_account_id": pool_acc["account_id"],
            "token_id": token_id,
            "encrypted_state": pool_acc["encrypted_state"],
            "leaves": leaves,
            "first_empty_id": first_empty["account_id"] if first_empty else 32
        })
    except Exception as e:
        return JsonResponse({"status": "error", "message": str(e)}, status=500)

@csrf_exempt
def zk_register_with_proof(request):
    data = json.loads(request.body)
    try:
        tx_hash = submit_client_proof_to_blockchain(data["proof"], data["publicSignals"], data["enc_sender"], data["enc_receiver"])

        db.accounts.update_one({"account_id": data["s_id"]}, {"$set": {"commitment": data["new_s_comm"], "encrypted_state": data["enc_sender"]}})
        db.accounts.update_one({"account_id": data["r_id"]}, {"$set": {
            "commitment": data["new_r_comm"], "encrypted_state": data["enc_receiver"],
            "user_id": int(data["user_id"]), "public_key": data["public_key"]
        }})

        for i in range(1, 32):
            db.accounts.update_one({"account_id": data["r_id"] + i}, {"$set": {"user_id": int(data["user_id"]), "public_key": data["public_key"]}})

        db.merkle_tree.update_one({}, {"$set": {"root": str(data["publicSignals"][0])}})
        return JsonResponse({"status": "success", "tx_hash": tx_hash})
    except Exception as e:
        traceback.print_exc()
        return JsonResponse({"status": "error", "message": str(e)}, status=500)

@csrf_exempt
def initiate_transfer(request):
    if request.method != "POST":
        return JsonResponse({"error": "POST required"}, status=400)
    try:
        data = json.loads(request.body)
        pending_id = str(uuid.uuid4())

        pending_doc = {
            "pending_id": pending_id,
            "sender_id": data["sender_id"],
            "receiver_id": data["receiver_id"],
            "encrypted_payload": data["encrypted_payload"],
            "sender_address": data["sender_address"],
            "token_id": int(data.get("token_id", 0)),
            "sender_current_balance": data.get("sender_current_balance", "0"),
            "sender_salt": data.get("sender_salt", "0"),
            "sender_nonce": data.get("sender_nonce", 0),
            "status": "pending",
            "timestamp": datetime.now(timezone.utc).isoformat()
        }

        rabbitmq_host = os.getenv("RABBITMQ_HOST", "rabbitmq")
        connection = pika.BlockingConnection(pika.ConnectionParameters(host=rabbitmq_host))
        channel = connection.channel()
        queue_name = f"pending_transfers_user_{data['receiver_id']}"

        channel.queue_declare(queue=queue_name, durable=True, arguments={'x-message-ttl': 172800000})
        channel.basic_publish(exchange='', routing_key=queue_name, body=json.dumps(pending_doc), properties=pika.BasicProperties(delivery_mode=2))
        connection.close()

        return JsonResponse({"status": "success", "pending_id": pending_id})
    except Exception as e:
        return JsonResponse({"status": "error", "message": str(e)}, status=500)

@csrf_exempt
def accept_transfer(request):
    data = json.loads(request.body)
    try:
        tx_hash = submit_client_proof_to_blockchain(data["proof"], data["publicSignals"], data["enc_sender"], data["enc_receiver"])

        db.accounts.update_one({"account_id": int(data["sender_account_id"])}, {"$set": {"commitment": data["new_s_comm"], "encrypted_state": data["enc_sender"]}})
        db.accounts.update_one({"account_id": int(data["receiver_account_id"])}, {"$set": {"commitment": data["new_r_comm"], "encrypted_state": data["enc_receiver"]}})
        
        db.merkle_tree.update_one({}, {"$set": {"root": str(data["publicSignals"][0])}})
        return JsonResponse({"status": "success", "tx_hash": tx_hash})
    except Exception as e:
        traceback.print_exc()
        return JsonResponse({"status": "error", "message": str(e)}, status=500)

@csrf_exempt
def execute_zk_trade(request):
    if request.method != "POST":
        return JsonResponse({"error": "POST required"}, status=400)
    try:
        data = json.loads(request.body)
        s_id = int(data["s_id"])
        r_id = int(data["r_id"])
        
        tx_hash = submit_client_proof_to_blockchain(data["proof"], data["publicSignals"], data["enc_sender"], data["enc_receiver"])

        db.accounts.update_one({"account_id": s_id}, {"$set": {"commitment": str(data["new_s_comm"]), "encrypted_state": data["enc_sender"]}})
        db.accounts.update_one({"account_id": r_id}, {"$set": {"commitment": str(data["new_r_comm"]), "encrypted_state": data["enc_receiver"]}})
        db.merkle_tree.update_one({}, {"$set": {"root": str(data["publicSignals"][0])}})

        return JsonResponse({"status": "success", "tx_hash": tx_hash, "new_root": str(data["publicSignals"][0])})
    except Exception as e:
        traceback.print_exc()
        return JsonResponse({"status": "error", "message": str(e)}, status=500)

@csrf_exempt
def balance_view(request, user_id):
    if request.method != "GET":
        return JsonResponse({"error": "GET required"}, status=400)
    try:
        usd_account = db.accounts.find_one({"user_id": int(user_id), "token_id": 0})
        enc_state = usd_account.get("encrypted_state", "") if usd_account else ""
        return JsonResponse({"status": "success", "user_id": user_id, "encrypted_usd_state": enc_state})
    except Exception as e:
        return JsonResponse({"status": "error", "message": str(e)}, status=500)

@csrf_exempt
def currencies_view(request, user_id):
    if request.method != "GET":
        return JsonResponse({"error": "GET required"}, status=400)
    try:
        db_url = os.environ.get("SUPABASE_DB_URL")
        user_assets = list(db.accounts.find({"user_id": int(user_id), "token_id": {"$ne": 0}}))

        conn = psycopg2.connect(db_url)
        cursor = conn.cursor()
        cursor.execute("SELECT token_id, slug, ticker, name FROM tokens WHERE is_active = TRUE AND token_id != 0;")
        db_tokens = {row[0]: {"slug": row[1], "ticker": row[2].upper(), "name": row[3]} for row in cursor.fetchall()}
        conn.close()

        assets_data = []
        ui_colors = ["#F7931A", "#627EEA", "#14F195", "#2A5ADA", "#8247E5"]

        for acc in user_assets:
            t_id = acc.get("token_id")
            token_info = db_tokens.get(t_id)

            if token_info:
                slug = token_info["slug"]
                redis_data = r.get(f"price:{slug}")
                current_price = 0.0
                image_url = ""

                if redis_data:
                    try:
                        parsed_data = json.loads(redis_data)
                        current_price = float(parsed_data.get("current_price", 0))
                        image_url = parsed_data.get("image", "")
                    except:
                        pass

                assets_data.append({
                    "token_id": t_id,
                    "name": token_info["name"],
                    "ticker": token_info["ticker"],
                    "color": ui_colors[t_id % len(ui_colors)],
                    "current_price": current_price,
                    "image": image_url,
                    "encrypted_state": acc.get("encrypted_state", "")
                })
        return JsonResponse({"status": "success", "assets": assets_data})
    except Exception as e:
        traceback.print_exc()
        return JsonResponse({"status": "error", "message": str(e)}, status=500)

@csrf_exempt
def get_merkle_leaves(request):
    if request.method != "GET":
        return JsonResponse({"error": "GET required"}, status=400)
    try:
        accounts_cursor = db.accounts.find({"account_id": {"$lt": 256}})
        zero_comm = get_commitment(0, 0, 0, 0)
        leaves = [zero_comm] * 256
        mappings = {}

        for acc in accounts_cursor:
            leaves[acc["account_id"]] = acc["commitment"]
            u_id = acc.get("user_id")
            t_id = acc.get("token_id")
            if u_id is not None and t_id is not None:
                mappings[f"{u_id}_{t_id}"] = acc["account_id"]

        return JsonResponse({"status": "success", "leaves": leaves, "mappings": mappings})
    except Exception as e:
        traceback.print_exc()
        return JsonResponse({"status": "error", "message": str(e)}, status=500)

@csrf_exempt
def get_transfer_proofs(request):
    data = json.loads(request.body)
    s_idx = int(data['sender_account_id'])
    r_idx = int(data['receiver_account_id'])
    amount = int(data['amount'])
    token_id = int(data.get('token_id', 0))
    sender_balance = int(data['sender_balance'])
    sender_salt = data['sender_salt']
    sender_nonce = int(data['sender_nonce'])

    accounts_cursor = db.accounts.find({"account_id": {"$lt": 256}}).sort("account_id", 1)
    zero_comm = get_commitment(0, 0, 0, 0)
    leaves = [zero_comm] * 256
    for acc in accounts_cursor:
        leaves[acc["account_id"]] = acc["commitment"]

    s_proof, s_indices = get_merkle_proof(leaves, s_idx)
    root = build_tree_and_root(leaves)

    new_s_balance = sender_balance - amount
    new_s_nonce = sender_nonce + 1
    new_s_comm = get_commitment(token_id, new_s_balance, sender_salt, new_s_nonce)

    mid_leaves = leaves.copy()
    mid_leaves[s_idx] = new_s_comm

    r_proof, r_indices = get_merkle_proof(mid_leaves, r_idx)

    return JsonResponse({
        "oldRoot": str(root),
        "senderProof": [str(x) for x in s_proof],
        "senderIndices": [str(x) for x in s_indices],
        "receiverProof": [str(x) for x in r_proof],
        "receiverIndices": [str(x) for x in r_indices]
    })

@csrf_exempt
def zk_register_empty(request):
    if request.method != "POST":
        return JsonResponse({"error": "POST required"}, status=400)
    try:
        data = json.loads(request.body)
        user_id = int(data["user_id"])
        pub_key = data["public_key"]

        first_empty = db.accounts.find_one({"user_id": -1, "account_id": {"$mod": [32, 0]}})
        if not first_empty:
            return JsonResponse({"status": "error", "message": "No empty slots available in the Merkle Tree"}, status=400)

        r_idx = first_empty["account_id"]

        empty_state = json.dumps({"balance": "0", "salt": "0", "nonce": 0}).encode('utf-8')
        enc_state = ecies.encrypt(pub_key.replace('0x', ''), empty_state).hex()

        for i in range(32):
            db.accounts.update_one(
                {"account_id": r_idx + i},
                {"$set": {
                    "user_id": user_id,
                    "public_key": pub_key,
                    "encrypted_state": enc_state
                }}
            )

        return JsonResponse({"status": "success", "message": "Registered empty user successfully", "account_id": r_idx})
    except Exception as e:
        traceback.print_exc()
        return JsonResponse({"status": "error", "message": str(e)}, status=500)
