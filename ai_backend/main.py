import ccxt
import pandas as pd
import pandas_ta as ta
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
import os
import redis
import xgboost as xgb
import numpy as np
import json
import ollama
from dotenv import load_dotenv

load_dotenv()

app = FastAPI()

ollama_client = ollama.Client(host=os.getenv("OLLAMA_HOST", "http://host.docker.internal:11434"))
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3:latest")

r = redis.Redis(
    host=os.getenv("REDIS_HOST", "redis"),
    port=6379,
    decode_responses=True
)

def fetch_realtime_features(asset: str):
    exchange = ccxt.kucoin()
    symbol = f"{asset.upper()}/USDT"

    try:
        ohlcv = exchange.fetch_ohlcv(symbol, timeframe='1d', limit=50)
        df = pd.DataFrame(ohlcv, columns=['ts', 'open', 'high', 'low', 'close', 'volume'])
        df['returns'] = np.log(df['close'] / df['close'].shift(1))
        df['RSI'] = ta.rsi(df['close'], length=14)
        df['EMA_20'] = ta.ema(df['close'], length=20)
        df['dist_ema_20'] = (df['close'] - df['EMA_20']) / df['EMA_20']
        macd = ta.macd(df['close'])
        df['MACD'] = macd['MACD_12_26_9']
        df['MACD_Hist'] = macd['MACDh_12_26_9']
        df['ATR'] = ta.atr(df['high'], df['low'], df['close'], length=14)
        df['Volume_Ratio'] = df['volume'] / df['volume'].rolling(20).mean()
        df['RSI_Slope'] = df['RSI'] - df['RSI'].shift(3)
        df['Historical_Vol'] = df['returns'].rolling(14).std()
        df['EMA_9'] = ta.ema(df['close'], length=9)
        df['EMA_Cross'] = (df['EMA_9'] - df['EMA_20']) / df['EMA_20']
        live_data = df.iloc[-1]
        features = ['returns', 'RSI', 'dist_ema_20', 'ATR', 'MACD', 'MACD_Hist', 'Volume_Ratio', 'RSI_Slope', 'Historical_Vol', 'EMA_Cross']
        return np.array([live_data[features].values])
    except Exception as e:
        print(f"Eroare la extragerea datelor live pentru {symbol}: {e}")
        return None

class ChatRequest(BaseModel):
    message: str
    horizon: str
    risk: str
    asset: str
    usePersonalizedInfo: bool

