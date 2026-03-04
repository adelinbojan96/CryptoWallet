import json
from solcx import compile_standard

with open("./ZkExchange.sol", "r") as file:
    content = file.read()

compiled_sol = compile_standard({
    "language": "Solidity",
    "sources": {"ZkExchange.sol": {"content": content}},
    "settings": {"outputSelection": {"*": {"*": ["abi"]}}},
}, solc_version="0.8.0")

abi = compiled_sol["contracts"]["ZkExchange.sol"]["ZkExchange"]["abi"]

with open("ZkExchange_abi.json", "w") as f:
    json.dump(abi, f)
