import os
from pymongo import MongoClient
from dotenv import load_dotenv
from zk_bridge.views import build_tree_and_root, get_commitment

load_dotenv()
client = MongoClient(os.environ.get("MONGO_URI"))
db = client["CryptoWalletDB"]

print("🔍 Recalculând Rădăcina Merkle din sloturile actuale...")

# Tragem toate conturile din DB
accounts_cursor = db.accounts.find({"account_id": {"$lt": 256}}).sort("account_id", 1)

# Inițializăm arborele cu sloturi goale
zero_comm = get_commitment(0, 0, 0, 0)
leaves = [zero_comm] * 256

# Inserăm sloturile reale
for acc in accounts_cursor:
    leaves[acc["account_id"]] = acc["commitment"]

# Calculăm rădăcina matematică
actual_root = build_tree_and_root(leaves)

# Salvăm în colecția merkle_tree
db.merkle_tree.update_one({}, {"$set": {"root": str(actual_root)}}, upsert=True)

print(f"✅ Baza de date a fost reparată! Noua rădăcină: {actual_root}")
