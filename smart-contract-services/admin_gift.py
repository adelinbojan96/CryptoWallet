import os
import json
import subprocess
import atexit
import requests
import ecies
import secrets
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from pymongo import MongoClient
from dotenv import load_dotenv
from web3 import Web3
from coincurve import PrivateKey as CCPrivateKey

# INDEXURI SINCRONIZATE CU REALITATEA TA DIN LOG-URI
NEW_ROOT_IDX = 0
S_COMM_IDX = 3
R_COMM_IDX = 4
NULLIFIER_IDX = 5
TOKEN_ID_IDX = 7   #
OLD_ROOT_IDX = 6   #

load_dotenv(override=True)

app = FastAPI()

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

def submit_to_blockchain(proof, pub_signals, enc_sender, enc_receiver):
    contract_root = exchange_contract.functions.stateRoot().call()
    proof_old_root = int(pub_signals[OLD_ROOT_IDX])

    if int(contract_root) != proof_old_root:
        raise Exception(f"Root mismatch înainte de trimitere! Contract: {contract_root}, Proof: {proof_old_root}")

    pA = [int(proof["pi_a"][0]), int(proof["pi_a"][1])]
    pB = [[int(proof["pi_b"][0][1]), int(proof["pi_b"][0][0])], [int(proof["pi_b"][1][1]), int(proof["pi_b"][1][0])]]
    pC = [int(proof["pi_c"][0]), int(proof["pi_c"][1])]
    pub_sigs = [int(x) for x in pub_signals]
    enc_s_bytes = bytes.fromhex(enc_sender.replace('0x', ''))
    enc_r_bytes = bytes.fromhex(enc_receiver.replace('0x', ''))

    # Folosim w3.eth.chain_id ca să nu mai avem eroarea cu 1337 vs 5777
    tx = exchange_contract.functions.executePrivateTrade(
        pA, pB, pC, pub_sigs, enc_s_bytes, enc_r_bytes
    ).build_transaction({
        "chainId": w3.eth.chain_id,
        "gasPrice": w3.eth.gas_price,
        "gas": 3000000,
        "from": my_address,
        "nonce": w3.eth.get_transaction_count(my_address)
    })

    signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
    tx_hash = w3.eth.send_raw_transaction(signed_tx.raw_transaction)

    receipt = w3.eth.wait_for_transaction_receipt(tx_hash)

    if receipt['status'] == 0:
        raise Exception("BLOCKCHAIN REVERT! Tranzacția a eșuat pe lanț.")

    return receipt.transactionHash.hex()

class GiftRequest(BaseModel):
    account_id: int
    public_key: str

@app.post("/api/give-gift")
def give_gift_api(req: GiftRequest):
    target_account_id = req.account_id
    target_public_key = req.public_key

    try:
        # 1. Luăm starea Pool-ului USD (ID 0)
        pool_acc = db.accounts.find_one({"account_id": 0})
        decrypted_pool = ecies.decrypt(priv_key_hex, bytes.fromhex(pool_acc["encrypted_state"])).decode('utf-8')
        pool_state = json.loads(decrypted_pool)

        # 2. Verificăm dacă destinatarul există deja
        target_acc = db.accounts.find_one({"account_id": target_account_id})

        # Valorile default pentru un slot „virgin”
        r_old_balance, r_old_nonce, r_old_salt = "0", "0", "0"
        r_new_salt = "0" # Păstrăm sarea 0 pentru simplitate la sloturi noi

        if target_acc and target_acc.get("encrypted_state") != "":
            try:
                dec_recv = ecies.decrypt(priv_key_hex, bytes.fromhex(target_acc["encrypted_state"])).decode('utf-8')
                recv_state = json.loads(dec_recv)
                r_old_balance, r_old_nonce, r_old_salt = str(recv_state["balance"]), str(recv_state["nonce"]), str(recv_state["salt"])
                r_new_salt = r_old_salt
            except:
                raise Exception(f"Slotul #{target_account_id} e ocupat (decriptare eșuată)!")

        # 3. Construim lista de 256 frunze (Sincronizat cu Reset System)
        zero_comm = get_commitment(0, "0", "0", 0)
        leaves = [zero_comm] * 256
        for acc in db.accounts.find({"account_id": {"$lt": 256}}):
            leaves[acc["account_id"]] = acc["commitment"]

        # 4. Generăm dovezile Merkle
        s_proof, s_indices = get_merkle_proof(leaves, 0)
        old_root = build_tree_and_root(leaves)
        gift_amount = 500 * (10**18)

        # 5. Calculăm noile stări
        new_pool_balance, new_pool_nonce = int(pool_state["balance"]) - gift_amount, int(pool_state["nonce"]) + 1
        new_pool_comm = get_commitment(0, str(new_pool_balance), pool_state["salt"], new_pool_nonce)

        mid_leaves = leaves.copy()
        mid_leaves[0] = new_pool_comm
        r_proof, r_indices = get_merkle_proof(mid_leaves, target_account_id)

        # 6. Cerem dovada ZK de la calculator
        fastapi_url = os.environ.get("FASTAPI_ZKP_URL") + "/generate-proof"
        payload = {
            "oldRoot": str(old_root), "tokenId": "0", "amount": str(gift_amount), "fee": "0",
            "senderBalance": str(pool_state["balance"]), "receiverBalance": r_old_balance,
            "senderNonce": str(pool_state["nonce"]), "receiverNonce": r_old_nonce,
            "senderSalt": str(pool_state["salt"]), "receiverSalt": r_old_salt,
            "senderPathElements": [str(x) for x in s_proof],
            "senderPathIndices": [str(x) for x in s_indices],
            "receiverPathElements": [str(x) for x in r_proof],
            "receiverPathIndices": [str(x) for x in r_indices]
        }

        res = requests.post(fastapi_url, json=payload).json()
        if res.get("status") != "success":
            raise Exception(f"ZKP Fail: {res}")

        # 7. Criptăm noile date pentru MongoDB
        new_pool_json = json.dumps({"token_id": 0, "balance": str(new_pool_balance), "salt": pool_state["salt"], "nonce": new_pool_nonce}).encode('utf-8')
        enc_pool = ecies.encrypt(pool_public_key.replace('0x', ''), new_pool_json).hex()

        new_recv_json = json.dumps({"token_id": 0, "balance": str(int(r_old_balance) + gift_amount), "salt": r_new_salt, "nonce": int(r_old_nonce) + 1}).encode('utf-8')
        enc_recv = ecies.encrypt(target_public_key.replace('0x', ''), new_recv_json).hex()

        # 8. Trimitere Blockchain
        tx_hash = submit_to_blockchain(res["proof"], res["publicSignals"], enc_pool, enc_recv)

        # 9. Actualizare MongoDB (doar dacă tranzacția a trecut)
        db.accounts.update_one({"account_id": 0}, {"$set": {"commitment": str(res["publicSignals"][S_COMM_IDX]), "encrypted_state": enc_pool}})
        db.accounts.update_one({"account_id": target_account_id}, {"$set": {"account_id": target_account_id, "commitment": str(res["publicSignals"][R_COMM_IDX]), "encrypted_state": enc_recv}}, upsert=True)
        db.merkle_tree.update_one({}, {"$set": {"root": str(res["publicSignals"][NEW_ROOT_IDX])}})

        return {"status": "success", "tx_hash": tx_hash, "message": f"Succes! Contul #{target_account_id} a primit 500 USD."}

    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))
