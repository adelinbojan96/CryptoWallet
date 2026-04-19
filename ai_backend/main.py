from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
import os
import redis
import json
import pandas as pd
import pandas_ta as ta
import xgboost as xgb
import numpy as np
import requests
from dotenv import load_dotenv

load_dotenv()
app = FastAPI()

short_model = xgb.XGBClassifier()
mid_model = xgb.XGBClassifier()
long_model = xgb.XGBClassifier()

try:
    short_model.load_model("vola_short_term_model.json")
    mid_model.load_model("vola_mid_term_model.json")
    long_model.load_model("vola_long_term_model.json")
except Exception as e:
    print(f"CRITICAL: Modelele JSON lipsesc sau sunt corupte: {e}")

models = {
    "Short": short_model,
    "Mid Term": mid_model,
    "Long Term": long_model
}

r = redis.Redis(
    host=os.getenv("REDIS_HOST", "redis"),
    port=6379,
    decode_responses=True
)

class ChatRequest(BaseModel):
    message: str
    horizon: str  # "Short", "Mid Term", "Long Term"
    risk: str     # "Conservative", "Balanced", "Aggressive"
    asset: str    # "BTC", "ETH", etc.

def get_market_features(market_json):
    try:
        data = json.loads(market_json)
        spark = data.get("sparkline_in_7d", {})

        if not spark.get("close") or len(spark["close"]) < 30:
            return None

        df = pd.DataFrame({
            "close": spark["close"],
            "high": spark["high"],
            "low": spark["low"],
            "volume": spark["volume"]
        })

        df['returns'] = np.log(df['close'] / df['close'].shift(1))
        df['RSI'] = ta.rsi(df['close'], length=14)
        df['EMA_20'] = ta.ema(df['close'], length=20)
        df['dist_ema_20'] = (df['close'] - df['EMA_20']) / df['EMA_20']

        macd = ta.macd(df['close'])
        df['MACD'] = macd['MACD_12_26_9']
        df['MACD_Hist'] = macd['MACDh_12_26_9']

        df['ATR'] = ta.atr(df['high'], df['low'], df['close'], length=14)
        df['Volume_Ratio'] = df['volume'] / df['volume'].rolling(20).mean()

        cols = ['returns', 'RSI', 'dist_ema_20', 'ATR', 'MACD', 'MACD_Hist', 'Volume_Ratio']
        return df.tail(1)[cols].values
    except Exception as e:
        print(f"Error feature engineering: {e}")
        return None

@app.post("/chat")
async def chat_with_vola(req: ChatRequest):
    try:
        market_raw = r.get(f"price:{req.asset.lower()}")
        if not market_raw:
            return {"role": "assistant", "content": f"I don't have enough live data for {req.asset} right now. Please try again in a few minutes."}

        current_features = get_market_features(market_raw)

        if current_features is None:
            ml_signal = "DATA INCOMPLETE (Waiting for more market history)"
        else:
            active_model = models.get(req.horizon, short_model)
            ai_confidence = active_model.predict_proba(current_features)[0][1]

            threshold = 0.85 # conservative
            if req.risk == "Aggressive":
                threshold = 0.20
            elif req.risk == "Balanced":
                threshold = 0.55

            status = "BULLISH" if ai_confidence > threshold else "NEUTRAL/BEARISH"
            ml_signal = f"{status} (AI Confidence Score: {ai_confidence*100:.1f}%)"

        system_prompt = f"""
        ROLE: You are VOLA (Vault Optimized Logic Assistant), a elite quantitative crypto analyst. Your specialty is bridging the gap between Machine Learning signals and non-custodial trading strategies.

        CONTEXT:
        - Target Asset: {req.asset}
        - Strategy Horizon: {req.horizon}
        - Risk Profile: {req.risk}
        - Internal ML Intelligence: {ml_signal}
        - Raw Technical Data: {market_raw[:600]}

        CORE OPERATING DIRECTIVES:
        1. PRIMARY TRUTH: Your entire analysis MUST be anchored in the "INTERNAL ML SIGNAL". If the signal is BULLISH, find the technical justification for it. If NEUTRAL/BEARISH, explain the caution.
        2. TECHNICAL REASONING: Analyze the "Raw Technical Data" provided. Specifically look for RSI levels, EMA distances, and volatility (ATR).
        3. ALIGNMENT: Tailor the tone to the "{req.risk}" risk profile.
        - Conservative: Focus on capital preservation and strong confirmations.
        - Aggressive: Focus on momentum and high-conviction entries.
        4. ABSOLUTE FORBIDDEN ACTIONS: Never ask for private keys, seed phrases, or provide "financial advice". You provide "mathematical insights".

        OUTPUT STRUCTURE (Keep it concise and clear):
        ### VOLA SIGNAL ANALYSIS
        [One sentence summarizing the ML Signal for the {req.asset}]

        ### TECHNICAL CONTEXT
        - **Market Sentiment:** [Briefly explain RSI/EMA from the data]
        - **Volatility Status:** [Mention if the market is choppy or stable based on ATR]

        ### STRATEGIC INSIGHT ({req.horizon})
        [One clear, professional recommendation based on the {req.risk} risk profile.]
        """
        ollama_host = os.getenv("OLLAMA_HOST", "localhost")
        ollama_url = f"http://{ollama_host}:11434/api/generate"

        payload = {
            "model": "llama3.2:1b",
            "prompt": f"System: {system_prompt}\n\nUser: {req.message}",
            "stream": False
        }

        try:
            response = requests.post(ollama_url, json=payload, timeout=120)
            response.raise_for_status()
            ai_text = response.json().get('response', '')
        except requests.exceptions.RequestException as e:
            print(f"Ollama Connection Error: {e}")
            ai_text = f"My AI text generation core is currently offline, but the math model says: {ml_signal}. Make sure Ollama is running!"

        return {
            "id": "local-ollama-resp",
            "role": "assistant",
            "content": ai_text,
            "signal": ml_signal
        }

    except Exception as e:
        print(f"General Error: {e}")
        raise HTTPException(status_code=500, detail="Internal server error in VOLA's brain.")
