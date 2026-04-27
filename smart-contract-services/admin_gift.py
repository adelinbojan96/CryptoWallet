import os
import sys
import json
import subprocess
import atexit
import requests
import ecies
import time
from pymongo import MongoClient
from dotenv import load_dotenv
from web3 import Web3
from coincurve import PrivateKey as CCPrivateKey

# Indexurile corectate conform noului circuit cu 8 semnale
OLD_ROOT_IDX = 7
NEW_ROOT_IDX = 0
S_COMM_IDX = 3
R_COMM_IDX = 4
NULLIFIER_IDX = 5

# FORȚĂM ÎNCĂRCAREA NOII ADRESE DIN .ENV (Ignorăm cache-ul terminalului)
load_dotenv(override=True)

# --- CONFIGURARE BAZA DE DATE & WEB3 ---
client = MongoClient(os.environ.get("MONGO_URI"))
db = client["CryptoWalletDB"]

w3 = Web3(Web3.HTTPProvider(os.environ.get("WEB3_PROVIDER")))
private_key = os.environ.get("PRIVATE_KEY")
my_address = os.environ.get("MY_ADDRESS")
contract_address = os.environ.get("EXCHANGE_ADDRESS")

priv_key_hex = private_key.replace('0x', '')
pool_public_key = "0x" + CCPrivateKey(bytes.fromhex(priv_key_hex)).public_key.format(False).hex()

base_dir = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(base_dir, "ZkPrivacyExchange_abi.json"), "r") as f:
    exchange_abi = json.load(f)
exchange_contract = w3.eth.contract(address=contract_address, abi=exchange_abi)

