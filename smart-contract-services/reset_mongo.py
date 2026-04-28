# reset_system.py - FULL & SIMPLIFIED

import os, json, subprocess, secrets
from pymongo import MongoClient
from web3 import Web3
from dotenv import load_dotenv
from coincurve import PrivateKey as CCPrivateKey
import ecies

load_dotenv()
client = MongoClient(os.environ.get("MONGO_URI"))
db = client["CryptoWalletDB"]
w3 = Web3(Web3.HTTPProvider(os.environ.get("WEB3_PROVIDER")))
private_key = os.environ.get("PRIVATE_KEY")
contract_address = os.environ.get("EXCHANGE_ADDRESS")
my_address = os.environ.get("MY_ADDRESS")

priv_key_bytes = bytes.fromhex(private_key.replace('0x', ''))
pool_public_key = "0x" + CCPrivateKey(priv_key_bytes).public_key.format(False).hex()

hash_proc = subprocess.Popen(["node", "hash_daemon.js"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)

def get_commitment(t_id, bal, salt, nonce):
    hash_proc.stdin.write(f"commit {t_id} {bal} {salt} {nonce}\n")
    hash_proc.stdin.flush()
    return hash_proc.stdout.readline().strip()

def hash_nodes(l, r):
    hash_proc.stdin.write(f"hash {l} {r}\n")
    hash_proc.stdin.flush()
    return hash_proc.stdout.readline().strip()

# TOTAL CLEANUP
db.accounts.delete_many({})
db.merkle_tree.delete_many({})

pool_balance = str(1000000000 * (10**18))
leaves = []

print("🚀 Initializing 256 slots (Strict 3 Fields Rule, Modulo 32 Pre-allocation)...")
for acc_id in range(256):
    if acc_id < 32:
        # Pools: have money and a secure random salt hidden inside the encrypted state
        r_salt = str(secrets.randbits(128))
        comm = get_commitment(acc_id, pool_balance, r_salt, 0)
        state = {"token_id": acc_id, "balance": pool_balance, "salt": r_salt, "nonce": 0}
        enc_state = ecies.encrypt(pool_public_key.replace("0x", ""), json.dumps(state).encode('utf-8')).hex()
    else:
        # User Slots: mathematically pre-allocated based on ID (acc_id % 32)
        t_id = acc_id % 32
        comm = get_commitment(t_id, "0", "0", 0)
        enc_state = ""

    # STRICT RULE APPLIED: ONLY 3 FIELDS IN MONGO!
    db.accounts.insert_one({
        "account_id": acc_id,
        "commitment": comm,
        "encrypted_state": enc_state
    })
    leaves.append(comm)

# Calculate Root (8 levels)
current_level = leaves
for _ in range(8):
    current_level = [hash_nodes(current_level[i], current_level[i+1]) for i in range(0, len(current_level), 2)]

global_root = current_level[0]
db.merkle_tree.insert_one({"root": global_root})

# Blockchain Sync
tx = w3.eth.contract(address=contract_address, abi=json.load(open("ZkPrivacyExchange_abi.json"))).functions.initializeState(int(global_root)).build_transaction({
    "chainId": w3.eth.chain_id, "gas": 3000000, "from": my_address, "nonce": w3.eth.get_transaction_count(my_address)
})
signed_tx = w3.eth.account.sign_transaction(tx, private_key)
w3.eth.send_raw_transaction(signed_tx.raw_transaction)

print(f"✅ System ready! Root: {global_root}")
hash_proc.terminate()
