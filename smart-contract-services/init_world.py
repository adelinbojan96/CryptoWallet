import subprocess
import secrets
import os
import atexit
from datetime import datetime, timezone
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv()

client = MongoClient(os.environ.get("MONGO_URI"))
db = client["CryptoWalletDB"]
db.accounts.delete_many({})
db.merkle_tree.delete_many({})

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

def create_account(account_id, user_id, token_id, balance):
    salt = str(secrets.randbits(253))
    comm = get_commitment(token_id, balance, salt, 0)
    acc = {
        "account_id": account_id, "user_id": user_id, "token_id": token_id,
        "balance": balance, "nonce": 0, "salt": salt, "commitment": comm,
        "created_at": datetime.now(timezone.utc)
    }
    db.accounts.insert_one(acc)
    return comm

leaves = []
current_account_id = 0

for t_id in range(31):
    bal = 10000000 if t_id == 0 else 1000000
    leaves.append(create_account(current_account_id, 0, t_id, bal))
    current_account_id += 1

while current_account_id < 256:
    t_id = current_account_id % 31
    leaves.append(create_account(current_account_id, -1, t_id, 0))
    current_account_id += 1

def build_tree(nodes):
    if len(nodes) == 1: return nodes[0]
    next_level = [hash_nodes(nodes[i], nodes[i+1]) for i in range(0, len(nodes), 2)]
    return build_tree(next_level)

root = build_tree(leaves)
db.merkle_tree.insert_one({"root": root, "tree_depth": 8})
print(root)
