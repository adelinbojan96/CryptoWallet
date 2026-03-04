import json
import os
import subprocess
from web3 import Web3
from solcx import compile_standard, install_solc
from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv()
install_solc("0.8.0")

def run_js_hash(script, *args):
    res = subprocess.run(["node", script, *[str(a) for a in args]], capture_output=True, text=True)
    return res.stdout.strip()

client = MongoClient("mongodb://localhost:27017/")
db = client["zk_exchange"]
db.accounts.delete_many({})
db.merkle_tree.delete_many({})

salt1 = "903253717280235918255671624728049023057782152821862300757630406662839822175"
salt2 = "8911740399122546550529535927160999799753279476262629786510601639308926671195"

leaf0 = run_js_hash("generate_hash.js", 1000, salt1, 0)
leaf1 = run_js_hash("generate_hash.js", 500, salt2, 0)

db.accounts.insert_many([
    {"user_id": 1, "balance": 1000, "nonce": 0, "salt": salt1, "commitment": leaf0},
    {"user_id": 2, "balance": 500, "nonce": 0, "salt": salt2, "commitment": leaf1}
])

leaf2 = run_js_hash("generate_hash.js", 0, 0, 0)
leaf3 = run_js_hash("generate_hash.js", 0, 0, 0)
hash01 = run_js_hash("hash_node.js", leaf0, leaf1)
hash23 = run_js_hash("hash_node.js", leaf2, leaf3)
old_root = run_js_hash("hash_node.js", hash01, hash23)

db.merkle_tree.insert_one({"root": old_root})

w3 = Web3(Web3.HTTPProvider("http://127.0.0.1:7545"))
my_address = os.environ.get("MY_ADDRESS")
private_key = os.environ.get("PRIVATE_KEY")

with open("./Verifier.sol", "r") as file: 
    verifier_file = file.read()
with open("./ZkExchange.sol", "r") as file: 
    exchange_file = file.read()

compiled_sol = compile_standard({
    "language": "Solidity",
    "sources": {"Verifier.sol": {"content": verifier_file}, "ZkExchange.sol": {"content": exchange_file}},
    "settings": {"outputSelection": {"*": {"*": ["abi", "evm.bytecode"]}}},
}, solc_version="0.8.0")

v_bytecode = compiled_sol["contracts"]["Verifier.sol"]["Groth16Verifier"]["evm"]["bytecode"]["object"]
v_abi = compiled_sol["contracts"]["Verifier.sol"]["Groth16Verifier"]["abi"]
tx = w3.eth.contract(abi=v_abi, bytecode=v_bytecode).constructor().build_transaction({
    "chainId": 1337, "gasPrice": w3.eth.gas_price, "from": my_address, "nonce": w3.eth.get_transaction_count(my_address)
})
signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
v_receipt = w3.eth.wait_for_transaction_receipt(w3.eth.send_raw_transaction(signed_tx.raw_transaction))

e_bytecode = compiled_sol["contracts"]["ZkExchange.sol"]["ZkExchange"]["evm"]["bytecode"]["object"]
e_abi = compiled_sol["contracts"]["ZkExchange.sol"]["ZkExchange"]["abi"]
tx = w3.eth.contract(abi=e_abi, bytecode=e_bytecode).constructor(v_receipt.contractAddress).build_transaction({
    "chainId": 1337, "gasPrice": w3.eth.gas_price, "from": my_address, "nonce": w3.eth.get_transaction_count(my_address)
})
signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
e_receipt = w3.eth.wait_for_transaction_receipt(w3.eth.send_raw_transaction(signed_tx.raw_transaction))

exchange = w3.eth.contract(address=e_receipt.contractAddress, abi=e_abi)
tx = exchange.functions.initializeRoot(int(old_root)).build_transaction({
    "chainId": 1337, "gasPrice": w3.eth.gas_price, "from": my_address, "nonce": w3.eth.get_transaction_count(my_address)
})
signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
w3.eth.wait_for_transaction_receipt(w3.eth.send_raw_transaction(signed_tx.raw_transaction))

print(f"NEW_EXCHANGE_ADDRESS={e_receipt.contractAddress}")
