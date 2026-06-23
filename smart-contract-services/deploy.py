import json
import os
import re
from web3 import Web3
from solcx import compile_standard, install_solc
from dotenv import load_dotenv

load_dotenv()
install_solc("0.8.0")


def set_env_var(path, key, value):
    """Rewrite the active `KEY=` line in a .env file (commented `#KEY=` lines are
    left untouched). Appends the key if it isn't present. This is what keeps every
    service pointed at the freshly deployed contract instead of a stale address."""
    try:
        with open(path) as f:
            lines = f.readlines()
    except FileNotFoundError:
        print(f"(skip {path}: not found)")
        return
    found, out = False, []
    for line in lines:
        if re.match(rf'^\s*{re.escape(key)}\s*=', line):
            out.append(f"{key}={value}\n")
            found = True
        else:
            out.append(line)
    if not found:
        out.append(f"{key}={value}\n")
    with open(path, "w") as f:
        f.writelines(out)
    print(f"updated {key} in {path}")

with open("./Verifier.sol", "r") as file:
    verifier_file = file.read()
with open("./ZkPrivacyExchange.sol", "r") as file:
    exchange_file = file.read()

compiled_sol = compile_standard({
    "language": "Solidity",
    "sources": {"Verifier.sol": {"content": verifier_file}, "ZkPrivacyExchange.sol": {"content": exchange_file}},
    "settings": {
        "optimizer": {"enabled": True, "runs": 200},
        "outputSelection": {"*": {"*": ["abi", "evm.bytecode"]}}
    },
}, solc_version="0.8.0")

w3_provider = os.environ.get("WEB3_PROVIDER")
w3 = Web3(Web3.HTTPProvider(w3_provider))
chain_id = w3.eth.chain_id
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

with open("ZkPrivacyExchange_abi.json", "w") as f:
    json.dump(e_abi, f)

# Propagate the ABI (now exposing getAllCommitments/seedCommitments) to the
# other services that talk to the contract directly. The pool operator's
# airdrop tool lives in ../commands and must read leaves from the chain too.
for extra in ["../commands/ZkPrivacyExchange_abi.json"]:
    try:
        with open(extra, "w") as f:
            json.dump(e_abi, f)
        print(f"ABI copied to {extra}")
    except FileNotFoundError:
        print(f"(skipped {extra}: path not present)")

# Propagate the freshly deployed address to every service's .env so nothing
# keeps talking to a stale contract address after a redeploy / chain reset.
for env_path in ["../.env", ".env", "../commands/.env"]:
    set_env_var(env_path, "EXCHANGE_ADDRESS", e_receipt.contractAddress)

print(f"DEPLOY SUCCESSFUL! EXCHANGE_ADDRESS={e_receipt.contractAddress}")