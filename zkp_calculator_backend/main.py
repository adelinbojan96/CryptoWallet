from fastapi import FastAPI, HTTPException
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

    try:
        input_json_str = data.model_dump_json(indent=2) if hasattr(data, 'model_dump_json') else data.json(indent=2)

        print("\n====== DEBUG INPUT JSON ======", flush=True)
        print(input_json_str, flush=True)
        print("==============================\n", flush=True)

        with open(input_file, "w") as f:
            f.write(data.model_dump_json() if hasattr(data, 'model_dump_json') else data.json())

        for required_file in ["generate_witness.js", "trade.wasm", "trade_final.zkey"]:
            if not os.path.exists(required_file):
                raise FileNotFoundError(f"LIPSESTE FISIERUL: {required_file} din container!")

        try:
            subprocess.run(
                ["node", "generate_witness.js", "trade.wasm", input_file, wtns_file],
                check=True, capture_output=True, text=True
            )
        except subprocess.CalledProcessError as e:
            raise Exception(f"Eroare la generate_witness.js:\n{e.stderr}\n{e.stdout}")

        try:
            subprocess.run(
                ["snarkjs", "groth16", "prove", "trade_final.zkey", wtns_file, proof_file, pub_file],
                check=True, capture_output=True, text=True
            )
        except subprocess.CalledProcessError as e:
            raise Exception(f"Eroare la snarkjs prove:\n{e.stderr}\n{e.stdout}")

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
        print("====== EROARE ZKP CALCULATOR ======", flush=True)
        print(traceback.format_exc(), flush=True)
        print("===================================", flush=True)
        raise HTTPException(status_code=500, detail=str(e))

    finally:
        for file_path in [input_file, wtns_file, proof_file, pub_file]:
            if os.path.exists(file_path):
                os.remove(file_path)
