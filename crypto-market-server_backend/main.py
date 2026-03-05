from fastapi import FastAPI, WebSocket, WebSocketDisconnect
import redis.asyncio as redis
import asyncio
import json
import os
import psycopg2
from dotenv import load_dotenv

load_dotenv()

def load_coins_from_db():
    conn = psycopg2.connect(os.getenv("DATABASE_URL"))
    cursor = conn.cursor()
    cursor.execute("SELECT slug, binance_symbol, ticker, name, token_id FROM tokens WHERE is_active = TRUE AND token_id != 0;")

    db_coins = {}
    for row in cursor.fetchall():
        slug, b_symbol, ticker, name, token_id = row
        db_coins[slug] = (b_symbol, ticker, name, token_id)

    conn.close()
    return db_coins

COINS = load_coins_from_db()

app = FastAPI()

redis_host = os.getenv("REDIS_HOST", "localhost")
redis_client = redis.Redis(host=redis_host, port=6379, db=0, decode_responses=True)

@app.websocket("/ws/market-data/{coin_id}")
async def websocket_endpoint(websocket: WebSocket, coin_id: str):
    await websocket.accept()

    if coin_id == "all":
        await handle_all_coins(websocket)
        return

    last_sent_data = None
    try:
        while True:
            raw_data = await redis_client.get(f"price:{coin_id}")

            if raw_data and raw_data != last_sent_data:
                await websocket.send_json(json.loads(raw_data))
                last_sent_data = raw_data
            elif not raw_data and last_sent_data != "error":
                await websocket.send_json({"error": "Data not available"})
                last_sent_data = "error"

            await asyncio.sleep(0.5)

    except WebSocketDisconnect:
         print(f"Client disconnected from stream: {coin_id}")
    except Exception as e:
         print(f"CRITICAL Error {coin_id}: {e}")

async def handle_all_coins(websocket: WebSocket):
    last_sent_values = {coin: None for coin in COINS}

    try:
        while True:
            for coin in COINS:
                raw_data = await redis_client.get(f"price:{coin}")

                if raw_data:
                    if raw_data != last_sent_values[coin]:
                        data = json.loads(raw_data)
                        await websocket.send_json(data)
                        last_sent_values[coin] = raw_data

            await asyncio.sleep(1)

    except WebSocketDisconnect:
        print("Client disconnected from ALL stream")
    except Exception as e:
        print(f"Error in ALL stream: {e}")
        await websocket.close()
