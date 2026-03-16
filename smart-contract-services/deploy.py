import json
import os
from web3 import Web3
from solcx import compile_standard, install_solc
from dotenv import load_dotenv

load_dotenv()
install_solc("0.8.0")

with open("./Verifier.sol", "r") as file:
    verifier_file = file.read()
with open("./ZkPrivacyExchange.sol", "r") as file:
    exchange_file = file.read()

compiled_sol = compile_standard({
    "language": "Solidity",
    "sources": {"Verifier.sol": {"content": verifier_file}, "ZkPrivacyExchange.sol": {"content": exchange_file}},
    "settings": {
        "optimizer": {
            "enabled": True,
            "runs": 200
        },
        "outputSelection": {"*": {"*": ["abi", "evm.bytecode"]}}
    },
}, solc_version="0.8.0")

w3_provider = os.environ.get("WEB3_PROVIDER")
w3 = Web3(Web3.HTTPProvider(w3_provider))

# MODIFICARE: Citim Chain ID direct de la nod, nu din .env
chain_id = w3.eth.chain_id
print(f"Connected to Ganache. Using Chain ID: {chain_id}")

my_address = os.environ.get("MY_ADDRESS")
private_key = os.environ.get("PRIVATE_KEY")

v_bytecode = compiled_sol["contracts"]["Verifier.sol"]["Groth16Verifier"]["evm"]["bytecode"]["object"]
v_abi = compiled_sol["contracts"]["Verifier.sol"]["Groth16Verifier"]["abi"]
VerifierContract = w3.eth.contract(abi=v_abi, bytecode=v_bytecode)

tx = VerifierContract.constructor().build_transaction({
    "chainId": chain_id,
    "gasPrice": w3.eth.gas_price,
    "from": my_address,
    "nonce": w3.eth.get_transaction_count(my_address)
})
signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
v_receipt = w3.eth.wait_for_transaction_receipt(w3.eth.send_raw_transaction(signed_tx.raw_transaction))

e_bytecode = compiled_sol["contracts"]["ZkPrivacyExchange.sol"]["ZkPrivacyExchange"]["evm"]["bytecode"]["object"]
e_abi = compiled_sol["contracts"]["ZkPrivacyExchange.sol"]["ZkPrivacyExchange"]["abi"]
ExchangeContract = w3.eth.contract(abi=e_abi, bytecode=e_bytecode)

tx = ExchangeContract.constructor(v_receipt.contractAddress).build_transaction({
    "chainId": chain_id,
    "gasPrice": w3.eth.gas_price,
    "from": my_address,
    "nonce": w3.eth.get_transaction_count(my_address)
})
signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
e_receipt = w3.eth.wait_for_transaction_receipt(w3.eth.send_raw_transaction(signed_tx.raw_transaction))

exchange = w3.eth.contract(address=e_receipt.contractAddress, abi=e_abi)
tx = exchange.functions.initializeState(0).build_transaction({
    "chainId": chain_id,
    "gasPrice": w3.eth.gas_price,
    "from": my_address,
    "nonce": w3.eth.get_transaction_count(my_address)
})
signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
w3.eth.wait_for_transaction_receipt(w3.eth.send_raw_transaction(signed_tx.raw_transaction))

with open("ZkPrivacyExchange_abi.json", "w") as f:
    json.dump(e_abi, f)

print(f"DEPLOY SUCCESSFUL! COPY THIS TO .ENV:")
print(f"EXCHANGE_ADDRESS={e_receipt.contractAddress}")
# De asemenea, actualizeaza manual CHAIN_ID in .env cu {chain_id} daca vrei sa fii sigur
