import json
import subprocess
import os
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from pymongo import MongoClient
from web3 import Web3
from dotenv import load_dotenv

load_dotenv()

client = MongoClient("mongodb://localhost:27017/")
db = client["zk_exchange"]
accounts_col = db["accounts"]

w3 = Web3(Web3.HTTPProvider("http://127.0.0.1:7545"))
EXCHANGE_ADDRESS = "0x8CD9Eac5c1BAD9586F6f047f3c5AB26FE812307a"

with open("ZkExchange_abi.json", "r") as f:
    EXCHANGE_ABI = json.load(f)

def run_js_hash(script, *args):
    res = subprocess.run(["node", script, *[str(a) for a in args]], capture_output=True, text=True)
    return res.stdout.strip()

@csrf_exempt
def execute_zk_trade(request):
    if request.method == "POST":
        data = json.loads(request.body)
        user_id = data.get("user_id")
        amount = int(data.get("amount"))

        user = accounts_col.find_one({"user_id": user_id})

        user2 = accounts_col.find_one({"user_id": 2})
        leaf1 = user2["commitment"]
        leaf2 = run_js_hash("generate_hash.js", 0, 0, 0)
        leaf3 = run_js_hash("generate_hash.js", 0, 0, 0)
        hash23 = run_js_hash("hash_node.js", leaf2, leaf3)

        old_root = db["merkle_tree"].find_one()["root"]

        circuit_input = {
            "balance": user["balance"],
            "salt": user["salt"],
            "nonce": user["nonce"],
            "amount": amount,
            "pathElements": [leaf1, hash23],
            "pathIndices": [0, 0],
            "oldRoot": old_root
        }

        with open("input.json", "w") as f:
            json.dump(circuit_input, f)

        subprocess.run(["node", "trade_js/generate_witness.js", "trade_js/trade.wasm", "input.json", "witness.wtns"])
        subprocess.run(["snarkjs", "groth16", "prove", "trade_final.zkey", "witness.wtns", "proof.json", "public.json"])

        with open("proof.json", "r") as f:
            proof = json.load(f)
        with open("public.json", "r") as f:
            pub_signals = json.load(f)

        pA = [int(proof["pi_a"][0]), int(proof["pi_a"][1])]
        pB = [[int(proof["pi_b"][0][1]), int(proof["pi_b"][0][0])], [int(proof["pi_b"][1][1]), int(proof["pi_b"][1][0])]]
        pC = [int(proof["pi_c"][0]), int(proof["pi_c"][1])]
        pubSignals = [int(pub) for pub in pub_signals]

        exchange = w3.eth.contract(address=EXCHANGE_ADDRESS, abi=EXCHANGE_ABI)

        tx = exchange.functions.executeTrade(pA, pB, pC, pubSignals).build_transaction({
            "chainId": 1337,
            "gas": 3000000,
            "from": os.environ.get("MY_ADDRESS"),
            "nonce": w3.eth.get_transaction_count(os.environ.get("MY_ADDRESS"))
        })

        signed_tx = w3.eth.account.sign_transaction(tx, private_key=os.environ.get("PRIVATE_KEY"))
        tx_hash = w3.eth.send_raw_transaction(signed_tx.raw_transaction)
        w3.eth.wait_for_transaction_receipt(tx_hash)

        new_leaf0 = str(pubSignals[0])
        new_hash01 = run_js_hash("hash_node.js", new_leaf0, leaf1)
        new_root = run_js_hash("hash_node.js", new_hash01, hash23)

        accounts_col.update_one(
            {"user_id": user_id},
            {"$set": {"balance": user["balance"] - amount, "nonce": user["nonce"] + 1, "commitment": new_leaf0}}
        )
        db["merkle_tree"].update_one({}, {"$set": {"root": new_root}})

        return JsonResponse({"status": "success", "tx_hash": tx_hash.hex(), "new_balance": user["balance"] - amount})
