import json
import os
import subprocess
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from web3 import Web3
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv()

w3 = Web3(Web3.HTTPProvider("http://127.0.0.1:7545"))
MONGO_URI = os.environ.get("MONGO_URI")
client = MongoClient(MONGO_URI)
db = client["CryptoWalletDB"]
accounts_col = db["accounts"]

EXCHANGE_ADDRESS = os.environ.get("EXCHANGE_ADDRESS")
with open("ZkExchange_abi.json", "r") as f:
    EXCHANGE_ABI = json.load(f)

def run_js_hash(script, *args):
    res = subprocess.run(["node", script, *[str(a) for a in args]], capture_output=True, text=True)
    if res.returncode != 0 or not res.stdout.strip():
        raise Exception(f"Eroare JS in {script}: {res.stderr}")
    return res.stdout.strip()

def hash_level(nodes):
    return [run_js_hash("hash_node.js", nodes[i], nodes[i+1]) for i in range(0, len(nodes), 2)]

@csrf_exempt
def execute_zk_trade(request):
    if request.method == "POST":
        data = json.loads(request.body)
        sender_id = data.get("sender_id")
        receiver_id = data.get("receiver_id")
        amount = int(data.get("amount"))
        fee = int(data.get("fee", 2))

        sender = accounts_col.find_one({"user_id": sender_id})
        receiver = accounts_col.find_one({"user_id": receiver_id})

        if not sender or not receiver:
            return JsonResponse({"status": "error", "message": "Sender or Receiver not found in DB"}, status=400)

        all_accounts = list(accounts_col.find().sort("account_id", 1))
        zero_leaf = run_js_hash("generate_hash.js", 0, 0, 0, 0)

        leaves = []
        sender_index = -1
        for i in range(16):
            if i < len(all_accounts):
                leaves.append(all_accounts[i]["commitment"])
                if all_accounts[i]["user_id"] == sender_id:
                    sender_index = i
            else:
                leaves.append(zero_leaf)

        if sender_index == -1:
            return JsonResponse({"status": "error", "message": "Sender not found in tree"}, status=400)

        def hash_level(nodes):
            return [run_js_hash("hash_node.js", nodes[i], nodes[i+1]) for i in range(0, len(nodes), 2)]

        level1 = hash_level(leaves)
        level2 = hash_level(level1)
        level3 = hash_level(level2)
        old_root = hash_level(level3)[0]

        path_elements = []
        path_indices = []
        idx = sender_index

        for level in [leaves, level1, level2, level3]:
            sibling_idx = idx + 1 if idx % 2 == 0 else idx - 1
            path_elements.append(level[sibling_idx])
            path_indices.append(idx % 2)
            idx //= 2

        circuit_input = {
            "tokenId": sender["token_id"],
            "balance": sender["balance"],
            "salt": sender["salt"],
            "nonce": sender["nonce"],
            "amount": amount,
            "fee": fee,
            "pathElements": path_elements,
            "pathIndices": path_indices,
            "oldRoot": old_root
        }

        with open("input.json", "w") as f:
            json.dump(circuit_input, f)

        for filename in ["witness.wtns", "proof.json", "public.json"]:
            if os.path.exists(filename):
                os.remove(filename)

        try:
            subprocess.run(["node", "trade_js/generate_witness.js", "trade_js/trade.wasm", "input.json", "witness.wtns"], check=True, capture_output=True, text=True)
            subprocess.run(["snarkjs", "groth16", "prove", "trade_final.zkey", "witness.wtns", "proof.json", "public.json"], check=True, capture_output=True, text=True)
        except subprocess.CalledProcessError as e:
            return JsonResponse({"status": "error", "message": "ZKP Failed", "details": e.stderr or e.stdout}, status=400)

        with open("proof.json", "r") as f:
            proof = json.load(f)
        with open("public.json", "r") as f:
            pub_signals = json.load(f)

        pA = [int(proof["pi_a"][0]), int(proof["pi_a"][1])]
        pB = [[int(proof["pi_b"][0][1]), int(proof["pi_b"][0][0])], [int(proof["pi_b"][1][1]), int(proof["pi_b"][1][0])]]
        pC = [int(proof["pi_c"][0]), int(proof["pi_c"][1])]
        pubSignals = [int(pub) for pub in pub_signals]

        exchange = w3.eth.contract(address=EXCHANGE_ADDRESS, abi=EXCHANGE_ABI)
        chain_id = int(os.environ.get("CHAIN_ID", 1337))
        my_address = os.environ.get("MY_ADDRESS")
        private_key = os.environ.get("PRIVATE_KEY")

        tx = exchange.functions.executeTrade(pA, pB, pC, pubSignals).build_transaction({
            "chainId": chain_id,
            "gas": 3000000,
            "from": my_address,
            "nonce": w3.eth.get_transaction_count(my_address)
        })

        signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
        tx_hash = w3.eth.send_raw_transaction(signed_tx.raw_transaction)
        w3.eth.wait_for_transaction_receipt(tx_hash)

        new_root = str(pubSignals[0])
        new_balance = sender["balance"] - amount - fee
        new_nonce = sender["nonce"] + 1
        new_leaf = run_js_hash("generate_hash.js", sender["token_id"], new_balance, sender["salt"], new_nonce)

        accounts_col.update_one(
            {"user_id": sender_id},
            {"$set": {"balance": new_balance, "nonce": new_nonce, "commitment": new_leaf}}
        )
        db["merkle_tree"].update_one({}, {"$set": {"root": new_root}})

        return JsonResponse({
            "status": "success",
            "tx_hash": tx_hash.hex(),
            "new_balance": new_balance,
            "fee_charged": fee
        })
    if request.method == "POST":
        data = json.loads(request.body)
        sender_id = data.get("sender_id")
        receiver_id = data.get("receiver_id")
        amount = int(data.get("amount"))
        fee = int(data.get("fee", 2))

        sender = accounts_col.find_one({"user_id": sender_id})
        receiver = accounts_col.find_one({"user_id": receiver_id})

        comm1 = sender["commitment"]
        comm2 = receiver["commitment"]
        zero_leaf = run_js_hash("generate_hash.js", 0, 0, 0, 0)
        leaves = [comm1, comm2] + [zero_leaf] * 14

        level1 = hash_level(leaves)
        level2 = hash_level(level1)
        level3 = hash_level(level2)
        old_root = hash_level(level3)[0]

        path_elements = [leaves[1], level1[1], level2[1], level3[1]]
        path_indices = [0, 0, 0, 0]

        circuit_input = {
            "tokenId": sender["token_id"],
            "balance": sender["balance"],
            "salt": sender["salt"],
            "nonce": sender["nonce"],
            "amount": amount,
            "fee": fee,
            "pathElements": path_elements,
            "pathIndices": path_indices,
            "oldRoot": old_root
        }

        with open("input.json", "w") as f:
            json.dump(circuit_input, f)

        for filename in ["witness.wtns", "proof.json", "public.json"]:
            if os.path.exists(filename):
                os.remove(filename)

        try:
            subprocess.run(["node", "trade_js/generate_witness.js", "trade_js/trade.wasm", "input.json", "witness.wtns"], check=True, capture_output=True, text=True)
            subprocess.run(["snarkjs", "groth16", "prove", "trade_final.zkey", "witness.wtns", "proof.json", "public.json"], check=True, capture_output=True, text=True)
        except subprocess.CalledProcessError as e:
            return JsonResponse({"status": "error", "message": "ZKP Failed", "debug_circuit_input": circuit_input, "details": e.stderr or e.stdout}, status=400)

        with open("proof.json", "r") as f:
            proof = json.load(f)
        with open("public.json", "r") as f:
            pub_signals = json.load(f)

        pA = [int(proof["pi_a"][0]), int(proof["pi_a"][1])]
        pB = [[int(proof["pi_b"][0][1]), int(proof["pi_b"][0][0])], [int(proof["pi_b"][1][1]), int(proof["pi_b"][1][0])]]
        pC = [int(proof["pi_c"][0]), int(proof["pi_c"][1])]
        pubSignals = [int(pub) for pub in pub_signals]

        exchange = w3.eth.contract(address=EXCHANGE_ADDRESS, abi=EXCHANGE_ABI)
        chain_id = int(os.environ.get("CHAIN_ID", 1337))
        my_address = os.environ.get("MY_ADDRESS")
        private_key = os.environ.get("PRIVATE_KEY")

        tx = exchange.functions.executeTrade(pA, pB, pC, pubSignals).build_transaction({
            "chainId": chain_id,
            "gas": 3000000,
            "from": my_address,
            "nonce": w3.eth.get_transaction_count(my_address)
        })

        signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
        tx_hash = w3.eth.send_raw_transaction(signed_tx.raw_transaction)
        w3.eth.wait_for_transaction_receipt(tx_hash)

        new_root = str(pubSignals[0])
        new_balance = sender["balance"] - amount - fee
        new_nonce = sender["nonce"] + 1
        new_leaf0 = run_js_hash("generate_hash.js", sender["token_id"], new_balance, sender["salt"], new_nonce)

        accounts_col.update_one(
            {"user_id": sender_id},
            {"$set": {"balance": new_balance, "nonce": new_nonce, "commitment": new_leaf0}}
        )
        db["merkle_tree"].update_one({}, {"$set": {"root": new_root}})

        return JsonResponse({
            "status": "success",
            "tx_hash": tx_hash.hex(),
            "new_balance": new_balance,
            "fee_charged": fee
        })
    if request.method == "POST":
        data = json.loads(request.body)
        sender_id = data.get("sender_id")
        receiver_id = data.get("receiver_id")
        amount = int(data.get("amount"))
        fee = int(data.get("fee", 2))

        sender = accounts_col.find_one({"user_id": sender_id})
        receiver = accounts_col.find_one({"user_id": receiver_id})

        comm1 = sender["commitment"]
        comm2 = receiver["commitment"]
        zero_leaf = run_js_hash("generate_hash.js", 0, 0, 0, 0)
        leaves = [comm1, comm2] + [zero_leaf] * 14

        level1 = hash_level(leaves)
        level2 = hash_level(level1)
        level3 = hash_level(level2)
        old_root = hash_level(level3)[0]

        path_elements = [leaves[1], level1[1], level2[1], level3[1]]
        path_indices = [0, 0, 0, 0]

        circuit_input = {
            "tokenId": sender["token_id"],
            "balance": sender["balance"],
            "salt": sender["salt"],
            "nonce": sender["nonce"],
            "amount": amount,
            "fee": fee,
            "pathElements": path_elements,
            "pathIndices": path_indices,
            "oldRoot": old_root
        }

        with open("input.json", "w") as f:
            json.dump(circuit_input, f)

        for filename in ["witness.wtns", "proof.json", "public.json"]:
            if os.path.exists(filename):
                os.remove(filename)

        try:
            subprocess.run(["node", "trade_js/generate_witness.js", "trade_js/trade.wasm", "input.json", "witness.wtns"], check=True, capture_output=True, text=True)
            subprocess.run(["snarkjs", "groth16", "prove", "trade_final.zkey", "witness.wtns", "proof.json", "public.json"], check=True, capture_output=True, text=True)
        except subprocess.CalledProcessError as e:
            return JsonResponse({"status": "error", "message": "ZKP Failed", "debug_circuit_input": circuit_input, "details": e.stderr or e.stdout}, status=400)

        with open("proof.json", "r") as f:
            proof = json.load(f)
        with open("public.json", "r") as f:
            pub_signals = json.load(f)

        pA = [int(proof["pi_a"][0]), int(proof["pi_a"][1])]
        pB = [[int(proof["pi_b"][0][1]), int(proof["pi_b"][0][0])], [int(proof["pi_b"][1][1]), int(proof["pi_b"][1][0])]]
        pC = [int(proof["pi_c"][0]), int(proof["pi_c"][1])]
        pubSignals = [int(pub) for pub in pub_signals]

        exchange = w3.eth.contract(address=EXCHANGE_ADDRESS, abi=EXCHANGE_ABI)

        chain_id = int(os.environ.get("CHAIN_ID", 1337))
        my_address = os.environ.get("MY_ADDRESS")
        private_key = os.environ.get("PRIVATE_KEY")

        tx = exchange.functions.executeTrade(pA, pB, pC, pubSignals).build_transaction({
            "chainId": chain_id,
            "gas": 3000000,
            "from": my_address,
            "nonce": w3.eth.get_transaction_count(my_address)
        })

        signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
        tx_hash = w3.eth.send_raw_transaction(signed_tx.raw_transaction)
        w3.eth.wait_for_transaction_receipt(tx_hash)

        new_leaf0 = str(pubSignals[0])
        leaves[0] = new_leaf0
        level1 = hash_level(leaves)
        level2 = hash_level(level1)
        level3 = hash_level(level2)
        new_root = hash_level(level3)[0]

        accounts_col.update_one(
            {"user_id": sender_id},
            {"$set": {"balance": sender["balance"] - amount - fee, "nonce": sender["nonce"] + 1, "commitment": new_leaf0}}
        )
        db["merkle_tree"].update_one({}, {"$set": {"root": new_root}})

        return JsonResponse({
            "status": "success",
            "tx_hash": tx_hash.hex(),
            "new_balance": sender["balance"] - amount - fee,
            "fee_charged": fee
        })
