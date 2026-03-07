import os
import json
from web3 import Web3
from dotenv import load_dotenv

load_dotenv()

w3 = Web3(Web3.HTTPProvider("http://127.0.0.1:7545"))

with open("ZkExchange_abi.json", "r") as f:
    abi = json.load(f)

contract_address = os.environ.get("EXCHANGE_ADDRESS")
exchange_contract = w3.eth.contract(address=contract_address, abi=abi)

events = exchange_contract.events.TradeExecuted.get_logs(from_block=0)

for event in events:
    args = event["args"]
    print(f"--- Event Found in Block {event['blockNumber']} ---")
    print(f"Sender ID: {args['senderId']}")
    print(f"Receiver ID: {args['receiverId']}")
    print(f"Token ID: {args['tokenId']}")
    print(f"Amount: {args['amount']}")
    print(f"Fee: {args['fee']}")
    print(f"New Root: {args['newRoot']}")
    print("-----------------------------------")
