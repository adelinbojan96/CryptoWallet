from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import subprocess
import json
import uuid
import os
import traceback

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class TradeData(BaseModel):
    oldRoot: str
    tokenId: str
    amount: str
    fee: str
    senderBalance: str
    receiverBalance: str
    senderNonce: str
    receiverNonce: str
    senderSalt: str
    receiverSalt: str
    senderPathElements: list[str]
    senderPathIndices: list[str]
    receiverPathElements: list[str]
    receiverPathIndices: list[str]

@app.post("/generate-proof")
async def generate_proof(data: TradeData):
    req_id = uuid.uuid4().hex[:8]

    input_file = f"input_{req_id}.json"
    wtns_file = f"witness_{req_id}.wtns"
    proof_file = f"proof_{req_id}.json"
    pub_file = f"public_{req_id}.json"

    print(f"\n[FASTAPI DEBUG] Începem ZKP pentru: {req_id}", flush=True)

    try:
        with open(input_file, "w") as f:
            f.write(data.model_dump_json() if hasattr(data, 'model_dump_json') else data.json())

        for required_file in ["generate_witness.js", "trade.wasm", "trade_final.zkey"]:
            if not os.path.exists(required_file):
                err = f"Missing file: {required_file}"
                print(f"\n[ZKP ERROR] {err}\n", flush=True)
                return {"status": "error", "step": "File Check", "details": err}

        # 1. Generare Witness
        try:
            subprocess.run(
                ["node", "generate_witness.js", "trade.wasm", input_file, wtns_file],
                check=True, capture_output=True, text=True
            )
        except subprocess.CalledProcessError as cpe:
            err = cpe.stderr if cpe.stderr else cpe.stdout
            print(f"\n[ZKP ERROR] Witness Failed:\n{err}\n", flush=True)
            return {"status": "error", "step": "Witness Generation", "details": err}

        # 2. Generare Proof (SnarkJS)
        try:
            subprocess.run(
                ["snarkjs", "groth16", "prove", "trade_final.zkey", wtns_file, proof_file, pub_file],
                check=True, capture_output=True, text=True
            )
        except subprocess.CalledProcessError as cpe:
            err = cpe.stderr if cpe.stderr else cpe.stdout
            print(f"\n[ZKP ERROR] SnarkJS Prove Failed:\n{err}\n", flush=True)
            return {"status": "error", "step": "SnarkJS Prove", "details": err}

        # Citim datele cu succes
        with open(proof_file, "r") as f:
            proof = json.load(f)
        with open(pub_file, "r") as f:
            pub_signals = json.load(f)

        return {
            "status": "success",
            "proof": proof,
            "publicSignals": pub_signals,
            "new_s_comm": pub_signals[3],
            "new_r_comm": pub_signals[4]
        }

    except Exception as e:
        err_trace = traceback.format_exc()
        print(f"\n[FASTAPI PYTHON ERROR]:\n{err_trace}\n", flush=True)
        return {"status": "error", "step": "Python Runtime", "details": str(e), "trace": err_trace}
    finally:
        for temp_file in [input_file, wtns_file, proof_file, pub_file]:
            if os.path.exists(temp_file):
                try:
                    os.remove(temp_file)
                except:
                    pass
