import os
import json
from web3 import Web3
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv()
client = MongoClient(os.environ.get("MONGO_URI"))
db = client["CryptoWalletDB"]

w3 = Web3(Web3.HTTPProvider(os.environ.get("WEB3_PROVIDER")))
private_key = os.environ.get("PRIVATE_KEY")
my_address = os.environ.get("MY_ADDRESS")
contract_address = os.environ.get("EXCHANGE_ADDRESS")

base_dir = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(base_dir, "ZkPrivacyExchange_abi.json"), "r") as f:
    exchange_abi = json.load(f)

exchange_contract = w3.eth.contract(address=contract_address, abi=exchange_abi)

root_doc = db.merkle_tree.find_one({})
if not root_doc:
    print("EROARE: Nu exista Root in MongoDB!")
    exit()

global_root = int(root_doc["root"])
print(f"Fortam scrierea Root-ului pe blockchain: {global_root} ...")

try:
    tx = exchange_contract.functions.initializeState(global_root).build_transaction({
        "chainId": w3.eth.chain_id,
        "gasPrice": w3.eth.gas_price,
        "gas": 3000000,
        "from": my_address,
        "nonce": w3.eth.get_transaction_count(my_address)
    })
    signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
    tx_hash = w3.eth.send_raw_transaction(signed_tx.raw_transaction)
    receipt = w3.eth.wait_for_transaction_receipt(tx_hash)

    if receipt.status == 1:
        print("✅ SUCCES! Contractul a fost sincronizat cu MongoDB.")
    else:
        print("❌ EROARE! Contractul a respins initializarea (probabil a fost deja initializat).")
except Exception as e:
    print(f"❌ EROARE SCRIPT: {e}")
