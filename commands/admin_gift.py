import os, json, requests, ecies, traceback, hashlib
from typing import Optional
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from dotenv import load_dotenv
from web3 import Web3
from coincurve import PrivateKey as CCPrivateKey
import psycopg2
from cryptography.fernet import Fernet

from hash_client import HashDaemon, HashDaemonError, uint

load_dotenv(override=True)

NEW_ROOT_IDX = int(os.environ.get("NEW_ROOT_IDX", 0))
S_COMM_IDX = int(os.environ.get("S_COMM_IDX", 3))
R_COMM_IDX = int(os.environ.get("R_COMM_IDX", 4))
NULLIFIER_IDX = int(os.environ.get("NULLIFIER_IDX", 5))
TOKEN_ID_IDX = int(os.environ.get("TOKEN_ID_IDX", 6))
OLD_ROOT_IDX = int(os.environ.get("OLD_ROOT_IDX", 7))

GIFT_TOKEN_ID = 0          # USD
GIFT_POOL_SLOT = 0         # USD liquidity pool
GIFT_AMOUNT = 500 * (10**18)


def _required(name):
    value = (os.environ.get(name) or "").strip()
    if not value:
        raise RuntimeError(f"{name} is not configured")
    return value


# fail fast at startup
ENCLAVE_PUB_KEY = _required("ENCLAVE_PUB_KEY").replace("0x", "")
ENCLAVE_CALLER_TOKEN = _required("ENCLAVE_CALLER_TOKEN")
POOL_SIGNER_TOKEN = _required("POOL_SIGNER_TOKEN")
INTERNAL_SERVICE_SECRET = _required("INTERNAL_SERVICE_SECRET")
FASTAPI_ZKP_URL = _required("FASTAPI_ZKP_URL").rstrip("/")
SMART_CONTRACT_URL = os.environ.get("SMART_CONTRACT_URL", "http://smart-contract-services:8001/api").rstrip("/")

app = FastAPI()

w3 = Web3(Web3.HTTPProvider(os.environ.get("WEB3_PROVIDER")))
private_key = os.environ.get("PRIVATE_KEY")
my_address = os.environ.get("MY_ADDRESS")
contract_address = os.environ.get("EXCHANGE_ADDRESS")

priv_key_hex = private_key.replace('0x', '')
pool_public_key = "0x" + CCPrivateKey(bytes.fromhex(priv_key_hex)).public_key.format(False).hex()

with open("ZkPrivacyExchange_abi.json", "r") as f:
    exchange_abi = json.load(f)
exchange_contract = w3.eth.contract(address=contract_address, abi=exchange_abi)

# One strict daemon client per process (blocking: used only from plain `def` endpoints).
hashd = HashDaemon()


def get_account_state_hex(acc_id):
    b = exchange_contract.functions.getAccountBackup(int(acc_id)).call()
    if not b:
        return ""
    h = b.hex()
    return h[2:] if h.startswith("0x") else h


def read_operator_state(acc_id):
    """Operator-encrypted slot state, or None if it is not readable by the operator."""
    enc = get_account_state_hex(acc_id)
    if not enc:
        return None
    try:
        return json.loads(ecies.decrypt(priv_key_hex, bytes.fromhex(enc)).decode('utf-8'))
    except Exception:
        return None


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


def request_pool_signature(pool_nonce, receiver_owner_hash):
    """Operator's sender signature for the pool leg (M_s), from smart-contract-services."""
    resp = requests.post(
        f"{SMART_CONTRACT_URL}/pool/sign/",
        json={"role": "sender", "slot": GIFT_POOL_SLOT, "tokenId": GIFT_TOKEN_ID,
              "nonce": str(pool_nonce), "counterparty": str(receiver_owner_hash),
              "amount": str(GIFT_AMOUNT), "fee": "0"},
        headers={"X-Internal-Token": INTERNAL_SERVICE_SECRET, "X-Pool-Signer-Token": POOL_SIGNER_TOKEN},
        timeout=30,
    )
    if resp.status_code != 200:
        raise HTTPException(status_code=502, detail=f"pool signer refused ({resp.status_code}): {_detail(resp, 'error')}")
    return resp.json()


def request_proof(encrypted_payload_hex, s_idx, r_idx):
    """Calls the enclave; maps its status codes to clear errors."""
    resp = requests.post(
        f"{FASTAPI_ZKP_URL}/generate-proof",
        json={"encrypted_payload": encrypted_payload_hex, "s_idx": s_idx, "r_idx": r_idx},
        headers={"X-Enclave-Token": ENCLAVE_CALLER_TOKEN},
        timeout=420,
    )
    if resp.status_code == 200:
        body = resp.json()
        if body.get("status") == "success":
            return body
        raise HTTPException(status_code=502, detail=f"enclave returned an unexpected body: {body}")
    detail = _detail(resp, "detail")
    if resp.status_code in (429, 503):
        raise HTTPException(status_code=503, detail=f"enclave busy ({resp.status_code}): {detail}",
                            headers={"Retry-After": resp.headers.get("Retry-After", "5")})
    if resp.status_code == 400:
        raise HTTPException(status_code=400, detail=f"proof rejected: {detail}")
    # 401 = misconfigured ENCLAVE_CALLER_TOKEN, 5xx = enclave fault: both are our problem
    raise HTTPException(status_code=502, detail=f"enclave error ({resp.status_code}): {detail}")


