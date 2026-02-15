from fastapi import FastAPI, WebSocket, WebSocketDisconnect
import redis.asyncio as redis
import asyncio
import json

app = FastAPI()
redis_client = redis.Redis(host='localhost', port=6379, db=0, decode_responses=True)


@app.websocket("/ws/market-data/{coin_id}")
async def websocket_endpoint(websocket: WebSocket, coin_id: str):
    await websocket.accept()
    try:
        while True:
            data = await redis_client.get(f"price:{coin_id}")

            if data:
                json_data = json.loads(data)
                await websocket.send_json(json_data)
            else:
                await websocket.send_json({"error": "Data not available yet"})
            await asyncio.sleep(2)

    except WebSocketDisconnect:
        print(f"Client disconnected from {coin_id}")
    except Exception as e:
        print(f"Error: {e}")
        await websocket.close()