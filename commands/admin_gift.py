# admin_gift.py - FULL, SIMPLIFIED & FAMILY FRIENDLY

import os, json, subprocess, requests, ecies, traceback, hashlib
from typing import Optional
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from dotenv import load_dotenv
from web3 import Web3
from coincurve import PrivateKey as CCPrivateKey
import psycopg2
from cryptography.fernet import Fernet

load_dotenv(override=True)

# SYNCHRONIZED INDICES
NEW_ROOT_IDX = 0
S_COMM_IDX = 3
R_COMM_IDX = 4
NULLIFIER_IDX = 5
TOKEN_ID_IDX = 6
OLD_ROOT_IDX = 7

app = FastAPI()
# MongoDB removed: account states (incl. salts) are read from the chain
# (lastEncryptedState / getAccountBackup), seeded at reset via seedEncryptedStates.
w3 = Web3(Web3.HTTPProvider(os.environ.get("WEB3_PROVIDER")))
private_key = os.environ.get("PRIVATE_KEY")
my_address = os.environ.get("MY_ADDRESS")
contract_address = os.environ.get("EXCHANGE_ADDRESS")

priv_key_hex = private_key.replace('0x', '')
pool_public_key = "0x" + CCPrivateKey(bytes.fromhex(priv_key_hex)).public_key.format(False).hex()

with open("ZkPrivacyExchange_abi.json", "r") as f:
    exchange_abi = json.load(f)
exchange_contract = w3.eth.contract(address=contract_address, abi=exchange_abi)

def get_account_state_hex(acc_id):
    """Per-account encrypted state from the chain (bare hex). Replaces db.accounts."""
    b = exchange_contract.functions.getAccountBackup(int(acc_id)).call()
    if not b:
        return ""
    h = b.hex()
    return h[2:] if h.startswith("0x") else h

# Gateway uses Fernet(FERNET_KEY) to encrypt public_key/wallet_address and stores
# wallet_hash = sha256(wallet_address.lower()). We mirror that here so a gift can be
# addressed by wallet_address: hash -> look up the row -> decrypt the stored public key.
SUPABASE_DB_URL = os.environ.get("SUPABASE_DB_URL")
FERNET_KEY = os.environ.get("FERNET_KEY")
db_cipher = Fernet(FERNET_KEY.encode()) if FERNET_KEY else None

def resolve_public_key(wallet_address: str) -> str:
    if not (SUPABASE_DB_URL and db_cipher):
        raise HTTPException(status_code=500, detail="SUPABASE_DB_URL/FERNET_KEY not configured for wallet lookup")
    wallet_hash = hashlib.sha256(wallet_address.lower().encode()).hexdigest()
    conn = psycopg2.connect(SUPABASE_DB_URL)
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT public_key FROM gateway_userprofile WHERE wallet_hash = %s", (wallet_hash,))
            row = cur.fetchone()
    finally:
        conn.close()
    if not row or not row[0]:
        raise HTTPException(status_code=404, detail="No registered wallet found for that address")
    pub = db_cipher.decrypt(row[0].encode()).decode()
    if not pub:
        raise HTTPException(status_code=500, detail="Stored public key could not be decrypted")
    return pub

hash_proc = None

