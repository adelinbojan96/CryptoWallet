import secrets
from datetime import datetime, timezone
import os
import json
import subprocess
import atexit
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from pymongo import MongoClient
from dotenv import load_dotenv
from web3 import Web3
import ecies
from decimal import Decimal
import traceback
import psycopg2
from coincurve import PrivateKey as CCPrivateKey
import pika
import uuid
import requests
import redis

load_dotenv()

client = MongoClient(os.environ.get("MONGO_URI"))
db = client["CryptoWalletDB"]

w3_provider = os.environ.get("WEB3_PROVIDER")
w3 = Web3(Web3.HTTPProvider(w3_provider))
private_key = os.environ.get("PRIVATE_KEY")
my_address = os.environ.get("MY_ADDRESS")
contract_address = os.environ.get("EXCHANGE_ADDRESS")

r = redis.Redis(host=os.getenv("REDIS_HOST", "localhost"), port=6379, db=0, decode_responses=True)

def encrypt_state_asymmetric(balance, salt, nonce, user_public_key):
    if not user_public_key:
        raise ValueError("Public key is required for encryption")
    state = {
        "balance": str(balance),
        "salt": str(salt),
        "nonce": int(nonce)
    }
    state_json = json.dumps(state).encode('utf-8')
    clean_pub_key = user_public_key.replace("0x", "")
    encrypted_bytes = ecies.encrypt(clean_pub_key, state_json)
    return encrypted_bytes.hex()

base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
abi_path = os.path.join(base_dir, "ZkPrivacyExchange_abi.json")
try:
    with open(abi_path, "r") as f:
        exchange_abi = json.load(f)
except FileNotFoundError:
    with open("ZkPrivacyExchange_abi.json", "r") as f:
        exchange_abi = json.load(f)

