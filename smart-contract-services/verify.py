import json
from web3 import Web3
from solcx import compile_standard, install_solc

with open("./Verifier.sol", "r") as file:
    verifier_file = file.read()

install_solc("0.8.0")

compiled_sol = compile_standard(
    {
        "language": "Solidity",
        "sources": {"Verifier.sol": {"content": verifier_file}},
        "settings": {
            "outputSelection": {
                "*": {
                    "*": ["abi", "metadata", "evm.bytecode", "evm.bytecode.sourceMap"]
                }
            }
        },
    },
    solc_version="0.8.0",
)

abi = json.loads(compiled_sol["contracts"]["Verifier.sol"]["Groth16Verifier"]["metadata"])["output"]["abi"]

w3 = Web3(Web3.HTTPProvider("http://127.0.0.1:7545"))

contract_address = "0x717ba23D9e3c0c04A366f61f76754E45aF0cA3c8"
verifier = w3.eth.contract(address=contract_address, abi=abi)

with open("proof.json", "r") as f:
    proof = json.load(f)

with open("public.json", "r") as f:
    public_signals = json.load(f)

pA = [int(proof["pi_a"][0]), int(proof["pi_a"][1])]
pB = [
    [int(proof["pi_b"][0][1]), int(proof["pi_b"][0][0])],
    [int(proof["pi_b"][1][1]), int(proof["pi_b"][1][0])]
]
pC = [int(proof["pi_c"][0]), int(proof["pi_c"][1])]
pubSignals = [int(pub) for pub in public_signals]

result = verifier.functions.verifyProof(pA, pB, pC, pubSignals).call()
print(result)