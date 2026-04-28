from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import subprocess
import json
import uuid
import os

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

    print(f"\n[FASTAPI DEBUG] Date primite pentru proof {req_id}:")
    print(json.dumps(data.model_dump() if hasattr(data, 'model_dump') else data.dict(), indent=2))

    try:
        with open(input_file, "w") as f:
            f.write(data.model_dump_json() if hasattr(data, 'model_dump_json') else data.json())

        for required_file in ["generate_witness.js", "trade.wasm", "trade_final.zkey"]:
            if not os.path.exists(required_file):
                raise FileNotFoundError(f"Missing file: {required_file}")

        try:
            subprocess.run(
                ["node", "generate_witness.js", "trade.wasm", input_file, wtns_file],
                check=True, capture_output=True, text=True
            )
        except subprocess.CalledProcessError as cpe:
            error_msg = cpe.stderr if cpe.stderr else cpe.stdout
            raise HTTPException(status_code=500, detail=f"Circom Constraint Failed: {error_msg}")

        subprocess.run(
            ["snarkjs", "groth16", "prove", "trade_final.zkey", wtns_file, proof_file, pub_file],
            check=True, capture_output=True, text=True
        )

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

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        for temp_file in [input_file, wtns_file, proof_file, pub_file]:
            if os.path.exists(temp_file):
                try:
                    os.remove(temp_file)
                except:
                    pass
