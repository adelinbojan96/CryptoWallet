import os
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv()

client = MongoClient(os.environ.get("MONGO_URI"))
db = client["CryptoWalletDB"]

print("Assets for user 1")
assets = list(db.accounts.find({"user_id": 1}))

if not assets:
    print("Nu s-au găsit monede pentru acest utilizator.")
else:
    for asset in assets:
        token = asset.get('token_id')
        balance = asset.get('balance', '0')
        acc_id = asset.get('account_id')

        if token == 0:
            readable_balance = int(balance) / (10**18)
            print(f"Token ID: {token} | Balanță: {readable_balance:.2f} | Account ID: {acc_id}")
        else:
            print(f"Token ID: {token} | Balanță: {balance} | Account ID: {acc_id}")
