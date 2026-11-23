from fastapi import FastAPI, Header, HTTPException, Request
from pydantic import BaseModel, Field
from collections import deque
import atexit, ecies, hmac, json, os, re, subprocess, tempfile, threading, time, uuid, requests

from hash_client import HashDaemon, HashDaemonError, MerkleTree, uint

# ---- startup checks (fail fast) -------------------------------------------------

_HEX32 = re.compile(r"(0x)?[0-9a-fA-F]{64}")

_enclave_key = (os.environ.get("ENCLAVE_PRIVATE_KEY") or "").strip()
if not _HEX32.fullmatch(_enclave_key):
    raise RuntimeError("ENCLAVE_PRIVATE_KEY is missing or not 32 bytes of hex")
ENCLAVE_PRIVATE_KEY = _enclave_key[2:] if _enclave_key.startswith("0x") else _enclave_key
del _enclave_key

# Caller authentication: a token of its own, NOT INTERNAL_SERVICE_SECRET (the gateway holds
# that one). Only services that must request proofs get it (today: commands).
ENCLAVE_CALLER_TOKEN = (os.environ.get("ENCLAVE_CALLER_TOKEN") or "").strip()
if len(ENCLAVE_CALLER_TOKEN) < 32:
    raise RuntimeError("ENCLAVE_CALLER_TOKEN is missing or shorter than 32 characters")

# Witness, input and proof files live only in RAM (tmpfs), never on disk.
SCRATCH_DIR = "/dev/shm"
if not os.path.isdir(SCRATCH_DIR):
    raise RuntimeError(f"{SCRATCH_DIR} (tmpfs) is required for witness files")

# A proof on the ~53k-constraint circuit is memory-heavy: cap concurrent provers and make a
# flood fail fast instead of queueing.
MAX_CONCURRENT_PROOFS = int(os.environ.get("MAX_CONCURRENT_PROOFS", "1"))
PROOF_QUEUE_WAIT_S = 3
PROOF_RATE_PER_MIN = int(os.environ.get("PROOF_RATE_PER_MIN", "10"))
_prover_slots = threading.BoundedSemaphore(MAX_CONCURRENT_PROOFS)
_rate_lock = threading.Lock()
_recent = {}  # caller ip -> deque of request timestamps

# No CORS middleware and no published port (compose uses `expose:`): the enclave is called
# server-to-server only, from inside the compose network.
app = FastAPI()

# One daemon client per process; started lazily on first use (see hash_client.py).
hashd = HashDaemon()
atexit.register(hashd.close)

TREE_SLOTS = 256
TWO_128 = 1 << 128
MAX_PAYLOAD_HEX = 8192  # a v2 witness is ~2 KB JSON, ~4.3K hex chars after ECIES

# Private inputs the enclave accepts from the decrypted payload (Circuit v2). Everything
# else in zk_input (oldRoot, Merkle paths) is computed here and can't be overridden.
WITNESS_FIELDS = [
    "tokenId", "amount", "fee",
    "senderBalance", "senderSalt", "senderNonce",
    "receiverBalance", "receiverSalt", "receiverNonce",
    "senderAx", "senderAy", "senderR8x", "senderR8y", "senderS",
    "receiverAx", "receiverAy", "receiverR8x", "receiverR8y", "receiverS",
    "receiverOldOwnerHash",
]
BOUNDED_128 = {"amount", "fee", "senderBalance", "senderSalt", "receiverBalance", "receiverSalt"}


class TradeData(BaseModel):
    encrypted_payload: str = Field(max_length=MAX_PAYLOAD_HEX, pattern=r"^[0-9a-fA-F]+$")
    s_idx: int = Field(ge=0, lt=TREE_SLOTS)
    r_idx: int = Field(ge=0, lt=TREE_SLOTS)


class BadRequest(Exception):
    """Client-side problem with the payload or witness -> HTTP 400."""


def caller_allowed(token):
    return token is not None and hmac.compare_digest(token.encode(), ENCLAVE_CALLER_TOKEN.encode())


def rate_limited(caller):
    now = time.monotonic()
    with _rate_lock:
        q = _recent.setdefault(caller, deque())
        while q and now - q[0] > 60:
            q.popleft()
        if len(q) >= PROOF_RATE_PER_MIN:
            return True
        q.append(now)
        return False


def parse_witness(raw):
    """Validated, whitelisted witness fields as ints. Raises BadRequest with a clear reason."""
    if not isinstance(raw, dict):
        raise BadRequest("payload must be a JSON object")
    missing = [k for k in WITNESS_FIELDS if k not in raw]
    if missing:
        raise BadRequest(f"payload is missing v2 fields: {', '.join(missing)}")
    w = {}
    for k in WITNESS_FIELDS:
        try:
            w[k] = uint(raw[k], k)
        except HashDaemonError as e:
            raise BadRequest(str(e))
        if k in BOUNDED_128 and w[k] >= TWO_128:
            raise BadRequest(f"{k} out of range")
    if w["amount"] + w["fee"] > w["senderBalance"]:
        raise BadRequest("amount + fee exceeds sender balance")
    return w