hash_proc = subprocess.Popen(["node", "hash_daemon.js"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
atexit.register(lambda: hash_proc.terminate())

def safe_hash_command(command):
    hash_proc.stdin.write(command + "\n")
    hash_proc.stdin.flush()
    return hash_proc.stdout.readline().strip()

def get_commitment(token_id, balance, salt, nonce):
    return safe_hash_command(f"commit {token_id} {balance} {salt} {nonce}")

def hash_nodes(left, right):
    return safe_hash_command(f"hash {left} {right}")

def build_tree_and_root(leaves):
    current_level = leaves.copy()
    for _ in range(8):
        next_level = [hash_nodes(current_level[i], current_level[i+1]) for i in range(0, len(current_level), 2)]
        current_level = next_level
    return current_level[0]

def get_merkle_proof(leaves, index):
    proof, indices = [], []
    idx = index
    current_level = leaves.copy()
    for _ in range(8):
        indices.append(idx % 2)
        proof.append(current_level[idx + 1] if idx % 2 == 0 else current_level[idx - 1])
        next_level = [hash_nodes(current_level[i], current_level[i+1]) for i in range(0, len(current_level), 2)]
        current_level = next_level
        idx //= 2
    return proof, indices

def submit_to_blockchain(proof, pub_signals, enc_sender, enc_receiver, old_root):
    pA = [int(proof["pi_a"][0]), int(proof["pi_a"][1])]
    pB = [[int(proof["pi_b"][0][1]), int(proof["pi_b"][0][0])], [int(proof["pi_b"][1][1]), int(proof["pi_b"][1][0])]]
    pC = [int(proof["pi_c"][0]), int(proof["pi_c"][1])]
    pub_sigs = [int(x) for x in pub_signals]

    enc_s = bytes.fromhex(enc_sender.replace('0x', ''))
    enc_r = bytes.fromhex(enc_receiver.replace('0x', ''))

    # --- ZONĂ DE DEBUG SUPREM ---
    contract_root = exchange_contract.functions.stateRoot().call()
    print("\n" + "="*50)
    print("🔍 DEBUG ROOT-URI (De ce dă Revert?):")
    print(f"1. Rădăcina pe BLOCKCHAIN: {contract_root}")
    print(f"2. Rădăcina în MONGO DB:   {old_root}")
    print(f"3. Rădăcina în DOVADA ZK:  {pub_signals[OLD_ROOT_IDX]}")
    print("="*50 + "\n")

    if str(contract_root) != str(old_root):
        print("🚨 EROARE: Blockchain-ul și MongoDB sunt desincronizate!")
        if contract_root == 0:
            print("💡 SOLUȚIE: Contractul este NOU (rădăcină 0). Trebuie să rulezi 'python reset_system.py' ca să-l inițializezi!")
        sys.exit(1)
    # -----------------------------

    print("-> Simulam tranzactia pe nod pentru a extrage eventualele erori...")
    try:
        exchange_contract.functions.executePrivateTrade(
            pA, pB, pC, pub_sigs, enc_s, enc_r
        ).call({'from': my_address})
        print("-> ✅ Simulare reușită! Blockchain-ul acceptă dovada.")
    except Exception as sim_err:
        print("\n" + "="*60)
        print("❌ EROARE EXACTĂ DE LA SMART CONTRACT ❌")
        print(f"Motiv: {sim_err}")
        print("="*60 + "\n")
        sys.exit(1)

    print("-> Semnăm și trimitem tranzacția reală...")
    tx = exchange_contract.functions.executePrivateTrade(
        pA, pB, pC, pub_sigs, enc_s, enc_r
    ).build_transaction({
        "chainId": w3.eth.chain_id,
        "gasPrice": w3.eth.gas_price,
        "gas": 3000000,
        "from": my_address,
        "nonce": w3.eth.get_transaction_count(my_address)
    })

    signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
    tx_receipt = w3.eth.send_raw_transaction(signed_tx.raw_transaction)
    receipt = w3.eth.wait_for_transaction_receipt(tx_receipt)
    if receipt.status == 0:
        raise Exception("Revert misterios pe blockchain!")
    return tx_receipt.hex()

def give_gift(target_account_id, target_public_key):
    print(f"Initiem transfer de 500$ din Pool catre Contul #{target_account_id}...")

    pool_acc = db.accounts.find_one({"account_id": 0})
    decrypted_pool = ecies.decrypt(priv_key_hex, bytes.fromhex(pool_acc["encrypted_state"])).decode('utf-8')
    pool_state = json.loads(decrypted_pool)

    leaves = [get_commitment(0, "0", "0", 0)] * 256
    for acc in db.accounts.find({"account_id": {"$lt": 256}}):
        leaves[acc["account_id"]] = acc["commitment"]

    s_proof, s_indices = get_merkle_proof(leaves, 0)
    old_root = build_tree_and_root(leaves)

    gift_amount = 500 * (10**18)
    new_pool_balance = int(pool_state["balance"]) - gift_amount
    new_pool_nonce = int(pool_state["nonce"]) + 1

    new_pool_comm = get_commitment(0, str(new_pool_balance), pool_state["salt"], new_pool_nonce)

    mid_leaves = leaves.copy()
    mid_leaves[0] = new_pool_comm
    r_proof, r_indices = get_merkle_proof(mid_leaves, target_account_id)

    fastapi_url = os.environ.get("FASTAPI_ZKP_URL") + "/generate-proof"
    print(f"Cerem ZK Proof de la {fastapi_url}...")

    payload = {
        "oldRoot": str(old_root), "tokenId": "0", "amount": str(gift_amount), "fee": "0",
        "senderBalance": str(pool_state["balance"]), "receiverBalance": "0",
        "senderNonce": str(pool_state["nonce"]), "receiverNonce": "0",
        "senderSalt": str(pool_state["salt"]), "receiverSalt": "0",
        "senderPathElements": [str(x) for x in s_proof],
        "senderPathIndices": [str(x) for x in s_indices],
        "receiverPathElements": [str(x) for x in r_proof],
        "receiverPathIndices": [str(x) for x in r_indices]
    }

    res = requests.post(fastapi_url, json=payload).json()
    if res.get("status") != "success":
        print("Eroare la generarea ZK Proof:", res)
        sys.exit(1)

    proof = res["proof"]
    pub_signals = res["publicSignals"]

    new_pool_json = json.dumps({"token_id": 0, "balance": str(new_pool_balance), "salt": pool_state["salt"], "nonce": new_pool_nonce}).encode('utf-8')
    enc_pool = ecies.encrypt(pool_public_key.replace('0x', ''), new_pool_json).hex()

    new_recv_json = json.dumps({"token_id": 0, "balance": str(gift_amount), "salt": "0", "nonce": 1}).encode('utf-8')
    enc_recv = ecies.encrypt(target_public_key.replace('0x', ''), new_recv_json).hex()

    tx_hash = submit_to_blockchain(proof, pub_signals, enc_pool, enc_recv, old_root)
    print(f"✅ Succes! Tx Hash: {tx_hash}")

    db.accounts.update_one({"account_id": 0}, {"$set": {"commitment": str(pub_signals[S_COMM_IDX]), "encrypted_state": enc_pool}})
    db.accounts.update_one({"account_id": target_account_id}, {"$set": {"commitment": str(pub_signals[R_COMM_IDX]), "encrypted_state": enc_recv}})
    db.merkle_tree.update_one({}, {"$set": {"root": str(pub_signals[NEW_ROOT_IDX])}})

    print(f"Baza de date actualizata. Contul #{target_account_id} are acum 500$!")

if __name__ == "__main__":
    if len(sys.argv) != 3:
        print("Utilizare: python admin_gift.py <account_id> <public_key>")
        sys.exit(1)

    acc_id = int(sys.argv[1])
    pub_key = sys.argv[2]
    give_gift(acc_id, pub_key)
