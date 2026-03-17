import secrets
from datetime import datetime, timezone
import os
import redis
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
from cryptography.fernet import Fernet

load_dotenv()

client = MongoClient(os.environ.get("MONGO_URI"))
db = client["CryptoWalletDB"]
r = redis.Redis(host=os.getenv("REDIS_HOST", "localhost"), port=6379, db=0, decode_responses=True)

w3_provider = os.environ.get("WEB3_PROVIDER")
w3 = Web3(Web3.HTTPProvider(w3_provider))
private_key = os.environ.get("PRIVATE_KEY")
my_address = os.environ.get("MY_ADDRESS")
contract_address = os.environ.get("EXCHANGE_ADDRESS")

master_key = os.environ.get("MASTER_ENCRYPTION_KEY")
if not master_key:
    raise Exception("CRITICAL: MASTER_ENCRYPTION_KEY is missing in .env")
cipher = Fernet(master_key.encode())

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

def build_tree_and_root(leaves):
    current_level = leaves.copy()
    for _ in range(8):
        next_level = []
        for i in range(0, len(current_level), 2):
            next_level.append(hash_nodes(current_level[i], current_level[i+1]))
        current_level = next_level
    return current_level[0]

def submit_proof_to_blockchain(proof_name, enc_sender, enc_receiver):
    with open(f"proof_{proof_name}.json", "r") as f:
        proof = json.load(f)
    with open(f"public_{proof_name}.json", "r") as f:
        pub_signals = json.load(f)

    pA = [int(proof["pi_a"][0]), int(proof["pi_a"][1])]
    pB = [
        [int(proof["pi_b"][0][1]), int(proof["pi_b"][0][0])],
        [int(proof["pi_b"][1][1]), int(proof["pi_b"][1][0])]
    ]
    pC = [int(proof["pi_c"][0]), int(proof["pi_c"][1])]
    pubSignals = [int(x) for x in pub_signals]

    sender_id = int(pubSignals[1])
    receiver_id = int(pubSignals[2])
    new_sender_comm = int(pubSignals[3])
    new_receiver_comm = int(pubSignals[4])
    chain_id = w3.eth.chain_id
    nonce = w3.eth.get_transaction_count(my_address)
    tx = exchange_contract.functions.executePrivateTrade(
        pA, pB, pC, pubSignals, sender_id, receiver_id, new_sender_comm, new_receiver_comm, enc_sender, enc_receiver
    ).build_transaction({
        "chainId": chain_id,
        "gasPrice": w3.eth.gas_price,
        "gas": 3000000,
        "from": my_address,
        "nonce": nonce
    })

    signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
    tx_hash = w3.eth.send_raw_transaction(signed_tx.raw_transaction)
    receipt = w3.eth.wait_for_transaction_receipt(tx_hash)
    return receipt.transactionHash.hex()

def generate_zk_proof(trade_data, proof_name, enc_sender, enc_receiver):
    with open("input.json", "w") as f:
        json.dump(trade_data, f)
    subprocess.run(["node", "trade_js/generate_witness.js", "trade_js/trade.wasm", "input.json", "witness.wtns"], check=True)
    subprocess.run(["snarkjs", "groth16", "prove", "trade_final.zkey", "witness.wtns", f"proof_{proof_name}.json", f"public_{proof_name}.json"], check=True)
    tx_hash = submit_proof_to_blockchain(proof_name, enc_sender, enc_receiver)
    return tx_hash

def get_decrypted_state(account_doc):
    if "encrypted_state" in account_doc and account_doc["encrypted_state"]:
        decrypted = cipher.decrypt(account_doc["encrypted_state"].encode('utf-8')).decode('utf-8')
        return json.loads(decrypted)
    return {"balance": "0", "salt": "0", "nonce": 0, "cost_basis": "0"}

