import json
import os
import re
from web3 import Web3
from solcx import compile_standard, install_solc
from dotenv import load_dotenv

load_dotenv()
install_solc("0.8.0")


def set_env_var(path, key, value):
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

def deploy(constructor_call, name):
    """Deploy with a gas margin and verify the code landed.

    Ganache can report status 1 for a CREATE whose code-deposit step ran out of gas and
    store no code. build_transaction's estimate is exact, so a deploy sent with exactly
    the estimate can silently produce a codeless contract. Pad it and check."""
    estimate = constructor_call.estimate_gas({"from": my_address})
    tx = constructor_call.build_transaction({
        "chainId": chain_id,
        "gasPrice": w3.eth.gas_price,
        "from": my_address,
        "gas": int(estimate * 1.5),
        "nonce": w3.eth.get_transaction_count(my_address, "pending"),
    })
    signed = w3.eth.account.sign_transaction(tx, private_key=private_key)
    receipt = w3.eth.wait_for_transaction_receipt(w3.eth.send_raw_transaction(signed.raw_transaction))
    code = w3.eth.get_code(receipt.contractAddress) if receipt.contractAddress else b""
    if receipt.status != 1 or len(code) == 0:
        raise SystemExit(f"{name} deploy FAILED: status={receipt.status}, code bytes={len(code)}, "
                         f"gasUsed={receipt.gasUsed}/{tx['gas']}. Nothing was written to .env.")
    print(f"{name} deployed at {receipt.contractAddress} ({len(code)} code bytes, gas {receipt.gasUsed}/{tx['gas']})")
    return receipt


v_bytecode = compiled_sol["contracts"]["Verifier.sol"]["Groth16Verifier"]["evm"]["bytecode"]["object"]
v_abi = compiled_sol["contracts"]["Verifier.sol"]["Groth16Verifier"]["abi"]
VerifierContract = w3.eth.contract(abi=v_abi, bytecode=v_bytecode)
v_receipt = deploy(VerifierContract.constructor(), "Groth16Verifier")

e_bytecode = compiled_sol["contracts"]["ZkPrivacyExchange.sol"]["ZkPrivacyExchange"]["evm"]["bytecode"]["object"]
e_abi = compiled_sol["contracts"]["ZkPrivacyExchange.sol"]["ZkPrivacyExchange"]["abi"]
ExchangeContract = w3.eth.contract(abi=e_abi, bytecode=e_bytecode)
e_receipt = deploy(ExchangeContract.constructor(v_receipt.contractAddress), "ZkPrivacyExchange")

with open("ZkPrivacyExchange_abi.json", "w") as f:
    json.dump(e_abi, f)


for extra in ["../commands/ZkPrivacyExchange_abi.json"]:
    try:
        with open(extra, "w") as f:
            json.dump(e_abi, f)
        print(f"ABI copied to {extra}")
    except FileNotFoundError:
        print(f"(skipped {extra}: path not present)")

for env_path in ["../.env", ".env", "../commands/.env"]:
    set_env_var(env_path, "EXCHANGE_ADDRESS", e_receipt.contractAddress)

print(f"DEPLOY SUCCESSFUL! EXCHANGE_ADDRESS={e_receipt.contractAddress}")