def get_hash_proc():
    global hash_proc
    if hash_proc is None or hash_proc.poll() is not None:
        hash_proc = subprocess.Popen(["node", "hash_daemon.js"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    return hash_proc

def safe_hash_command(command):
    proc = get_hash_proc()
    try:
        proc.stdin.write(command + "\n")
        proc.stdin.flush()
        return proc.stdout.readline().strip()
    except:
        return "ERROR"

def get_commitment(token_id, balance, salt, nonce):
    return safe_hash_command(f"commit {token_id} {balance} {salt} {nonce}")

def hash_nodes(left, right):
    return safe_hash_command(f"hash {left} {right}")

def get_merkle_proof(leaves, index):
    proof, indices = [], []
    idx = index
    current_level = leaves.copy()
    for _ in range(8):
        indices.append(idx % 2)
        proof.append(current_level[idx + 1] if idx % 2 == 0 else current_level[idx - 1])
        next_level = []
        for i in range(0, len(current_level), 2):
            next_level.append(hash_nodes(current_level[i], current_level[i+1]))
        current_level = next_level
        idx //= 2
    return proof, indices

def submit_to_blockchain(proof, pub_signals, enc_sender, enc_receiver):
    tx = exchange_contract.functions.executePrivateTrade(
        [int(proof["pi_a"][0]), int(proof["pi_a"][1])],
        [[int(proof["pi_b"][0][1]), int(proof["pi_b"][0][0])], [int(proof["pi_b"][1][1]), int(proof["pi_b"][1][0])]],
        [int(proof["pi_c"][0]), int(proof["pi_c"][1])],
        [int(x) for x in pub_signals],
        bytes.fromhex(enc_sender.replace('0x', '')),
        bytes.fromhex(enc_receiver.replace('0x', ''))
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
    if receipt['status'] == 0: raise Exception("BLOCKCHAIN REVERT!")
    return tx_hash.hex()

class GiftRequest(BaseModel):
    account_id: int
    # Provide either wallet_address (resolved to the recipient's public key via the
    # gateway DB) or the raw secp256k1 public_key directly. wallet_address wins.
    wallet_address: Optional[str] = None
    public_key: Optional[str] = None

@app.post("/api/give-gift")
def give_gift_api(req: GiftRequest):
    try:
        # 0. Resolve the recipient's public key (needed to encrypt their new state).
        receiver_public_key = resolve_public_key(req.wallet_address) if req.wallet_address else req.public_key
        if not receiver_public_key:
            raise HTTPException(status_code=400, detail="Provide either wallet_address or public_key")

        # 1. ROOT FROM CHAIN (source of truth)
        old_root = str(exchange_contract.functions.stateRoot().call())

        # 2. Pool & Target setup, read from the chain (getAccountBackup). Pool/target
        #    states are pool-encrypted (seeded at reset), so only the operator key can
        #    decrypt them — they are operator data, not tree data.
        pool_enc = get_account_state_hex(0)
        if not pool_enc:
            raise HTTPException(status_code=404, detail="Pool account (slot 0) not seeded on-chain!")
        pool_state = json.loads(ecies.decrypt(priv_key_hex, bytes.fromhex(pool_enc)).decode('utf-8'))

        target_enc = get_account_state_hex(req.account_id)

        # 3. Virgin Salt vs Existing State
        r_old_bal, r_old_non = "0", "0"
        if target_enc:
            dec = json.loads(ecies.decrypt(priv_key_hex, bytes.fromhex(target_enc)).decode('utf-8'))
            r_old_bal, r_old_non, r_old_salt = dec["balance"], dec["nonce"], dec["salt"]
        else:
            # Modulo 32 pre-allocation logic means empty slots ALWAYS use "0" as salt safely
            r_old_salt = "0"

        # 4. Merkle Proof Setup — leaves read from the chain (source of truth).
        leaves = [str(c) for c in exchange_contract.functions.getAllCommitments().call()]

        s_proof, s_indices = get_merkle_proof(leaves, 0)
        gift_amount = 500 * (10**18)

        # 🚨 Middle Root (mid_leaves) calculated properly
        new_pool_balance = int(pool_state["balance"]) - gift_amount
        new_pool_nonce = int(pool_state["nonce"]) + 1
        new_pool_comm = get_commitment(0, str(new_pool_balance), pool_state["salt"], new_pool_nonce)

        mid_leaves = leaves.copy()
        mid_leaves[0] = new_pool_comm
        r_proof, r_indices = get_merkle_proof(mid_leaves, req.account_id)

        # 5. ZKP Request
        private_inputs = {
            "tokenId": "0",
            "amount": str(gift_amount),
            "fee": "0",
            "senderBalance": str(pool_state["balance"]),
            "receiverBalance": str(r_old_bal),
            "senderNonce": str(pool_state["nonce"]),
            "receiverNonce": str(r_old_non),
            "senderSalt": str(pool_state["salt"]),
            "receiverSalt": str(r_old_salt)
        }
        enclave_pub_key = os.environ.get("ENCLAVE_PUB_KEY", "0x04ebf9fdac02205fedb110549404c5d8b9f140c3d19b59c43c521f39fbc2a4b60aa9906df72038ea05181fd27f8481828d3f4b978c16444dc8f81e653242f2deb0")
        enclave_pub_hex = enclave_pub_key.replace('0x', '')

        encrypted_payload_bytes = ecies.encrypt(enclave_pub_hex, json.dumps(private_inputs).encode('utf-8'))
        encrypted_payload_hex = encrypted_payload_bytes.hex()
        # 5, payoadadadadada
        payload = {
            "encrypted_payload": encrypted_payload_hex,
            "s_idx": 0,
            "r_idx": req.account_id
        }
        res = requests.post(os.environ.get("FASTAPI_ZKP_URL") + "/generate-proof", json=payload).json()
        if res.get("status") != "success": raise Exception(f"ZKP Error: {res}")

        # 6. Encrypt & Blockchain
        enc_p = ecies.encrypt(pool_public_key.replace('0x',''), json.dumps({"token_id":0,"balance":str(new_pool_balance),"salt":pool_state["salt"],"nonce":new_pool_nonce}).encode()).hex()
        enc_r = ecies.encrypt(receiver_public_key.replace('0x',''), json.dumps({"token_id":0,"balance":str(int(r_old_bal)+gift_amount),"salt":r_old_salt,"nonce":int(r_old_non)+1}).encode()).hex()

        # executePrivateTrade writes the new commitments, root and encrypted states
        # for slots 0 and req.account_id on-chain — no off-chain mirror to update.
        tx_h = submit_to_blockchain(res["proof"], res["publicSignals"], enc_p, enc_r)

        return {"status": "success", "tx_hash": tx_h}
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=400, detail=str(e))