def execute_transfer(sender_account_id, receiver_account_id, token_id, amount, sender_public_key, receiver_public_key, usd_cost=0):
    s_acc = db.accounts.find_one({"account_id": sender_account_id})
    r_acc = db.accounts.find_one({"account_id": receiver_account_id})

    s_state = get_decrypted_state(s_acc)
    r_state = get_decrypted_state(r_acc)

    sender_balance_int = int(s_state["balance"])
    receiver_balance_int = int(r_state["balance"])
    s_salt = s_state["salt"]
    s_nonce = int(s_state["nonce"])
    r_salt = r_state["salt"]
    r_nonce = int(r_state["nonce"])

    accounts = {acc["account_id"]: acc for acc in db.accounts.find()}
    zero_comm = get_commitment(0, 0, 0, 0)
    leaves = [zero_comm] * 256
    for acc_id, acc in accounts.items():
        leaves[acc_id] = acc["commitment"]

    old_root = build_tree_and_root(leaves)
    s_proof, s_indices = get_merkle_proof(leaves, sender_account_id)

    mid_leaves = leaves.copy()
    mid_leaves[sender_account_id] = get_commitment(token_id, sender_balance_int - amount, s_salt, s_nonce + 1)

    r_proof, r_indices = get_merkle_proof(mid_leaves, receiver_account_id)

    trade_input = {
        "oldRoot": str(old_root),
        "tokenId": str(token_id),
        "amount": str(amount),
        "fee": "0",
        "senderBalance": str(sender_balance_int),
        "receiverBalance": str(receiver_balance_int),
        "senderNonce": str(s_nonce),
        "receiverNonce": str(r_nonce),
        "senderSalt": str(s_salt),
        "receiverSalt": str(r_salt),
        "senderPathElements": [str(x) for x in s_proof],
        "senderPathIndices": [str(x) for x in s_indices],
        "receiverPathElements": [str(x) for x in r_proof],
        "receiverPathIndices": [str(x) for x in r_indices]
    }

    mid_leaves[receiver_account_id] = get_commitment(token_id, receiver_balance_int + amount, r_salt, r_nonce + 1)

    r_cost = int(r_state.get("cost_basis", "0"))
    if usd_cost > 0:
        r_cost += usd_cost

    new_s_state = {
        "balance": str(sender_balance_int - amount),
        "salt": s_salt,
        "nonce": s_nonce + 1,
        "cost_basis": s_state.get("cost_basis", "0")
    }

    new_r_state = {
        "balance": str(receiver_balance_int + amount),
        "salt": r_salt,
        "nonce": r_nonce + 1,
        "cost_basis": str(r_cost)
    }

    bc_s_state_bytes = json.dumps({"balance": new_s_state["balance"], "salt": new_s_state["salt"], "nonce": new_s_state["nonce"]}).encode("utf-8")
    bc_r_state_bytes = json.dumps({"balance": new_r_state["balance"], "salt": new_r_state["salt"], "nonce": new_r_state["nonce"]}).encode("utf-8")

    enc_sender = ecies.encrypt(sender_public_key, bc_s_state_bytes)
    enc_receiver = ecies.encrypt(receiver_public_key, bc_r_state_bytes)

    tx_hash = generate_zk_proof(trade_input, "transfer", enc_sender, enc_receiver)

    db_enc_sender = cipher.encrypt(json.dumps(new_s_state).encode('utf-8')).decode('utf-8')
    db_enc_receiver = cipher.encrypt(json.dumps(new_r_state).encode('utf-8')).decode('utf-8')

    db.accounts.update_one(
        {"_id": s_acc["_id"]},
        {"$set": {"encrypted_state": db_enc_sender, "commitment": mid_leaves[sender_account_id]},
         "$unset": {"balance": "", "salt": "", "nonce": "", "cost_basis": ""}}
    )
    db.accounts.update_one(
        {"_id": r_acc["_id"]},
        {"$set": {"encrypted_state": db_enc_receiver, "commitment": mid_leaves[receiver_account_id]},
         "$unset": {"balance": "", "salt": "", "nonce": "", "cost_basis": ""}}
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

        if not user_public_key:
             return JsonResponse({"error": "Public key required for Data Availability"}, status=400)

        last_user = db.accounts.find_one({"user_id": {"$gt": 0}}, sort=[("user_id", -1)])
        new_user_id = last_user["user_id"] + 1 if last_user else 1

        empty_accounts = list(db.accounts.find({"user_id": -1}).sort("account_id", 1).limit(31))

        if len(empty_accounts) < 31:
            return JsonResponse({"status": "error", "message": "Merkle Tree is full!"}, status=400)

        for acc in empty_accounts:
            db.accounts.update_one({"_id": acc["_id"]}, {"$set": {"user_id": new_user_id, "public_key": user_public_key}})

        user_usd_acc = db.accounts.find_one({"user_id": new_user_id, "token_id": 0})
        pool_usd_acc = db.accounts.find_one({"user_id": 0, "token_id": 0})

        pool_public_key = db.accounts.find_one({"user_id": 0}).get("public_key")

        bonus_18_decimals = 500 * (10**18)
        tx_hash, new_root = execute_transfer(pool_usd_acc["account_id"], user_usd_acc["account_id"], 0, bonus_18_decimals, pool_public_key, user_public_key)

        return JsonResponse({
            "status": "success",
            "user_id": new_user_id,
            "tx_hash": tx_hash,
            "new_root": new_root
        })
    except Exception as e:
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
            receiver_id = data["receiver_id"]
            amount = int(data["amount"])
            token_id = int(data.get("token_id", 0))

            s_acc = db.accounts.find_one({"user_id": sender_id, "token_id": token_id})
            r_acc = db.accounts.find_one({"user_id": receiver_id, "token_id": token_id})

            if not s_acc or not r_acc:
                return JsonResponse({"status": "error", "message": "Sender or Receiver not found."}, status=400)

            sender_pub_key = s_acc.get("public_key")
            receiver_pub_key = r_acc.get("public_key")

            tx_hash, new_root = execute_transfer(s_acc["account_id"], r_acc["account_id"], token_id, amount, sender_pub_key, receiver_pub_key)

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
            pool_pub_key = pool_usd.get("public_key")

            user_usd_state = get_decrypted_state(user_usd)
            user_crypto_state = get_decrypted_state(user_crypto)
            pool_usd_state = get_decrypted_state(pool_usd)
            pool_crypto_state = get_decrypted_state(pool_crypto)

            if direction == "usd_to_crypto":
                if int(user_usd_state.get("balance", "0")) < usd_amount:
                    return JsonResponse({"status": "error", "message": "Insufficient funds"}, status=400)
                if int(pool_crypto_state.get("balance", "0")) < crypto_amount:
                    return JsonResponse({"status": "error", "message": "Pool has insufficient crypto liquidity"}, status=400)

                tx_usd, root_usd = execute_transfer(user_usd["account_id"], pool_usd["account_id"], 0, usd_amount, user_pub_key, pool_pub_key)
                tx_crypto, final_root = execute_transfer(pool_crypto["account_id"], user_crypto["account_id"], crypto_token_id, crypto_amount, pool_pub_key, user_pub_key, usd_cost=usd_amount)
            else:
                if int(user_crypto_state.get("balance", "0")) < crypto_amount:
                    return JsonResponse({"status": "error", "message": "Insufficient funds"}, status=400)
                if int(pool_usd_state.get("balance", "0")) < usd_amount:
                    return JsonResponse({"status": "error", "message": "Pool has insufficient USD liquidity"}, status=400)

                tx_crypto, root_crypto = execute_transfer(user_crypto["account_id"], pool_crypto["account_id"], crypto_token_id, crypto_amount, user_pub_key, pool_pub_key)
                tx_usd, final_root = execute_transfer(pool_usd["account_id"], user_usd["account_id"], 0, usd_amount, pool_pub_key, user_pub_key)

            return JsonResponse({
                "status": "success",
                "action": "swap",
                "tx_usd": tx_usd,
                "tx_crypto": tx_crypto,
                "new_root": final_root
            })
        return JsonResponse({"status": "error", "message": "Unknown action."}, status=400)
    except Exception as e:
        print(f"CRITICAL ERROR in trade: {e}")
        traceback.print_exc()
        return JsonResponse({"status": "error", "message": str(e)}, status=500)
