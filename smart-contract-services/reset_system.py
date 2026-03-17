import os
import json
import subprocess
from pymongo import MongoClient
from web3 import Web3
from dotenv import load_dotenv
import ecies
from coincurve import PrivateKey as CCPrivateKey
import psycopg2
from cryptography.fernet import Fernet

load_dotenv()

client = MongoClient(os.environ.get("MONGO_URI"))
db = client["CryptoWalletDB"]

w3 = Web3(Web3.HTTPProvider(os.environ.get("WEB3_PROVIDER")))
chain_id = w3.eth.chain_id
private_key = os.environ.get("PRIVATE_KEY")
my_address = os.environ.get("MY_ADDRESS")
contract_address = os.environ.get("EXCHANGE_ADDRESS")

priv_key_bytes = bytes.fromhex(private_key.replace('0x', ''))
pool_public_key = "0x" + CCPrivateKey(priv_key_bytes).public_key.format(False).hex()

master_key = os.environ.get("MASTER_ENCRYPTION_KEY")
if not master_key:
    master_key = Fernet.generate_key().decode()
    print(f"\n[!!! ATENTIE !!!] S-a generat o cheie Master noua.")
    print(f"COPIAZA ASTA IN .env: MASTER_ENCRYPTION_KEY={master_key}\n")

cipher = Fernet(master_key.encode())

with open("ZkPrivacyExchange_abi.json", "r") as f:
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

print("Se reseteaza baza de date PostgreSQL...")
try:
    conn = psycopg2.connect(os.environ.get("SUPABASE_DB_URL"))
    conn.autocommit = True
    with conn.cursor() as cursor:
        cursor.execute("TRUNCATE TABLE auth_user RESTART IDENTITY CASCADE;")
    conn.close()
    print("PostgreSQL resetat. Urmatorul user va avea ID: 1.")
except Exception as e:
    print(f"Eroare la resetarea PostgreSQL: {e}")

db.accounts.delete_many({})
db.merkle_tree.delete_many({})

leaves = []
pool_balance = str(1000000 * (10**18))

for i in range(256):
    if i < 31:
        t_id = i
        bal = pool_balance

        state_dict = {
            "balance": bal,
            "salt": "0",
            "nonce": 0,
            "cost_basis": "0"
        }

        state_bytes = json.dumps(state_dict).encode("utf-8")
        enc_state = cipher.encrypt(state_bytes).decode('utf-8')

        comm = get_commitment(t_id, bal, "0", 0)

        acc = {
            "account_id": i,
            "user_id": 0,
            "token_id": t_id,
            "public_key": pool_public_key,
            "commitment": comm,
            "encrypted_state": enc_state
        }
    else:
        comm = get_commitment(i % 31, "0", "0", 0)
        acc = {
            "account_id": i,
            "user_id": -1,
            "token_id": i % 31,
            "public_key": "",
            "commitment": comm,
            "encrypted_state": ""
        }

    db.accounts.insert_one(acc)
    leaves.append(comm)

current_level = leaves.copy()
for _ in range(8):
    next_level = []
    for i in range(0, len(current_level), 2):
        next_level.append(hash_nodes(current_level[i], current_level[i+1]))
    current_level = next_level

new_root = current_level[0]
db.merkle_tree.insert_one({"root": new_root})

nonce = w3.eth.get_transaction_count(my_address)
tx = exchange_contract.functions.initializeState(int(new_root)).build_transaction({
    "chainId": chain_id,
    "gasPrice": w3.eth.gas_price,
    "gas": 3000000,
    "from": my_address,
    "nonce": nonce
})
signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
tx_hash = w3.eth.send_raw_transaction(signed_tx.raw_transaction)
w3.eth.wait_for_transaction_receipt(tx_hash)

print(f"System Reset, new root: {new_root}")
hash_proc.terminate()
