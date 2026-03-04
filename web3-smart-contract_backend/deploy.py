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
accounts_col = db["accounts"]

user1 = accounts_col.find_one({"user_id": 1})
user2 = accounts_col.find_one({"user_id": 2})

leaf0 = user1["commitment"]
leaf1 = user2["commitment"]
leaf2 = run_js_hash("generate_hash.js", 0, 0, 0)
leaf3 = run_js_hash("generate_hash.js", 0, 0, 0)

hash01 = run_js_hash("hash_node.js", leaf0, leaf1)
hash23 = run_js_hash("hash_node.js", leaf2, leaf3)
old_root = run_js_hash("hash_node.js", hash01, hash23)

path_elements = [leaf1, hash23]
path_indices = [0, 0] 

trade_amount = 200

circuit_input = {
    "balance": user1["balance"],
    "salt": user1["salt"],
    "nonce": user1["nonce"],
    "amount": trade_amount,
    "pathElements": path_elements,
    "pathIndices": path_indices,
    "oldRoot": old_root
}

with open("input.json", "w") as f:
    json.dump(circuit_input, f)

subprocess.run(["node", "trade_js/generate_witness.js", "trade_js/trade.wasm", "input.json", "witness.wtns"])
subprocess.run(["snarkjs", "groth16", "prove", "trade_final.zkey", "witness.wtns", "proof.json", "public.json"])

with open("./Verifier.sol", "r") as file:
    verifier_file = file.read()
with open("./ZkExchange.sol", "r") as file:
    exchange_file = file.read()

compiled_sol = compile_standard({
    "language": "Solidity",
    "sources": {"Verifier.sol": {"content": verifier_file}, "ZkExchange.sol": {"content": exchange_file}},
    "settings": {"outputSelection": {"*": {"*": ["abi", "metadata", "evm.bytecode", "evm.bytecode.sourceMap"]}}},
}, solc_version="0.8.0")

w3 = Web3(Web3.HTTPProvider("http://127.0.0.1:7545"))
chain_id = 1337
my_address = os.environ.get("MY_ADDRESS")
private_key = os.environ.get("PRIVATE_KEY")

v_bytecode = compiled_sol["contracts"]["Verifier.sol"]["Groth16Verifier"]["evm"]["bytecode"]["object"]
v_abi = json.loads(compiled_sol["contracts"]["Verifier.sol"]["Groth16Verifier"]["metadata"])["output"]["abi"]
VerifierContract = w3.eth.contract(abi=v_abi, bytecode=v_bytecode)
tx = VerifierContract.constructor().build_transaction({"chainId": chain_id, "gasPrice": w3.eth.gas_price, "from": my_address, "nonce": w3.eth.get_transaction_count(my_address)})
signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
v_receipt = w3.eth.wait_for_transaction_receipt(w3.eth.send_raw_transaction(signed_tx.raw_transaction))

e_bytecode = compiled_sol["contracts"]["ZkExchange.sol"]["ZkExchange"]["evm"]["bytecode"]["object"]
e_abi = json.loads(compiled_sol["contracts"]["ZkExchange.sol"]["ZkExchange"]["metadata"])["output"]["abi"]
ExchangeContract = w3.eth.contract(abi=e_abi, bytecode=e_bytecode)
tx = ExchangeContract.constructor(v_receipt.contractAddress).build_transaction({"chainId": chain_id, "gasPrice": w3.eth.gas_price, "from": my_address, "nonce": w3.eth.get_transaction_count(my_address)})
signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
e_receipt = w3.eth.wait_for_transaction_receipt(w3.eth.send_raw_transaction(signed_tx.raw_transaction))

exchange = w3.eth.contract(address=e_receipt.contractAddress, abi=e_abi)

tx = exchange.functions.initializeRoot(int(old_root)).build_transaction({"chainId": chain_id, "gasPrice": w3.eth.gas_price, "from": my_address, "nonce": w3.eth.get_transaction_count(my_address)})
signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
w3.eth.wait_for_transaction_receipt(w3.eth.send_raw_transaction(signed_tx.raw_transaction))

with open("proof.json", "r") as f:
    proof = json.load(f)
with open("public.json", "r") as f:
    pub_signals = json.load(f)

pA = [int(proof["pi_a"][0]), int(proof["pi_a"][1])]
pB = [[int(proof["pi_b"][0][1]), int(proof["pi_b"][0][0])], [int(proof["pi_b"][1][1]), int(proof["pi_b"][1][0])]]
pC = [int(proof["pi_c"][0]), int(proof["pi_c"][1])]
pubSignals = [int(pub) for pub in pub_signals]

tx = exchange.functions.executeTrade(pA, pB, pC, pubSignals).build_transaction({"chainId": chain_id, "gasPrice": w3.eth.gas_price, "from": my_address, "nonce": w3.eth.get_transaction_count(my_address), "gas": 3000000})
signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
trade_receipt = w3.eth.wait_for_transaction_receipt(w3.eth.send_raw_transaction(signed_tx.raw_transaction))

new_leaf0 = str(pubSignals[0])
new_hash01 = run_js_hash("hash_node.js", new_leaf0, leaf1)
new_root = run_js_hash("hash_node.js", new_hash01, hash23)

accounts_col.update_one(
    {"user_id": 1},
    {"$set": {"balance": user1["balance"] - trade_amount, "nonce": user1["nonce"] + 1, "commitment": new_leaf0}}
)
db["merkle_tree"].update_one({}, {"$set": {"root": new_root}})

print(f"Merkle ZK-Trade successful! TX Hash: {trade_receipt.transactionHash.hex()}")