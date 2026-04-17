from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
import os
import redis
import json
from groq import Groq
from dotenv import load_dotenv

load_dotenv()
app = FastAPI()

client = Groq(api_key=os.environ.get("GROQ_API_KEY"))
r = redis.Redis(host=os.getenv("REDIS_HOST", "localhost"), port=6379, decode_responses=True)

class ChatRequest(BaseModel):
    message: str
    horizon: str  # Short, Mid Term, Long Term
    risk: str     # Conservative, Balanced, Aggressive
    asset: str    # BTC, ETH, etc.

@app.post("/chat")
async def chat_with_vola(req: ChatRequest):
    try:
        market_json = r.get(f"price:{req.asset.lower()}") or "{}"
        
        system_prompt = f"""
        You are VOLA, a non-custodial crypto analyst.
        User Preference: {req.horizon} horizon with {req.risk} risk.
        Target Asset: {req.asset}.
        Current Market Snapshot: {market_json}.
        Provide a concise analysis. Never ask for private keys. 
        Acknowledge you are a 'blind advisor' providing insights based on public data.
        """

        completion = client.chat.completions.create(
            model="llama-3.3-70b-versatile",
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": req.message}
            ],
            temperature=0.7,
            max_tokens=512
        )

        return {
            "id": completion.id,
            "role": "assistant",
            "content": completion.choices[0].message.content
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
