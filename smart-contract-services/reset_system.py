import os
import json
import subprocess
import atexit
from pymongo import MongoClient
from web3 import Web3
from dotenv import load_dotenv
import psycopg2
from coincurve import PrivateKey as CCPrivateKey
import ecies
import pika
import redis

load_dotenv()

client = MongoClient(os.environ.get("MONGO_URI"))
db = client["CryptoWalletDB"]

w3 = Web3(Web3.HTTPProvider(os.environ.get("WEB3_PROVIDER")))
chain_id = w3.eth.chain_id
private_key = os.environ.get("PRIVATE_KEY")
my_address = os.environ.get("MY_ADDRESS")
contract_address = os.environ.get("EXCHANGE_ADDRESS")

r_client = redis.Redis(host=os.getenv("REDIS_HOST", "localhost"), port=6379, db=0)

priv_key_bytes = bytes.fromhex(private_key.replace('0x', ''))
pool_public_key = "0x" + CCPrivateKey(priv_key_bytes).public_key.format(False).hex()

def encrypt_state_asymmetric(balance, salt, nonce, user_public_key, cost_basis="0"):
    state = {
        "balance": str(balance),
        "salt": str(salt),
        "nonce": int(nonce),
        "cost_basis": str(cost_basis)
    }
    state_json = json.dumps(state).encode('utf-8')
    clean_pub_key = user_public_key.replace("0x", "")
    encrypted_bytes = ecies.encrypt(clean_pub_key, state_json)
    return encrypted_bytes.hex()

base_dir = os.path.dirname(os.path.abspath(__file__))
abi_path = os.path.join(base_dir, "ZkPrivacyExchange_abi.json")
with open(abi_path, "r") as f:
    exchange_abi = json.load(f)

exchange_contract = w3.eth.contract(address=contract_address, abi=exchange_abi)
hash_proc = subprocess.Popen(["node", "hash_daemon.js"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)

def get_commitment(t_id, bal, salt, nonce):
    hash_proc.stdin.write(f"commit {t_id} {bal} {salt} {nonce}\n")
    hash_proc.stdin.flush()
    return hash_proc.stdout.readline().strip()

def hash_nodes(l, r):
    hash_proc.stdin.write(f"hash {l} {r}\n")
    hash_proc.stdin.flush()
    return hash_proc.stdout.readline().strip()

try:
    conn = psycopg2.connect(os.environ.get("SUPABASE_DB_URL"))
    conn.autocommit = True
    with conn.cursor() as cursor:
        cursor.execute("TRUNCATE TABLE auth_user RESTART IDENTITY CASCADE;")
    conn.close()
except Exception as e:
    pass

try:
    r_client.flushall()
except Exception as e:
    pass

try:
    rabbitmq_host = os.getenv("RABBITMQ_HOST", "rabbitmq")
    params = pika.ConnectionParameters(host=rabbitmq_host)
    connection = pika.BlockingConnection(params)
    channel = connection.channel()

    for i in range(1, 100):
        try:
            channel.queue_delete(queue=f"pending_transfers_user_{i}")
        except:
            pass

    connection.close()
except Exception as e:
    pass

db.accounts.delete_many({})
db.merkle_tree.delete_many({})
db.transactions.delete_many({})
db.user_roots.delete_many({})

pool_balance = str(1000000 * (10**18))
user_roots = []

for user_id in range(8):
    user_leaves = []

    for token_id in range(32):
        acc_id = (user_id * 32) + token_id

        if user_id == 0 and token_id < 31:
            bal = pool_balance
            u_id = 0
        else:
            bal = "0"
            u_id = -1

        comm = get_commitment(token_id, bal, "0", 0)
        enc_state = encrypt_state_asymmetric(bal, "0", 0, pool_public_key, "0")

        acc = {
            "account_id": acc_id,
            "user_id": u_id,
            "token_id": token_id,
            "public_key": pool_public_key,
            "commitment": comm,
            "encrypted_state": enc_state
        }
        db.accounts.insert_one(acc)
        user_leaves.append(comm)

    current_level = user_leaves.copy()
    for _ in range(5):
        next_level = []
        for i in range(0, len(current_level), 2):
            next_level.append(hash_nodes(current_level[i], current_level[i+1]))
        current_level = next_level

    user_root = current_level[0]
    user_roots.append(user_root)
    db.user_roots.insert_one({"user_id": user_id, "root": user_root})

current_level = user_roots.copy()
for _ in range(3):
    next_level = []
    for i in range(0, len(current_level), 2):
        next_level.append(hash_nodes(current_level[i], current_level[i+1]))
    current_level = next_level

global_root = current_level[0]
db.merkle_tree.insert_one({"root": global_root})

try:
    nonce = w3.eth.get_transaction_count(my_address)
    tx = exchange_contract.functions.initializeState(int(global_root)).build_transaction({
        "chainId": chain_id,
        "gasPrice": w3.eth.gas_price,
        "gas": 3000000,
        "from": my_address,
        "nonce": nonce
    })
    signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
    tx_hash = w3.eth.send_raw_transaction(signed_tx.raw_transaction)
    w3.eth.wait_for_transaction_receipt(tx_hash)
except Exception as e:
    pass

hash_proc.terminate()