def _detail(resp, key):
    try:
        return resp.json().get(key, resp.text)
    except ValueError:
        return resp.text[:300]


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


class ReceiverSignature(BaseModel):
    R8x: str
    R8y: str
    S: str


class GiftRequest(BaseModel):
    account_id: int = Field(ge=32, lt=256)          # an unowned user slot for token 0
    wallet_address: Optional[str] = None
    public_key: Optional[str] = None                # receiver's ECIES key (encrypts the new state)
    # Circuit v2 receiver consent: the receiver's BabyJubJub key and its EdDSA signature over
    # M_r = Poseidon(tokenId=0, receiverNonce, senderId=0, amount=500e18)
    receiver_ax: str
    receiver_ay: str
    receiver_sig: ReceiverSignature


@app.post("/api/give-gift")
def give_gift_api(req: GiftRequest):
    try:
        receiver_public_key = resolve_public_key(req.wallet_address) if req.wallet_address else req.public_key
        if not receiver_public_key:
            raise HTTPException(status_code=400, detail="Provide either wallet_address or public_key")

        try:
            r_ax, r_ay = uint(req.receiver_ax, "receiver_ax"), uint(req.receiver_ay, "receiver_ay")
            r_sig = {k: uint(getattr(req.receiver_sig, k), k) for k in ("R8x", "R8y", "S")}
        except HashDaemonError as e:
            raise HTTPException(status_code=400, detail=str(e))

        pool_state = read_operator_state(GIFT_POOL_SLOT)
        if not pool_state:
            raise HTTPException(status_code=404, detail="Pool account (slot 0) not seeded on-chain!")

        # v2: a gift is the first claim of an unowned slot; an owned slot's witness belongs
        # to its owner and is not readable here.
        target = read_operator_state(req.account_id)
        if not target or int(target.get("token_id", -1)) != GIFT_TOKEN_ID:
            raise HTTPException(status_code=409, detail="target slot is not an operator-readable USD slot")
        if int(target.get("owner_hash", 0)) != 0 or int(target.get("balance", 0)) != 0:
            raise HTTPException(status_code=409, detail="target slot is already owned")

        receiver_owner_hash = hashd.poseidon(r_ax, r_ay)
        pool_sig = request_pool_signature(pool_state["nonce"], receiver_owner_hash)

        private_inputs = {
            "tokenId": str(GIFT_TOKEN_ID),
            "amount": str(GIFT_AMOUNT),
            "fee": "0",
            "senderBalance": str(pool_state["balance"]),
            "receiverBalance": str(target["balance"]),
            "senderNonce": str(pool_state["nonce"]),
            "receiverNonce": str(target["nonce"]),
            "senderSalt": str(pool_state["salt"]),
            "receiverSalt": str(target["salt"]),
            "senderAx": pool_sig["Ax"], "senderAy": pool_sig["Ay"],
            "senderR8x": pool_sig["R8x"], "senderR8y": pool_sig["R8y"], "senderS": pool_sig["S"],
            "receiverAx": str(r_ax), "receiverAy": str(r_ay),
            "receiverR8x": str(r_sig["R8x"]), "receiverR8y": str(r_sig["R8y"]), "receiverS": str(r_sig["S"]),
            "receiverOldOwnerHash": "0",
        }
        encrypted_payload_hex = ecies.encrypt(ENCLAVE_PUB_KEY, json.dumps(private_inputs).encode('utf-8')).hex()
        res = request_proof(encrypted_payload_hex, GIFT_POOL_SLOT, req.account_id)

        new_pool_balance = int(pool_state["balance"]) - GIFT_AMOUNT
        enc_p = ecies.encrypt(pool_public_key.replace('0x', ''), json.dumps({
            "token_id": GIFT_TOKEN_ID, "balance": str(new_pool_balance), "salt": pool_state["salt"],
            "nonce": int(pool_state["nonce"]) + 1, "owner_hash": pool_sig["owner_hash"]}).encode()).hex()
        enc_r = ecies.encrypt(receiver_public_key.replace('0x', ''), json.dumps({
            "token_id": GIFT_TOKEN_ID, "balance": str(int(target["balance"]) + GIFT_AMOUNT),
            "salt": target["salt"], "nonce": int(target["nonce"]) + 1,
            "owner_hash": receiver_owner_hash}).encode()).hex()

        tx_h = submit_to_blockchain(res["proof"], res["publicSignals"], enc_p, enc_r)

        return {"status": "success", "tx_hash": tx_h}
    except HTTPException:
        raise
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=400, detail=str(e))
