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
import ecies
import time
import redis.exceptions

from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from pymongo import MongoClient
from dotenv import load_dotenv
from web3 import Web3
from decimal import Decimal
from coincurve import PrivateKey as CCPrivateKey
from eth_account.messages import encode_defunct

load_dotenv()

client = MongoClient(os.environ.get("MONGO_URI"))
db = client["CryptoWalletDB"]

# signals from zkp
OLD_ROOT_IDX = 7
NEW_ROOT_IDX = 0
S_COMM_IDX = 3
R_COMM_IDX = 4
NULLIFIER_IDX = 5
TIMEZONE_OFFSET_MS = 10800000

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


def safe_hash_command(command):
    global hash_proc
    max_retries = 3
    
    for attempt in range(max_retries):
        try:
            if hash_proc is None or hash_proc.poll() is not None:
                hash_proc = subprocess.Popen(["node", "hash_daemon.js"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
                time.sleep(0.2) 
                
            hash_proc.stdin.write(command + "\n")
            hash_proc.stdin.flush()
            result = hash_proc.stdout.readline().strip()
            
            if result:
                return result
            else:
                raise Exception("Empty response from hash daemon")
                
        except Exception as e:
            print(f"Hash daemon error (attempt {attempt+1}/{max_retries}): {e}")
            if hash_proc:
                hash_proc.terminate()
            hash_proc = None 
            
            if attempt == max_retries - 1:
                return "ERROR"
            time.sleep(0.3) 

def get_commitment(token_id, balance, salt, nonce):
    res = safe_hash_command(f"commit {token_id} {balance} {salt} {nonce}")
    if res == "ERROR": raise Exception("Hash Daemon Failure")
    return res

def hash_nodes(left, right):
    res = safe_hash_command(f"hash {left} {right}")
    if res == "ERROR": raise Exception("Hash Daemon Failure")
    return res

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
        pool_acc = db.accounts.find_one({"account_id": token_id})
        
        if not pool_acc:
            return JsonResponse({"status": "error", "message": f"Pool account for token {token_id} not found."}, status=404)
        zero_comm = get_commitment(0, "0", "0", 0)
        first_empty = db.accounts.find_one({"commitment": zero_comm})
        
        leaves = [get_commitment(0, "0", "0", 0) for _ in range(256)]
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
    try:
        body = json.loads(request.body)
        zk_data = body.get("data", body)

        signed_message = body.get("signed_message")
        user_signature = body.get("signature")
        claimed_address = body.get("wallet_address")

        if not signed_message or not user_signature:
             return JsonResponse({"status": "error", "message": "Missing signature!"}, status=400)

        message_hash = encode_defunct(text=signed_message)
        recovered_address = w3.eth.account.recover_message(message_hash, signature=user_signature)

        if recovered_address.lower() != claimed_address.lower():
            return JsonResponse({"status": "error", "message": "Invalid signature!"}, status=403)

        try:
            msg_timestamp = int(signed_message.split(':')[-1])
            server_time = int(time.time() * 1000) - TIMEZONE_OFFSET_MS
            diff = abs(server_time - msg_timestamp)

            if diff > 180000:
                return JsonResponse({"status": "error", "message": "Signature expired!"}, status=403)
        except:
            return JsonResponse({"status": "error", "message": "Invalid format!"}, status=400)

        try:
            with r.lock("zk_global_tx_lock", timeout=30, blocking_timeout=15):
                if r.exists(f"used_sig:{user_signature}"):
                    return JsonResponse({"status": "error", "message": "Replay attack detected!"}, status=403)

                s_id_raw = zk_data.get("s_id")
                try:
                    s_id_int = int(s_id_raw)
                except (TypeError, ValueError):
                    s_id_int = -1

                root_doc = db.merkle_tree.find_one()
                if root_doc.get("root") != str(zk_data["publicSignals"][OLD_ROOT_IDX]):
                    return JsonResponse({"status": "error", "message": "Root changed!"}, status=400)

                tx_hash = submit_client_proof_to_blockchain(zk_data["proof"], zk_data["publicSignals"], zk_data["enc_sender"], zk_data["enc_receiver"])

                db.accounts.update_one({"account_id": zk_data["s_id"]}, {"$set": {"commitment": str(zk_data["publicSignals"][S_COMM_IDX]), "encrypted_state": zk_data["enc_sender"]}})

                target_r_id = int(zk_data["r_id"])
                
                db.accounts.update_one({"account_id": target_r_id}, {"$set": {
                    "commitment": str(zk_data["publicSignals"][R_COMM_IDX]),
                    "encrypted_state": zk_data["enc_receiver"]
                }})

                db.merkle_tree.update_one({}, {"$set": {"root": str(zk_data["publicSignals"][NEW_ROOT_IDX])}})

                r.setex(f"used_sig:{user_signature}", 120, "1")
                return JsonResponse({"status": "success", "tx_hash": tx_hash})

        except redis.exceptions.LockError:
            return JsonResponse({"status": "error", "message": "Network busy"}, status=503)

    except Exception as e:
        traceback.print_exc()
        return JsonResponse({"status": "error", "message": str(e)}, status=500)

@csrf_exempt
def initiate_transfer(request):
    if request.method != "POST":
        return JsonResponse({"error": "POST required"}, status=400)
    try:
        data = json.loads(request.body)

        signed_message = data.get("signed_message")
        user_signature = data.get("signature")
        claimed_address = data.get("sender_address")

        if not signed_message or not user_signature:
             return JsonResponse({"status": "error", "message": "Missing signature!"}, status=400)

        recovered_address = w3.eth.account.recover_message(encode_defunct(text=signed_message), signature=user_signature)
        if recovered_address.lower() != claimed_address.lower():
            return JsonResponse({"status": "error", "message": "Invalid signature! Spam detected."}, status=403)

        try:
            msg_timestamp = int(signed_message.split(':')[-1])
            server_time = int(time.time() * 1000) - TIMEZONE_OFFSET_MS
            diff = abs(server_time - msg_timestamp)

            if diff > 180000:
                return JsonResponse({"status": "error", "message": "Signature expired!"}, status=403)
            if r.exists(f"used_notif_sig:{user_signature}"):
                return JsonResponse({"status": "error", "message": "Notification already sent!"}, status=403)
        except:
            return JsonResponse({"status": "error", "message": "Invalid format!"}, status=400)

        r.setex(f"used_notif_sig:{user_signature}", 120, "1")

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
    if request.method != "POST":
        return JsonResponse({"error": "POST required"}, status=400)

    try:
        body = json.loads(request.body)
        zk_data = body.get("data", body)
        r_id = int(zk_data["receiver_account_id"])

        signed_message = body.get("signed_message")
        user_signature = body.get("signature")
        claimed_address = body.get("wallet_address")

        if not signed_message or not user_signature:
             return JsonResponse({"status": "error", "message": "Missing signature for P2P acceptance!"}, status=400)

        message_hash = encode_defunct(text=signed_message)
        recovered_address = w3.eth.account.recover_message(message_hash, signature=user_signature)

        if recovered_address.lower() != claimed_address.lower():
            return JsonResponse({"status": "error", "message": "Invalid signature! Hacker detected."}, status=403)

        try:
            msg_timestamp = int(signed_message.split(':')[-1])
            server_time = int(time.time() * 1000) - TIMEZONE_OFFSET_MS
            diff = abs(server_time - msg_timestamp)

            if diff > 180000:
                return JsonResponse({"status": "error", "message": "Signature expired! Request a new one."}, status=403)
        except Exception:
            return JsonResponse({"status": "error", "message": "Invalid signed message format! Expected timestamp."}, status=400)

        try:
            with r.lock("zk_global_tx_lock", timeout=30, blocking_timeout=15):
                if r.exists(f"used_sig:{user_signature}"):
                    return JsonResponse({"status": "error", "message": "Replay attack detected! Signature already used."}, status=403)

                receiver_acc = db.accounts.find_one({"account_id": r_id})
                if not receiver_acc or receiver_acc.get("wallet_address", "") != recovered_address.lower():
                    return JsonResponse({"status": "error", "message": "Only the true recipient can claim these funds!"}, status=403)

                root_doc = db.merkle_tree.find_one()
                if root_doc.get("root") != str(zk_data["publicSignals"][OLD_ROOT_IDX]):
                    return JsonResponse({"status": "error", "message": "Transaction declined: Root has changed. Regenerate proof!"}, status=400)

                tx_hash = submit_client_proof_to_blockchain(
                    zk_data["proof"],
                    zk_data["publicSignals"],
                    zk_data["enc_sender"],
                    zk_data["enc_receiver"]
                )

                db.accounts.update_one({"account_id": int(zk_data["sender_account_id"])}, {"$set": {"commitment": str(zk_data["publicSignals"][S_COMM_IDX]), "encrypted_state": zk_data["enc_sender"]}})
                db.accounts.update_one({"account_id": r_id}, {"$set": {"commitment": str(zk_data["publicSignals"][R_COMM_IDX]), "encrypted_state": zk_data["enc_receiver"]}})

                if "enc_pool" in zk_data:
                    pool_comm = str(zk_data["publicSignals"][7]) if len(zk_data["publicSignals"]) > 7 else "0"
                    db.accounts.update_one(
                        {"user_id": 0, "token_id": int(zk_data.get("token_id", 0))},
                        {"$set": {
                            "commitment": pool_comm,
                            "encrypted_state": zk_data["enc_pool"]
                        }}
                    )

                db.merkle_tree.update_one({}, {"$set": {"root": str(zk_data["publicSignals"][NEW_ROOT_IDX])}})

                r.setex(f"used_sig:{user_signature}", 120, "1")

                return JsonResponse({"status": "success", "tx_hash": tx_hash})

        except redis.exceptions.LockError:
            return JsonResponse({"status": "error", "message": "Network is busy. Please try again in a few seconds."}, status=503)

    except Exception as e:
        traceback.print_exc()
        return JsonResponse({"status": "error", "message": str(e)}, status=500)

@csrf_exempt
def execute_zk_trade(request):
    if request.method != "POST":
        return JsonResponse({"error": "POST required"}, status=400)
    try:
        body = json.loads(request.body)
        zk_data = body.get("data", body)
        s_id = int(zk_data["s_id"])
        r_id = int(zk_data["r_id"])

        signed_message = body.get("signed_message")
        user_signature = body.get("signature")
        claimed_address = body.get("wallet_address")

        message_hash = encode_defunct(text=signed_message)
        recovered_address = w3.eth.account.recover_message(message_hash, signature=user_signature)

        if recovered_address.lower() != claimed_address.lower():
            return JsonResponse({"status": "error", "message": "Invalid signature!"}, status=403)

        try:
            with r.lock("zk_global_tx_lock", timeout=30, blocking_timeout=15):

                if r.exists(f"used_sig:{user_signature}"):
                    return JsonResponse({"status": "error", "message": "Transaction already processed!"}, status=403)

                msg_timestamp = int(signed_message.split(':')[-1])
                server_time = int(time.time() * 1000) - TIMEZONE_OFFSET_MS
                diff = abs(server_time - msg_timestamp)

                if diff > 180000:
                    return JsonResponse({"status": "error", "message": "Signature expired!"}, status=403)

                root_doc = db.merkle_tree.find_one()
                if root_doc.get("root") != str(zk_data["publicSignals"][OLD_ROOT_IDX]):
                    return JsonResponse({"status": "error", "message": "Root has changed. Regenerate proof!"}, status=400)

                tx_hash = submit_client_proof_to_blockchain(zk_data["proof"], zk_data["publicSignals"], zk_data["enc_sender"], zk_data["enc_receiver"])

                db.accounts.update_one({"account_id": s_id}, {"$set": {"commitment": str(zk_data["publicSignals"][S_COMM_IDX]), "encrypted_state": zk_data["enc_sender"]}})
                db.accounts.update_one({"account_id": r_id}, {"$set": {"commitment": str(zk_data["publicSignals"][R_COMM_IDX]), "encrypted_state": zk_data["enc_receiver"]}})
                db.merkle_tree.update_one({}, {"$set": {"root": str(zk_data["publicSignals"][NEW_ROOT_IDX])}})

                r.setex(f"used_sig:{user_signature}", 120, "1")

                return JsonResponse({"status": "success", "tx_hash": tx_hash, "new_root": str(zk_data["publicSignals"][NEW_ROOT_IDX])})

        except redis.exceptions.LockError:
            return JsonResponse({"status": "error", "message": "Network is busy. Please try again."}, status=503)

    except Exception as e:
        traceback.print_exc()
        return JsonResponse({"status": "error", "message": str(e)}, status=500)

@csrf_exempt
def public_tokens_view(request):
    if request.method != "GET":
        return JsonResponse({"error": "GET required"}, status=400)
    try:
        db_url = os.environ.get("SUPABASE_DB_URL")
        conn = psycopg2.connect(db_url)
        cursor = conn.cursor()
        cursor.execute("SELECT token_id, slug, ticker, name FROM tokens WHERE is_active = TRUE;")
        
        tokens_info = []
        ui_colors = ["#22C55E", "#F7931A", "#627EEA", "#14F195", "#2A5ADA", "#8247E5"]

        for row in cursor.fetchall():
            t_id, slug, ticker, name = row
            
            # price from redis
            redis_data = r.get(f"price:{slug}")
            current_price = 1.0 if t_id == 0 else 0.0 
            image_url = ""

            if redis_data and t_id != 0:
                try:
                    parsed_data = json.loads(redis_data)
                    current_price = float(parsed_data.get("current_price", 0))
                    image_url = parsed_data.get("image", "")
                except:
                    pass

            tokens_info.append({
                "token_id": t_id,
                "name": name,
                "ticker": ticker.upper(),
                "color": ui_colors[t_id % len(ui_colors)],
                "current_price": current_price,
                "image": image_url
            })
            
        conn.close()
        return JsonResponse({"status": "success", "tokens": tokens_info})
    except Exception as e:
        traceback.print_exc()
        return JsonResponse({"status": "error", "message": str(e)}, status=500)

@csrf_exempt
def get_merkle_leaves(request):
    if request.method != "GET":
        return JsonResponse({"error": "GET required"}, status=400)
    try:
        accounts_cursor = db.accounts.find({"account_id": {"$lt": 256}}).sort("account_id", 1)
        leaves = [acc["commitment"] for acc in accounts_cursor]

        return JsonResponse({"status": "success", "leaves": leaves})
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
    old_root = build_tree_and_root(leaves)

    new_s_balance = sender_balance - amount
    new_s_nonce = sender_nonce + 1
    new_s_comm = get_commitment(token_id, new_s_balance, sender_salt, new_s_nonce)

    mid_leaves = leaves.copy()
    mid_leaves[s_idx] = new_s_comm

    r_proof, r_indices = get_merkle_proof(mid_leaves, r_idx)

    return JsonResponse({
        "oldRoot": str(old_root),
        "senderProof": [str(x) for x in s_proof],
        "senderIndices": [str(x) for x in s_indices],
        "receiverProof": [str(x) for x in r_proof],
        "receiverIndices": [str(x) for x in r_indices]
    })

@csrf_exempt
def sync_accounts(request):
    if request.method != "GET":
        return JsonResponse({"error": "GET required"}, status=400)
    try:
        last_id = int(request.GET.get('last_id', -1))
        accounts_cursor = db.accounts.find({
            "account_id": {"$gt": last_id},
            "encrypted_state": {"$ne": ""} 
        }).sort("account_id", 1).limit(500)

        updates = []
        for acc in accounts_cursor:
            updates.append({
                "account_id": acc["account_id"],
                "encrypted_state": acc["encrypted_state"]
            })

        return JsonResponse({
            "status": "success", 
            "updates": updates,
            "has_more": len(updates) == 500
        })
    except Exception as e:
        traceback.print_exc()
        return JsonResponse({"status": "error", "message": str(e)}, status=500)

@csrf_exempt
def zk_register_empty(request):
    if request.method != "POST":
        return JsonResponse({"error": "POST required"}, status=400)
    try:
        data = json.loads(request.body)
        pub_key = data["public_key"]
        token_id = int(data.get("token_id", 0))

        try:
            with r.lock("zk_global_tx_lock", timeout=10, blocking_timeout=5):
                zero_comm = get_commitment(0, "0", "0", 0) # empty leaf search
                first_empty = db.accounts.find_one({
                "account_id": {"$gte": 32},
                "commitment": zero_comm
                })
                
                if not first_empty:
                    return JsonResponse({"status": "error", "message": "No empty slots available"}, status=400)

                r_idx = first_empty["account_id"]
                empty_state = json.dumps({"token_id": token_id, "balance": "0", "salt": "0", "nonce": 0}).encode('utf-8')
                enc_state = ecies.encrypt(pub_key.replace('0x', ''), empty_state).hex()
                
                # update slot per token
                db.accounts.update_one(
                    {"account_id": r_idx},
                    {"$set": {
                        "encrypted_state": enc_state
                    }}
                )
         
                return JsonResponse({"status": "success", "account_id": r_idx})
        except redis.exceptions.LockError:
            return JsonResponse({"status": "error", "message": "Server busy, try again"}, status=503)

    except Exception as e:
        traceback.print_exc()
        return JsonResponse({"status": "error", "message": str(e)}, status=500)