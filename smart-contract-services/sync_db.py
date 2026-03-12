import os
import subprocess
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv()
client = MongoClient(os.environ.get("MONGO_URI"))
db = client["CryptoWalletDB"]

hash_proc = subprocess.Popen(["node", "hash_daemon.js"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)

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

accounts = list(db.accounts.find().sort("account_id", 1))
leaves = []

for acc in accounts:
    new_comm = get_commitment(acc["token_id"], acc["balance"], acc["salt"], acc["nonce"])
    db.accounts.update_one({"_id": acc["_id"]}, {"$set": {"commitment": new_comm}})
    leaves.append(new_comm)

new_root = build_tree_and_root(leaves)
db.merkle_tree.update_one({}, {"$set": {"root": new_root}}, upsert=True)

print(new_root)
hash_proc.terminate()