exchange_contract = w3.eth.contract(address=contract_address, abi=exchange_abi)
hash_proc = subprocess.Popen(["node", "hash_daemon.js"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)

def cleanup():
    hash_proc.terminate()

atexit.register(cleanup)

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

        channel.queue_declare(
            queue=queue_name,
            durable=True,
            arguments={'x-message-ttl': 172800000}
        )

        channel.basic_publish(
            exchange='',
            routing_key=queue_name,
            body=json.dumps(pending_doc),
            properties=pika.BasicProperties(
                delivery_mode=2,
            )
        )
        connection.close()

        return JsonResponse({"status": "success", "pending_id": pending_id})
    except Exception as e:
        return JsonResponse({"status": "error", "message": str(e)}, status=500)

@csrf_exempt
def accept_transfer(request):
    if request.method != "POST":
        return JsonResponse({"error": "POST required"}, status=400)
    try:
        data = json.loads(request.body)

        pending_tx = data.get("pending_tx", {})
        if not pending_tx:
            return JsonResponse({"status": "error", "message": "Missing full pending transaction payload"}, status=400)

        raw_amount_str = str(data["decrypted_amount"])
        if "." in raw_amount_str:
            amount = int(Decimal(raw_amount_str) * Decimal(10**18))
        else:
            amount = int(raw_amount_str)

        token_id = int(pending_tx.get("token_id", 0))

        sender_id = pending_tx.get("sender_id")
        receiver_id = pending_tx.get("receiver_id")

        s_acc = db.accounts.find_one({"user_id": sender_id, "token_id": token_id})
        r_acc = db.accounts.find_one({"user_id": receiver_id, "token_id": token_id})

        if not s_acc or not r_acc:
             return JsonResponse({"status": "error", "message": "Sender or Receiver not found in Merkle Tree"}, status=400)

        s_bal = pending_tx.get("sender_current_balance", "0")
        s_salt = pending_tx.get("sender_salt", "0")
        s_nonce = int(pending_tx.get("sender_nonce", 0))

        r_bal = data.get("receiver_current_balance", "0")
        r_salt = data.get("receiver_salt", "0")
        r_nonce = int(data.get("receiver_nonce", 0))

        tx_hash, new_root = execute_transfer(
            s_acc["account_id"], r_acc["account_id"], token_id, amount,
            s_acc.get("public_key"), r_acc.get("public_key"),
            s_bal, s_salt, s_nonce,
            r_bal, r_salt, r_nonce,
            client_proof=data.get("proof"),
            client_public_signals=data.get("publicSignals")
        )

        return JsonResponse({
            "status": "success",
            "tx_hash": tx_hash,
            "new_root": new_root
        })
    except Exception as e:
        traceback.print_exc()
        return JsonResponse({"status": "error", "message": str(e)}, status=500)

def get_commitment(token_id, balance, salt, nonce):
    hash_proc.stdin.write(f"commit {token_id} {balance} {salt} {nonce}\n")
    hash_proc.stdin.flush()
    return hash_proc.stdout.readline().strip()

def hash_nodes(left, right):
    hash_proc.stdin.write(f"hash {left} {right}\n")
    hash_proc.stdin.flush()
    return hash_proc.stdout.readline().strip()

def get_merkle_proof(leaves, index):
    proof = []
    indices = []
    current_level = leaves.copy()
    idx = index
    for _ in range(8):
        indices.append(idx % 2)
        proof.append(current_level[idx + 1] if idx % 2 == 0 else current_level[idx - 1])
        next_level = []
        for i in range(0, len(current_level), 2):
            next_level.append(hash_nodes(current_level[i], current_level[i+1]))
        current_level = next_level
        idx //= 2
    return proof, indices

priv_key_bytes = bytes.fromhex(private_key.replace('0x', ''))
pool_private_key = priv_key_bytes.hex()
pool_public_key = "0x" + CCPrivateKey(priv_key_bytes).public_key.format(False).hex()

def decrypt_pool_state(encrypted_hex):
    if not encrypted_hex:
        return {"balance": "0", "salt": "0", "nonce": 0}
    try:
        if encrypted_hex.startswith("0x"):
            encrypted_hex = encrypted_hex[2:]
        encrypted_bytes = bytes.fromhex(encrypted_hex)
        decrypted_bytes = ecies.decrypt(pool_private_key, encrypted_bytes)
        return json.loads(decrypted_bytes.decode('utf-8'))
    except Exception as e:
        return {"balance": "0", "salt": "0", "nonce": 0}

def build_tree_and_root(leaves):
    current_level = leaves.copy()
    for _ in range(8):
        next_level = []
        for i in range(0, len(current_level), 2):
            next_level.append(hash_nodes(current_level[i], current_level[i+1]))
        current_level = next_level
    return current_level[0]

def submit_groth16_proof_to_blockchain(proof_name, enc_sender, enc_receiver):
    with open(f"proof_{proof_name}.json", "r") as f:
        proof = json.load(f)
    with open(f"public_{proof_name}.json", "r") as f:
        pub_signals = json.load(f)

    # SnarkJS Groth16 JSON to Solidity Array Formatting
    pA = [int(proof["pi_a"][0]), int(proof["pi_a"][1])]
    pB = [
        [int(proof["pi_b"][0][1]), int(proof["pi_b"][0][0])],
        [int(proof["pi_b"][1][1]), int(proof["pi_b"][1][0])]
    ]
    pC = [int(proof["pi_c"][0]), int(proof["pi_c"][1])]
    pub_sigs = [int(x) for x in pub_signals]

    chain_id = w3.eth.chain_id
    nonce = w3.eth.get_transaction_count(my_address)

    tx = exchange_contract.functions.executePrivateTrade(
        pA,
        pB,
        pC,
        pub_sigs,
        enc_sender,
        enc_receiver
    ).build_transaction({
        "chainId": chain_id,
        "gasPrice": w3.eth.gas_price,
        "gas": 3000000,
        "from": my_address,
        "nonce": nonce
    })

    signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
    tx_hash = w3.eth.send_raw_transaction(signed_tx.raw_transaction)
    return tx_hash.hex()

def generate_zk_proof(trade_data, proof_name, enc_sender, enc_receiver):
    with open("input.json", "w") as f:
        json.dump(trade_data, f)

    subprocess.run(["node", "trade_js/generate_witness.js", "trade_js/trade.wasm", "input.json", "witness.wtns"], check=True)
    subprocess.run(["snarkjs", "groth16", "prove", "trade_js/trade_final.zkey", "witness.wtns", f"proof_{proof_name}.json", f"public_{proof_name}.json"], check=True)

    tx_hash = submit_groth16_proof_to_blockchain(proof_name, enc_sender, enc_receiver)
    return tx_hash

def execute_transfer(
    sender_account_id, receiver_account_id, token_id, amount,
    sender_public_key, receiver_public_key,
    sender_balance, sender_salt, sender_nonce,
    receiver_balance, receiver_salt, receiver_nonce,
    client_proof=None, client_public_signals=None
):
    sender_balance_int = int(sender_balance)

    pool_acc = db.accounts.find_one({"user_id": 0, "token_id": token_id})
    is_pool = pool_acc and sender_account_id == pool_acc["account_id"]

    if sender_balance_int < amount and not is_pool:
        raise ValueError("Insufficient funds.")

    receiver_balance_int = int(receiver_balance)

    accounts_cursor = db.accounts.find({"account_id": {"$lt": 256}})
    zero_comm = get_commitment(0, 0, 0, 0)
    leaves = [zero_comm] * 256

    for acc in accounts_cursor:
        leaves[acc["account_id"]] = acc["commitment"]

    old_root = build_tree_and_root(leaves)
    s_proof, s_indices = get_merkle_proof(leaves, sender_account_id)

    new_s_balance = sender_balance_int - amount
    new_s_nonce = int(sender_nonce) + 1
    new_s_comm = get_commitment(token_id, new_s_balance, sender_salt, new_s_nonce)

    mid_leaves = leaves.copy()
    mid_leaves[sender_account_id] = new_s_comm
    r_proof, r_indices = get_merkle_proof(mid_leaves, receiver_account_id)

    trade_input = {
        "oldRoot": str(old_root),
        "tokenId": str(token_id),
        "amount": str(amount),
        "fee": "0",
        "senderBalance": str(sender_balance_int),
        "receiverBalance": str(receiver_balance_int),
        "senderNonce": str(sender_nonce),
        "receiverNonce": str(receiver_nonce),
        "senderSalt": str(sender_salt),
        "receiverSalt": str(receiver_salt),
        "senderPathElements": [str(x) for x in s_proof],
        "senderPathIndices": [str(x) for x in s_indices],
        "receiverPathElements": [str(x) for x in r_proof],
        "receiverPathIndices": [str(x) for x in r_indices]
    }

    new_r_balance = receiver_balance_int + amount
    new_r_nonce = int(receiver_nonce) + 1
    new_r_comm = get_commitment(token_id, new_r_balance, receiver_salt, new_r_nonce)

    mid_leaves[receiver_account_id] = new_r_comm

    bc_s_state_bytes = json.dumps({"balance": str(new_s_balance), "salt": sender_salt, "nonce": new_s_nonce}).encode("utf-8")
    bc_r_state_bytes = json.dumps({"balance": str(new_r_balance), "salt": receiver_salt, "nonce": new_r_nonce}).encode("utf-8")

    s_pub_clean = sender_public_key.replace("0x", "")
    r_pub_clean = receiver_public_key.replace("0x", "")

    enc_sender = ecies.encrypt(s_pub_clean, bc_s_state_bytes)
    enc_receiver = ecies.encrypt(r_pub_clean, bc_r_state_bytes)

    if client_proof and client_public_signals:
        tx_hash = submit_client_proof_to_blockchain(client_proof, client_public_signals, enc_sender, enc_receiver)
    else:
        tx_hash = generate_zk_proof(trade_input, "transfer", enc_sender, enc_receiver)

    new_s_enc_state = encrypt_state_asymmetric(new_s_balance, sender_salt, new_s_nonce, sender_public_key)
    new_r_enc_state = encrypt_state_asymmetric(new_r_balance, receiver_salt, new_r_nonce, receiver_public_key)

    db.accounts.update_one(
        {"account_id": sender_account_id},
        {"$set": {
            "commitment": new_s_comm,
            "encrypted_state": new_s_enc_state
        }}
    )

    db.accounts.update_one(
        {"account_id": receiver_account_id},
        {"$set": {
            "commitment": new_r_comm,
            "encrypted_state": new_r_enc_state
        }}
    )

    final_root = build_tree_and_root(mid_leaves)
    db.merkle_tree.update_one({}, {"$set": {"root": final_root}})
    return tx_hash, final_root

@csrf_exempt
def register_user(request):
    if request.method != "POST":
        return JsonResponse({"error": "POST required"}, status=400)
    try:
        data = json.loads(request.body)
        user_public_key = data.get("public_key")
        user_id = data.get("user_id")

        if not user_public_key or not user_id:
             return JsonResponse({"error": "Public key and user_id required"}, status=400)

        new_user_id = int(user_id)

        first_empty = db.accounts.find_one({"user_id": -1, "account_id": {"$mod": [32, 0]}})
        if not first_empty:
            return JsonResponse({"status": "error", "message": "Merkle Tree is full!"}, status=400)

        start_id = first_empty["account_id"]
        empty_user_state_hex = encrypt_state_asymmetric("0", "0", 0, user_public_key)

        for i in range(32):
            acc_id = start_id + i
            token_id = i
            new_comm = get_commitment(token_id, "0", "0", 0)

            db.accounts.update_one(
                {"account_id": acc_id},
                {"$set": {
                    "user_id": new_user_id,
                    "public_key": user_public_key,
                    "encrypted_state": empty_user_state_hex,
                    "token_id": token_id,
                    "commitment": new_comm
                }}
            )

        user_usd_acc = db.accounts.find_one({"account_id": start_id})
        pool_usd_acc = db.accounts.find_one({"user_id": 0, "token_id": 0})
        pool_state = decrypt_pool_state(pool_usd_acc.get("encrypted_state", ""))
        bonus_amount = 500 * (10**18)

        pool_balance_int = int(pool_state.get("balance", "0"))
        if pool_balance_int < bonus_amount:
            new_pool_balance = str(1000000 * (10**18))
            pool_salt = pool_state.get("salt", "0")
            pool_nonce = pool_state.get("nonce", 0)

            new_pool_comm = get_commitment(0, new_pool_balance, pool_salt, pool_nonce)
            new_enc_state = encrypt_state_asymmetric(new_pool_balance, pool_salt, pool_nonce, pool_public_key)

            db.accounts.update_one(
                {"account_id": pool_usd_acc["account_id"]},
                {"$set": {
                    "commitment": new_pool_comm,
                    "encrypted_state": new_enc_state
                }}
            )
            pool_state["balance"] = new_pool_balance

        tx_hash, new_root = execute_transfer(
            sender_account_id=pool_usd_acc["account_id"],
            receiver_account_id=user_usd_acc["account_id"],
            token_id=0,
            amount=bonus_amount,
            sender_public_key=pool_public_key,
            receiver_public_key=user_public_key,
            sender_balance=pool_state.get("balance", "0"),
            sender_salt=pool_state.get("salt", "0"),
            sender_nonce=pool_state.get("nonce", 0),
            receiver_balance="0",
            receiver_salt="0",
            receiver_nonce=0
        )

        return JsonResponse({
            "status": "success",
            "user_id": new_user_id,
            "tx_hash": tx_hash,
            "new_root": new_root
        })
    except Exception as e:
        traceback.print_exc()
        return JsonResponse({"status": "error", "message": str(e)}, status=500)

@csrf_exempt
def execute_zk_trade(request):
    if request.method != "POST":
        return JsonResponse({"error": "POST required"}, status=400)
    try:
        data = json.loads(request.body)
        action = data.get("action", "transfer")

        if action == "transfer":
            sender_id = data["sender_id"]
            receiver_id = data.get("receiver_id")

            if not receiver_id:
                return JsonResponse({"status": "error", "message": "Receiver ID missing from Gateway."}, status=400)

            amount = int(data["amount"])
            token_id = int(data.get("token_id", 0))

            s_bal = data.get("sender_current_balance", "0")
            s_salt = data.get("sender_salt", "0")
            s_nonce = int(data.get("sender_nonce", 0))

            r_bal = data.get("receiver_current_balance", "0")
            r_salt = data.get("receiver_salt", "0")
            r_nonce = int(data.get("receiver_nonce", 0))

            s_acc = db.accounts.find_one({"user_id": sender_id, "token_id": token_id})
            r_acc = db.accounts.find_one({"user_id": receiver_id, "token_id": token_id})

            if not s_acc or not r_acc:
                return JsonResponse({"status": "error", "message": "Sender or Receiver not found."}, status=400)

            sender_pub_key = s_acc.get("public_key")
            receiver_pub_key = r_acc.get("public_key")

            tx_hash, new_root = execute_transfer(
                s_acc["account_id"], r_acc["account_id"], token_id, amount,
                sender_pub_key, receiver_pub_key,
                s_bal, s_salt, s_nonce,
                r_bal, r_salt, r_nonce
            )

            return JsonResponse({
                "status": "success",
                "action": "transfer",
                "tx_hash": tx_hash,
                "new_root": new_root
            })

        elif action == "swap":
            user_id = data["user_id"]
            usd_amount_raw = Decimal(str(data["usd_amount"]))
            usd_amount = int(usd_amount_raw * Decimal(10**18))
            crypto_slug = data["crypto_slug"]
            crypto_token_id = int(data["crypto_token_id"])
            direction = data.get("direction", "usd_to_crypto")

            u_usd_bal = data.get("user_usd_balance", "0")
            u_usd_salt = data.get("user_usd_salt", "0")
            u_usd_nonce = int(data.get("user_usd_nonce", 0))

            u_cry_bal = data.get("user_crypto_balance", "0")
            u_cry_salt = data.get("user_crypto_salt", "0")
            u_cry_nonce = int(data.get("user_crypto_nonce", 0))

            raw_price = r.get(f"price:{crypto_slug}")
            if not raw_price:
                return JsonResponse({"status": "error", "message": "Price not found."}, status=400)

            try:
                price_data = json.loads(raw_price)
                current_price = Decimal(str(price_data["current_price"]))
            except (KeyError, TypeError, json.JSONDecodeError):
                return JsonResponse({"status": "error", "message": "Invalid price data structure in Redis."}, status=400)

            crypto_amount = int((usd_amount_raw / current_price) * Decimal(10**18))

            user_usd = db.accounts.find_one({"user_id": user_id, "token_id": 0})
            pool_usd = db.accounts.find_one({"user_id": 0, "token_id": 0})
            user_crypto = db.accounts.find_one({"user_id": user_id, "token_id": crypto_token_id})
            pool_crypto = db.accounts.find_one({"user_id": 0, "token_id": crypto_token_id})

            if not all([user_usd, pool_usd, user_crypto, pool_crypto]):
                return JsonResponse({"status": "error", "message": "Missing accounts in database."}, status=400)

            user_pub_key = user_usd.get("public_key")

            p_usd_state = decrypt_pool_state(pool_usd.get("encrypted_state", ""))
            p_usd_bal = p_usd_state.get("balance", "0")
            p_usd_salt = p_usd_state.get("salt", "0")
            p_usd_nonce = p_usd_state.get("nonce", 0)

            if int(p_usd_bal) < usd_amount:
                p_usd_bal = str(1000000 * (10**18))
                new_comm = get_commitment(0, p_usd_bal, p_usd_salt, p_usd_nonce)
                new_enc = encrypt_state_asymmetric(p_usd_bal, p_usd_salt, p_usd_nonce, pool_public_key)
                db.accounts.update_one({"account_id": pool_usd["account_id"]}, {"$set": {"commitment": new_comm, "encrypted_state": new_enc}})

            p_cry_state = decrypt_pool_state(pool_crypto.get("encrypted_state", ""))
            p_cry_bal = p_cry_state.get("balance", "0")
            p_cry_salt = p_cry_state.get("salt", "0")
            p_cry_nonce = p_cry_state.get("nonce", 0)

            if int(p_cry_bal) < crypto_amount:
                p_cry_bal = str(1000000 * (10**18))
                new_comm = get_commitment(crypto_token_id, p_cry_bal, p_cry_salt, p_cry_nonce)
                new_enc = encrypt_state_asymmetric(p_cry_bal, p_cry_salt, p_cry_nonce, pool_public_key)
                db.accounts.update_one({"account_id": pool_crypto["account_id"]}, {"$set": {"commitment": new_comm, "encrypted_state": new_enc}})

            if direction == "usd_to_crypto":
                if int(u_usd_bal) < usd_amount:
                    return JsonResponse({"status": "error", "message": "Insufficient USD balance."}, status=400)
            else:
                if int(u_cry_bal) < crypto_amount:
                    return JsonResponse({"status": "error", "message": "Insufficient crypto balance."}, status=400)

            if direction == "usd_to_crypto":
                tx_usd, root_usd = execute_transfer(
                    user_usd["account_id"], pool_usd["account_id"], 0, usd_amount,
                    user_pub_key, pool_public_key,
                    u_usd_bal, u_usd_salt, u_usd_nonce,
                    p_usd_bal, p_usd_salt, p_usd_nonce
                )

                tx_crypto, final_root = execute_transfer(
                    pool_crypto["account_id"], user_crypto["account_id"], crypto_token_id, crypto_amount,
                    pool_public_key, user_pub_key,
                    p_cry_bal, p_cry_salt, p_cry_nonce,
                    u_cry_bal, u_cry_salt, u_cry_nonce
                )
            else:
                tx_crypto, root_crypto = execute_transfer(
                    user_crypto["account_id"], pool_crypto["account_id"], crypto_token_id, crypto_amount,
                    user_pub_key, pool_public_key,
                    u_cry_bal, u_cry_salt, u_cry_nonce,
                    p_cry_bal, p_cry_salt, p_cry_nonce
                )

                tx_usd, final_root = execute_transfer(
                    pool_usd["account_id"], user_usd["account_id"], 0, usd_amount,
                    pool_public_key, user_pub_key,
                    p_usd_bal, p_usd_salt, p_usd_nonce,
                    u_usd_bal, u_usd_salt, u_usd_nonce
                )

            return JsonResponse({
                "status": "success",
                "action": "swap",
                "tx_usd": tx_usd,
                "tx_crypto": tx_crypto,
                "new_root": final_root
            })
        return JsonResponse({"status": "error", "message": "Unknown action."}, status=400)

    except Exception as e:
        traceback.print_exc()
        return JsonResponse({"status": "error", "message": str(e)}, status=500)

@csrf_exempt
def balance_view(request, user_id):
    if request.method != "GET":
        return JsonResponse({"error": "GET required"}, status=400)
    try:
        usd_account = db.accounts.find_one({
            "user_id": int(user_id),
            "token_id": 0
        })

        enc_state = usd_account.get("encrypted_state", "") if usd_account else ""

        return JsonResponse({
            "status": "success",
            "user_id": user_id,
            "encrypted_usd_state": enc_state
        })
    except Exception as e:
        return JsonResponse({"status": "error", "message": str(e)}, status=500)

@csrf_exempt
def currencies_view(request, user_id):
    if request.method != "GET":
        return JsonResponse({"error": "GET required"}, status=400)
    try:
        db_url = os.environ.get("SUPABASE_DB_URL")
        user_assets = list(db.accounts.find({
            "user_id": int(user_id),
            "token_id": {"$ne": 0}
        }))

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
        return JsonResponse({
            "status": "success",
            "assets": assets_data
        })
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

        return JsonResponse({
            "status": "success",
            "leaves": leaves,
            "mappings": mappings
        })
    except Exception as e:
        traceback.print_exc()
        return JsonResponse({"status": "error", "message": str(e)}, status=500)

def get_merkle_proof_for_index(index):
    accounts_cursor = db.accounts.find({"account_id": {"$lt": 256}}).sort("account_id", 1)
    zero_comm = get_commitment(0, 0, 0, 0)
    leaves = [zero_comm] * 256
    for acc in accounts_cursor:
        leaves[acc["account_id"]] = acc["commitment"]

    proof, indices = get_merkle_proof(leaves, index)
    root = build_tree_and_root(leaves)
    return [str(x) for x in proof], [str(x) for x in indices], str(root)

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

def submit_client_proof_to_blockchain(proof, pub_signals, enc_sender, enc_receiver):
    pA = [int(proof["pi_a"][0]), int(proof["pi_a"][1])]
    pB = [
        [int(proof["pi_b"][0][1]), int(proof["pi_b"][0][0])],
        [int(proof["pi_b"][1][1]), int(proof["pi_b"][1][0])]
    ]
    pC = [int(proof["pi_c"][0]), int(proof["pi_c"][1])]
    pub_sigs = [int(x) for x in pub_signals]

    chain_id = w3.eth.chain_id
    nonce = w3.eth.get_transaction_count(my_address)

    tx = exchange_contract.functions.executePrivateTrade(
        pA, pB, pC, pub_sigs, enc_sender, enc_receiver
    ).build_transaction({
        "chainId": chain_id,
        "gasPrice": w3.eth.gas_price,
        "gas": 3000000,
        "from": my_address,
        "nonce": nonce
    })

    signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
    tx_hash = w3.eth.send_raw_transaction(signed_tx.raw_transaction)
    return tx_hash.hex()