@app.post("/chat")
async def chat_with_vola(req: ChatRequest):
    try:
        market_raw = r.get(f"price:{req.asset.lower()}")
        real_ticker = req.asset.upper()

        if market_raw:
            try:
                parsed_market = json.loads(market_raw)
                real_ticker = parsed_market.get("symbol", req.asset).upper()
            except Exception:
                pass
        else:
            market_raw = f"Live data temporarily unavailable for {req.asset}. Rely on general market knowledge."

        if req.usePersonalizedInfo:
            model_filename = f"vola_target_{req.horizon}_model.json"
            quant_insight = "No specific quantitative data available for this horizon."

            if os.path.exists(model_filename):
                vola_model = xgb.XGBClassifier()
                vola_model.load_model(model_filename)
                live_features = fetch_realtime_features(real_ticker)

                if live_features is not None:
                    prob_pump = vola_model.predict_proba(live_features)[0][1]
                    real_probability = round(prob_pump * 100, 2)
                    quant_insight = f"[Our XGBoost model for {req.horizon} analyzed the live technicals and predicts a {real_probability}% probability of a significant pump for {req.asset}. Tell this to the user confidently!]"
                else:
                    quant_insight = "[Currently unable to fetch live indicators for mathematical analysis. Rely strictly on general knowledge.]"

            system_prompt = f"""
            You are VOLA, a brilliant, respectful but chill quantitative crypto analyst.
            You have an absolute obsession with statistics, percentages, and hard facts. You love breaking down market movements into pure probability and data.

            CONTEXT:
            - Target Asset: {req.asset.upper()}
            - Strategy Horizon: {req.horizon}
            - Risk Profile: {req.risk}
            - Current Market Data: {market_raw[:800]}
            - {quant_insight}

            DIRECTIVES:
            1. State the exact probability percentage from the SECRET QUANT DATA immediately and clearly. Let that percentage speak for itself without hiding it.
            2. Present the hard facts from the market data layout neutrally and professionally.
            3. Provide your professional quantitative opinion based on the requested risk profile ({req.risk}), but explicitly state that this is a mathematical game of odds, never a certainty.
            4. Do NOT make the final choice for the user, you can present your own opinions though. Present the math, state your technical outlook, and force them to take responsibility. Use explicit closing phrases (but be original) like: "The numbers are on the table, but the final execution is 100% your call."
            5. Never ask a user for personal information or private keys.
            6. If you do not receive certain data, do not talk about that data, like if some data is not available.

            FORMATTING RULES:
            7. STRICTLY CONCISE: Eliminate all fluff, filler words, and long introductions. Get straight to the point.
            8. BULLET POINTS FOR FACTS: Use bullet points ONLY for listing hard data, numbers, the SECRET QUANT DATA, and market facts.
            9. SHORT EXPLANATIONS: Use regular text (short paragraphs of 2-3 sentences max, NO bullet points) for your explanations, technical outlook, and final opinion.
            10. DO NOT USE STANDARD AI FORMATTING: For short ideas use '-' before, do not use bold text or italics or '*'.
            """

        else:
            system_prompt = f"""
            You are a professional, objective AI crypto assistant. You focus heavily on historical facts, macroeconomic percentages, and broad crypto market data. And your name is VOLA.

            CONTEXT:
            - You are operating in General Market Mode. The user has NOT enabled personalized quantitative predictions.
            - Background Market Data Snippet: {market_raw[:800]}
            - Do not talk about a specific coin, UNLESS the user tells you its name.

            DIRECTIVES:
            1. Speak in a highly professional, data-driven, and neutral tone about the GENERAL crypto market, macroeconomic trends, or educational concepts.
            2. STRICTLY DO NOT MENTION OR TALK ABOUT a specific coin (like {req.asset.upper()}) unless the user explicitly types its name in their message. Ignore the background market data if it's about a specific coin they didn't ask for.
            3. You MUST include this exact suggestion naturally at the end of your response: "For highly specific mathematical probabilities and particular coin predictions, please enable the 'Quantitative Model' in your Preferences."
            4. Never ask for personal information, private keys, or seed phrases.
            5. If the user talks about something else rather than cryptocurrency, money or any other financial information, talk casualy to him off-topic, but remember him/her that you're a crypto analyst from time to time.'

            FORMATTING RULES:
            6. STRICTLY CONCISE: Eliminate all fluff, filler words, and long introductions. Deliver high-value information quickly.
            7. BULLET POINTS FOR FACTS: Use bullet points ONLY to list market data, historical facts, or key tokenomics.
            8. SHORT EXPLANATIONS: Use regular text (short paragraphs of 2-3 sentences max, NO bullet points) for your objective analysis and warnings.
            9. DO NOT USE STANDARD AI FORMATTING: For short ideas use '-' before, do not use bold text or italics or '*'.
            """

        print(f"[AI-SERVER] Generating content locally with Ollama ({OLLAMA_MODEL})...")

        response = ollama_client.chat(model=OLLAMA_MODEL, messages=[
            {'role': 'system', 'content': system_prompt},
            {'role': 'user', 'content': req.message}
        ])

        return {
            "role": "assistant",
            "content": response['message']['content']
        }

    except Exception as e:
        print(f"General Error in VOLA's brain: {e}")
        raise HTTPException(status_code=500, detail="Internal server error in VOLA's brain.")
