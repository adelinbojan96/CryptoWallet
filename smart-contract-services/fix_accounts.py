import os
import subprocess
import json
from pymongo import MongoClient
from web3 import Web3
from dotenv import load_dotenv

load_dotenv()

client = MongoClient(os.environ.get("MONGO_URI"))
db = client["CryptoWalletDB"]

w3 = Web3(Web3.HTTPProvider(os.environ.get("WEB3_PROVIDER")))
private_key = os.environ.get("PRIVATE_KEY")
my_address = os.environ.get("MY_ADDRESS")
contract_address = os.environ.get("EXCHANGE_ADDRESS")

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

pool_balance = str(1000000 * (10**18))
for t_id in range(1, 6):
    acc_id = 249 + t_id
    db.accounts.update_one(
        {"account_id": acc_id},
        {"$set": {"user_id": 0, "token_id": t_id, "balance": pool_balance, "salt": "0", "nonce": 0}}
    )

users = db.accounts.distinct("user_id", {"user_id": {"$gt": 0}})
for uid in users:
    user_slots = list(db.accounts.find({"user_id": uid}).sort("account_id", 1))
    for i, slot in enumerate(user_slots):
        db.accounts.update_one({"_id": slot["_id"]}, {"$set": {"token_id": i}})

leaves = []
for i in range(256):
    acc = db.accounts.find_one({"account_id": i})
    comm = get_commitment(acc["token_id"], acc["balance"], acc["salt"], acc["nonce"])
    db.accounts.update_one({"_id": acc["_id"]}, {"$set": {"commitment": comm}})
    leaves.append(comm)

current_level = leaves.copy()
for _ in range(8):
    next_level = []
    for i in range(0, len(current_level), 2):
        next_level.append(hash_nodes(current_level[i], current_level[i+1]))
    current_level = next_level

new_root = current_level[0]
db.merkle_tree.update_one({}, {"$set": {"root": new_root}}, upsert=True)

nonce = w3.eth.get_transaction_count(my_address)
tx = exchange_contract.functions.initializeState(int(new_root)).build_transaction({
    "chainId": int(os.environ.get("CHAIN_ID", 1337)),
    "gasPrice": w3.eth.gas_price,
    "gas": 3000000,
    "from": my_address,
    "nonce": nonce
})
signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
tx_hash = w3.eth.send_raw_transaction(signed_tx.raw_transaction)
w3.eth.wait_for_transaction_receipt(tx_hash)

print(f"BAZA DE DATE FIXATA! Noul Root sincronizat cu L1: {new_root}")
hash_proc.terminate()
