import subprocess
import secrets
from datetime import datetime
from pymongo import MongoClient

client = MongoClient("mongodb://localhost:27017/")
db = client["zk_exchange"]
accounts_col = db["accounts"]
tree_col = db["merkle_tree"]

accounts_col.delete_many({})
tree_col.delete_many({})

def get_commitment(balance, salt, nonce):
    res = subprocess.run(
        ["node", "generate_hash.js", str(balance), str(salt), str(nonce)],
        capture_output=True,
        text=True
    )
    return res.stdout.strip()

def hash_nodes(left, right):
    res = subprocess.run(
        ["node", "hash_node.js", str(left), str(right)],
        capture_output=True,
        text=True
    )
    return res.stdout.strip()

salt1 = str(secrets.randbits(253))
comm1 = get_commitment(1000, salt1, 0)

acc1 = {
    "account_id": 1,
    "user_id": 1,
    "balance": 1000,
    "nonce": 0,
    "salt": salt1,
    "commitment": comm1,
    "created_at": datetime.utcnow(),
    "updated_at": datetime.utcnow()
}
accounts_col.insert_one(acc1)

salt2 = str(secrets.randbits(253))
comm2 = get_commitment(500, salt2, 0)

acc2 = {
    "account_id": 2,
    "user_id": 2,
    "balance": 500,
    "nonce": 0,
    "salt": salt2,
    "commitment": comm2,
    "created_at": datetime.utcnow(),
    "updated_at": datetime.utcnow()
}
accounts_col.insert_one(acc2)

root = hash_nodes(comm1, comm2)

tree_doc = {
    "root": root,
    "tree_depth": 1,
    "created_at": datetime.utcnow()
}
tree_col.insert_one(tree_doc)

print(comm1)
print(comm2)
print(root)