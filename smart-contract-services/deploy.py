import json
import os
from web3 import Web3
from solcx import compile_standard, install_solc
from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv()
install_solc("0.8.0")

client = MongoClient(os.environ.get("MONGO_URI"))
db = client["CryptoWalletDB"]
root = db["merkle_tree"].find_one()["root"]

with open("./Verifier.sol", "r") as file:
    verifier_file = file.read()
with open("./ZkExchange.sol", "r") as file:
    exchange_file = file.read()

compiled_sol = compile_standard({
    "language": "Solidity",
    "sources": {"Verifier.sol": {"content": verifier_file}, "ZkExchange.sol": {"content": exchange_file}},
    "settings": {"outputSelection": {"*": {"*": ["abi", "evm.bytecode"]}}},
}, solc_version="0.8.0")

w3 = Web3(Web3.HTTPProvider("http://127.0.0.1:7545"))
chain_id = int(os.environ.get("CHAIN_ID", 1337))
my_address = os.environ.get("MY_ADDRESS")
private_key = os.environ.get("PRIVATE_KEY")

v_bytecode = compiled_sol["contracts"]["Verifier.sol"]["Groth16Verifier"]["evm"]["bytecode"]["object"]
v_abi = compiled_sol["contracts"]["Verifier.sol"]["Groth16Verifier"]["abi"]
VerifierContract = w3.eth.contract(abi=v_abi, bytecode=v_bytecode)
tx = VerifierContract.constructor().build_transaction({"chainId": chain_id, "gasPrice": w3.eth.gas_price, "from": my_address, "nonce": w3.eth.get_transaction_count(my_address)})
signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
v_receipt = w3.eth.wait_for_transaction_receipt(w3.eth.send_raw_transaction(signed_tx.raw_transaction))

e_bytecode = compiled_sol["contracts"]["ZkExchange.sol"]["ZkExchange"]["evm"]["bytecode"]["object"]
e_abi = compiled_sol["contracts"]["ZkExchange.sol"]["ZkExchange"]["abi"]
ExchangeContract = w3.eth.contract(abi=e_abi, bytecode=e_bytecode)
tx = ExchangeContract.constructor(v_receipt.contractAddress).build_transaction({"chainId": chain_id, "gasPrice": w3.eth.gas_price, "from": my_address, "nonce": w3.eth.get_transaction_count(my_address)})
signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
e_receipt = w3.eth.wait_for_transaction_receipt(w3.eth.send_raw_transaction(signed_tx.raw_transaction))

exchange = w3.eth.contract(address=e_receipt.contractAddress, abi=e_abi)
tx = exchange.functions.initializeRoot(int(root)).build_transaction({"chainId": chain_id, "gasPrice": w3.eth.gas_price, "from": my_address, "nonce": w3.eth.get_transaction_count(my_address)})
signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
w3.eth.wait_for_transaction_receipt(w3.eth.send_raw_transaction(signed_tx.raw_transaction))

with open("ZkExchange_abi.json", "w") as f:
    json.dump(e_abi, f)

print(f"DEPLOY SUCCESSFUL! COPY THIS TO .ENV:")
print(f"EXCHANGE_ADDRESS={e_receipt.contractAddress}")