def decrypt_payload(hex_payload):
    try:
        decrypted = ecies.decrypt(ENCLAVE_PRIVATE_KEY, bytes.fromhex(hex_payload))
        return json.loads(decrypted.decode("utf-8"))
    except Exception:
        raise BadRequest("payload could not be decrypted or parsed")


def fetch_leaves():
    zk_url = os.environ.get("ZK_SERVICE_URL", "http://smart-contract-services:8001/api")
    resp = requests.get(f"{zk_url}/merkle-leaves/",
                        headers={"X-Internal-Token": os.environ.get("INTERNAL_SERVICE_SECRET", "")},
                        timeout=15)
    resp.raise_for_status()
    leaves = resp.json()["leaves"]
    if len(leaves) != TREE_SLOTS:
        raise RuntimeError(f"expected {TREE_SLOTS} leaves, got {len(leaves)}")
    return leaves


def build_zk_input(w, s_idx, r_idx):
    # one tree per request: built once, then updated along the sender's path
    tree = MerkleTree(hashd, fetch_leaves())
    old_root = tree.root
    s_path, s_bits = tree.proof(s_idx)

    sender_owner = hashd.poseidon(w["senderAx"], w["senderAy"])
    new_s_bal = w["senderBalance"] - w["amount"] - w["fee"]
    new_s_comm = hashd.commit(w["tokenId"], new_s_bal, w["senderSalt"], w["senderNonce"] + 1, sender_owner)
    tree.update(s_idx, new_s_comm)
    r_path, r_bits = tree.proof(r_idx)

    zk_input = {k: str(v) for k, v in w.items()}
    zk_input.update({
        "oldRoot": str(old_root),
        "senderPathElements": s_path, "senderPathIndices": s_bits,
        "receiverPathElements": r_path, "receiverPathIndices": r_bits,
    })
    return zk_input


def run_prover(zk_input, req_id):
    with tempfile.TemporaryDirectory(dir=SCRATCH_DIR, prefix=f"zkp_{req_id}_") as tmp:
        inp, wtns = os.path.join(tmp, "input.json"), os.path.join(tmp, "w.wtns")
        pf, pub = os.path.join(tmp, "proof.json"), os.path.join(tmp, "public.json")
        with open(inp, "w") as f:
            json.dump(zk_input, f)
        try:
            subprocess.run(["node", "generate_witness.js", "trade.wasm", inp, wtns],
                           check=True, capture_output=True, timeout=120)
        except subprocess.CalledProcessError as e:
            # witness generation fails when a circuit constraint (signature, ownership,
            # range) is not satisfied: that's the caller's input, not a server fault
            err = (e.stderr or b"").decode(errors="replace").strip().splitlines()
            # innermost template first, the failing Trade line last
            chain = [l.strip() for l in err if "Error in template" in l]
            raise BadRequest("proof rejected: " + (" <- ".join(chain) or "constraint not satisfied"))
        subprocess.run(["snarkjs", "groth16", "prove", "trade_final.zkey", wtns, pf, pub],
                       check=True, capture_output=True, timeout=300)
        with open(pf) as f:
            proof = json.load(f)
        with open(pub) as f:
            public = json.load(f)
    return proof, public


# Plain `def`: FastAPI runs it in its threadpool, so the blocking daemon pipe and the
# snarkjs subprocesses never stall the event loop.
#   200 {"status": "success", "proof", "publicSignals"}
#   400 bad payload / proof rejected by the circuit     401 missing or wrong X-Enclave-Token
#   429 caller over PROOF_RATE_PER_MIN                   503 all prover slots busy
#   500 unexpected server error
@app.post("/generate-proof")
def generate_proof(data: TradeData, request: Request,
                   x_enclave_token: str | None = Header(default=None)):
    if not caller_allowed(x_enclave_token):
        raise HTTPException(status_code=401, detail="unauthorized")
    caller = request.client.host if request.client else "unknown"
    if rate_limited(caller):
        raise HTTPException(status_code=429, detail="rate limit exceeded",
                            headers={"Retry-After": "60"})
    if data.s_idx == data.r_idx:
        raise HTTPException(status_code=400, detail="sender and receiver slot must differ")

    if not _prover_slots.acquire(timeout=PROOF_QUEUE_WAIT_S):
        raise HTTPException(status_code=503, detail="prover busy, try again shortly",
                            headers={"Retry-After": "5"})
    req_id = uuid.uuid4().hex[:8]
    print(f"\n[FASTAPI] Start ZKP: {req_id}", flush=True)
    try:
        w = parse_witness(decrypt_payload(data.encrypted_payload))
        zk_input = build_zk_input(w, data.s_idx, data.r_idx)
        proof, public = run_prover(zk_input, req_id)
        return {"status": "success", "proof": proof, "publicSignals": public}
    except BadRequest as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        print(f"[FASTAPI] {req_id} failed: {type(e).__name__}: {e}", flush=True)
        raise HTTPException(status_code=500, detail="proof generation failed")
    finally:
        _prover_slots.release()
        print(f"[FASTAPI] Done: {req_id}", flush=True)
