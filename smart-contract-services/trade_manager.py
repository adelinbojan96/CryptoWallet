import os
import redis
import json
import subprocess
import atexit
from pymongo import MongoClient
from dotenv import load_dotenv
from web3 import Web3

load_dotenv()

client = MongoClient(os.environ.get("MONGO_URI"))
db = client["CryptoWalletDB"]
r = redis.Redis(host=os.getenv("REDIS_HOST", "localhost"), port=6379, db=0, decode_responses=True)

w3_provider = os.environ.get("WEB3_PROVIDER")
w3 = Web3(Web3.HTTPProvider(w3_provider))
private_key = os.environ.get("PRIVATE_KEY")
my_address = os.environ.get("MY_ADDRESS")
contract_address = os.environ.get("EXCHANGE_ADDRESS")

with open("ZkExchange_abi.json", "r") as f:
    exchange_abi = json.load(f)

exchange_contract = w3.eth.contract(address=contract_address, abi=exchange_abi)

hash_proc = subprocess.Popen(["node", "hash_daemon.js"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)

def cleanup():
    hash_proc.terminate()

atexit.register(cleanup)

def get_commitment(token_id, balance, salt, nonce):
    hash_proc.stdin.write(f"commit {token_id} {balance} {salt} {nonce}\n")
    hash_proc.stdin.flush()
    return hash_proc.stdout.readline().strip()

def hash_nodes(left, right):
    hash_proc.stdin.write(f"hash {left} {right}\n")
    hash_proc.stdin.flush()
    return hash_proc.stdout.readline().strip()

def get_merkle_proof(leaves, index):
    proof = []
    indices = []
    current_level = leaves.copy()
    idx = index
    for _ in range(8):
        indices.append(idx % 2)
        proof.append(current_level[idx + 1] if idx % 2 == 0 else current_level[idx - 1])
        next_level = []
        for i in range(0, len(current_level), 2):
            next_level.append(hash_nodes(current_level[i], current_level[i+1]))
        current_level = next_level
        idx //= 2
    return proof, indices

def build_tree_and_root(leaves):
    current_level = leaves.copy()
    for _ in range(8):
        next_level = []
        for i in range(0, len(current_level), 2):
            next_level.append(hash_nodes(current_level[i], current_level[i+1]))
        current_level = next_level
    return current_level[0]

def submit_proof_to_blockchain(proof_name):
    with open(f"proof_{proof_name}.json", "r") as f:
        proof = json.load(f)
    with open(f"public_{proof_name}.json", "r") as f:
        pub_signals = json.load(f)

    pA = [int(proof["pi_a"][0]), int(proof["pi_a"][1])]
    pB = [
        [int(proof["pi_b"][0][1]), int(proof["pi_b"][0][0])],
        [int(proof["pi_b"][1][1]), int(proof["pi_b"][1][0])]
    ]
    pC = [int(proof["pi_c"][0]), int(proof["pi_c"][1])]
    pubSignals = [int(x) for x in pub_signals]

    nonce = w3.eth.get_transaction_count(my_address)
    tx = exchange_contract.functions.executeTrade(pA, pB, pC, pubSignals).build_transaction({
        "chainId": int(os.environ.get("CHAIN_ID", 1337)),
        "gasPrice": w3.eth.gas_price,
        "from": my_address,
        "nonce": nonce
    })

    signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
    tx_hash = w3.eth.send_raw_transaction(signed_tx.raw_transaction)
    receipt = w3.eth.wait_for_transaction_receipt(tx_hash)
    return receipt.transactionHash.hex()

def generate_zk_proof(trade_data, proof_name):
    with open("input.json", "w") as f:
        json.dump(trade_data, f)
    subprocess.run(["node", "trade_js/generate_witness.js", "trade_js/trade.wasm", "input.json", "witness.wtns"], check=True)
    subprocess.run(["snarkjs", "groth16", "prove", "trade_final.zkey", "witness.wtns", f"proof_{proof_name}.json", f"public_{proof_name}.json"], check=True)
    tx_hash = submit_proof_to_blockchain(proof_name)
    return tx_hash

def execute_transfer(sender_account_id, receiver_account_id, token_id, amount):
    accounts = {acc["account_id"]: acc for acc in db.accounts.find()}
    zero_comm = get_commitment(0, 0, 0, 0)
    leaves = [zero_comm] * 256
    for acc_id, acc in accounts.items():
        leaves[acc_id] = acc["commitment"]

    old_root = build_tree_and_root(leaves)
    s_acc = db.accounts.find_one({"account_id": sender_account_id})
    r_acc = db.accounts.find_one({"account_id": receiver_account_id})

    s_proof, s_indices = get_merkle_proof(leaves, sender_account_id)

    mid_leaves = leaves.copy()
    mid_leaves[sender_account_id] = get_commitment(token_id, s_acc["balance"] - amount, s_acc["salt"], s_acc["nonce"] + 1)

    r_proof, r_indices = get_merkle_proof(mid_leaves, receiver_account_id)

    trade_input = {
        "oldRoot": old_root, "tokenId": token_id, "amount": amount, "fee": 0,
        "senderBalance": s_acc["balance"], "receiverBalance": r_acc["balance"],
        "senderNonce": s_acc["nonce"], "receiverNonce": r_acc["nonce"],
        "senderSalt": s_acc["salt"], "receiverSalt": r_acc["salt"],
        "senderPathElements": s_proof, "senderPathIndices": s_indices,
        "receiverPathElements": r_proof, "receiverPathIndices": r_indices
    }

    tx_hash = generate_zk_proof(trade_input, "transfer")

    db.accounts.update_one({"_id": s_acc["_id"]}, {"$inc": {"balance": -amount, "nonce": 1}})
    db.accounts.update_one({"_id": r_acc["_id"]}, {"$inc": {"balance": amount, "nonce": 1}})

    s_acc = db.accounts.find_one({"_id": s_acc["_id"]})
    r_acc = db.accounts.find_one({"_id": r_acc["_id"]})

    mid_leaves[receiver_account_id] = get_commitment(token_id, r_acc["balance"], r_acc["salt"], r_acc["nonce"])

    for acc in [s_acc, r_acc]:
        db.accounts.update_one({"_id": acc["_id"]}, {"$set": {"commitment": mid_leaves[acc["account_id"]]}})

    final_root = build_tree_and_root(mid_leaves)
    db.merkle_tree.update_one({}, {"$set": {"root": final_root}})
    print(f"Transfer {amount} units | Blockchain TX: {tx_hash} | Root: {final_root}")

def execute_swap(user_id, usd_amount, crypto_slug, crypto_token_id):
    raw_price = r.get(f"price:{crypto_slug}")
    if not raw_price:
        return

    price_data = json.loads(raw_price)
    crypto_amount = int((usd_amount / price_data["current_price"]) * 1000000)

    user_usd = db.accounts.find_one({"user_id": user_id, "token_id": 0})
    pool_usd = db.accounts.find_one({"user_id": 0, "token_id": 0})

    if user_usd and pool_usd:
        execute_transfer(user_usd["account_id"], pool_usd["account_id"], 0, usd_amount)

    user_crypto = db.accounts.find_one({"user_id": user_id, "token_id": crypto_token_id})
    pool_crypto = db.accounts.find_one({"user_id": 0, "token_id": crypto_token_id})

    if user_crypto and pool_crypto:
        execute_transfer(pool_crypto["account_id"], user_crypto["account_id"], crypto_token_id, crypto_amount)

if __name__ == "__main__":
    execute_swap(1, 100, "bitcoin", 1)
