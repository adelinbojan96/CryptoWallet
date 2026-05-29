from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import threading
import ecies, subprocess, json, uuid, os, traceback, requests, atexit, time

app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

# hash daemon
hash_proc = subprocess.Popen(["node", "hash_daemon.js"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
atexit.register(lambda: hash_proc.terminate())
_hash_lock = threading.Lock()


def safe_hash_command(command):
    global hash_proc
    with _hash_lock:
        hash_proc.stdin.write(command + "\n")
        hash_proc.stdin.flush()
        return hash_proc.stdout.readline().strip()

def get_merkle_proof(leaves, index):
    proof, indices = [], []
    idx = index
    current_level = leaves.copy()
    for _ in range(8):
        indices.append(idx % 2)
        proof.append(current_level[idx + 1] if idx % 2 == 0 else current_level[idx - 1])
        next_level = []
        for i in range(0, len(current_level), 2):
            res = safe_hash_command(f"hash {current_level[i]} {current_level[i+1]}")
            next_level.append(res)
        current_level = next_level
        idx //= 2
    return proof, indices


def build_tree_and_root(leaves):
    current_level = leaves.copy()
    for _ in range(8):
        next_level = []
        for i in range(0, len(current_level), 2):
            res = safe_hash_command(f"hash {current_level[i]} {current_level[i+1]}")
            next_level.append(res)
        current_level = next_level
    return current_level[0]

class TradeData(BaseModel):
    encrypted_payload: str
    s_idx: int
    r_idx: int

@app.post("/generate-proof")
async def generate_proof(data: TradeData):
    req_id = uuid.uuid4().hex[:8]
    print(f"\n[FASTAPI] Start ZKP: {req_id}", flush=True)

    temp_files = [
        f"input_{req_id}.json",
        f"w_{req_id}.wtns",
        f"p_{req_id}.json",
        f"pub_{req_id}.json"
    ]

    try:
        # secrets decryption
        priv_key = os.environ.get("ENCLAVE_PRIVATE_KEY").replace('0x', '')
        decrypted = ecies.decrypt(priv_key, bytes.fromhex(data.encrypted_payload))
        secrets = json.loads(decrypted.decode('utf-8'))

        # public leaves gathering from gateway
        ZK_URL = os.environ.get("ZK_SERVICE_URL", "http://smart-contract-services:8001/api")
        internal_secret = os.environ.get("INTERNAL_SERVICE_SECRET", "")
        leaves = requests.get(
            f"{ZK_URL}/merkle-leaves/",
            headers={"X-Internal-Token": internal_secret}
        ).json()["leaves"]

        # calculate proof
        s_proof, s_indices = get_merkle_proof(leaves, data.s_idx)

        # new commitment
        new_s_bal = int(secrets["senderBalance"]) - int(secrets["amount"])
        new_s_comm = safe_hash_command(f"commit {secrets['tokenId']} {new_s_bal} {secrets['senderSalt']} {int(secrets['senderNonce'])+1}")

        mid_leaves = leaves.copy()
        mid_leaves[data.s_idx] = new_s_comm
        r_proof, r_indices = get_merkle_proof(mid_leaves, data.r_idx)

        old_root = build_tree_and_root(leaves)

        # JSON for Circom
        zk_input = {
            "oldRoot": str(old_root), "tokenId": str(secrets["tokenId"]),
            "senderPathElements": s_proof, "senderPathIndices": [str(x) for x in s_indices],
            "receiverPathElements": r_proof, "receiverPathIndices": [str(x) for x in r_indices],
            **secrets
        }

        with open(f"input_{req_id}.json", "w") as f: json.dump(zk_input, f)

        # snarkjs proof generation
        subprocess.run(["node", "generate_witness.js", "trade.wasm", f"input_{req_id}.json", f"w_{req_id}.wtns"], check=True)
        subprocess.run(["snarkjs", "groth16", "prove", "trade_final.zkey", f"w_{req_id}.wtns", f"p_{req_id}.json", f"pub_{req_id}.json"], check=True)

        with open(f"p_{req_id}.json") as f: p = json.load(f)
        with open(f"pub_{req_id}.json") as f: pub = json.load(f)

        return {"status": "success", "proof": p, "publicSignals": pub}

    except Exception as e:
        return {"status": "error", "details": str(e)}

    finally:
        print(f"[FASTAPI] Cleaning up temporary files for: {req_id}", flush=True)
        for file_path in temp_files:
            try:
                if os.path.exists(file_path):
                    os.remove(file_path)
            except Exception as cleanup_error:
                print(f"[CLEANUP ERROR] Failed to delete {file_path}: {cleanup_error}", flush=True)
