import subprocess
import secrets
import os
from datetime import datetime, timezone
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv()

MONGO_URI = os.environ.get("MONGO_URI")
client = MongoClient(MONGO_URI)
db = client["CryptoWalletDB"]
accounts_col = db["accounts"]
tree_col = db["merkle_tree"]

accounts_col.delete_many({})
tree_col.delete_many({})

def get_commitment(token_id, balance, salt, nonce):
    res = subprocess.run(
        ["node", "generate_hash.js", str(token_id), str(balance), str(salt), str(nonce)],
        capture_output=True, text=True
    )
    return res.stdout.strip()

def hash_nodes(left, right):
    res = subprocess.run(
        ["node", "hash_node.js", str(left), str(right)],
        capture_output=True, text=True
    )
    return res.stdout.strip()

salt1 = str(secrets.randbits(253))
comm1 = get_commitment(0, 1000, salt1, 0)
acc1 = {
    "account_id": 1, "user_id": 1, "token_id": 0, "balance": 1000, "nonce": 0,
    "salt": salt1, "commitment": comm1, "created_at": datetime.now(timezone.utc)
}
accounts_col.insert_one(acc1)

salt2 = str(secrets.randbits(253))
comm2 = get_commitment(0, 500, salt2, 0)
acc2 = {
    "account_id": 2, "user_id": 2, "token_id": 0, "balance": 500, "nonce": 0,
    "salt": salt2, "commitment": comm2, "created_at": datetime.now(timezone.utc)
}
accounts_col.insert_one(acc2)

zero_leaf = get_commitment(0, 0, 0, 0)
leaves = [comm1, comm2] + [zero_leaf] * 14

def build_tree(nodes):
    if len(nodes) == 1: return nodes[0]
    next_level = []
    for i in range(0, len(nodes), 2):
        next_level.append(hash_nodes(nodes[i], nodes[i+1]))
    return build_tree(next_level)

root = build_tree(leaves)

tree_col.insert_one({"root": root, "tree_depth": 4})
print(root)
