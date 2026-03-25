import json
import asyncio
import os
from contextlib import asynccontextmanager
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from redis import asyncio as aioredis

REDIS_URL = os.getenv("REDIS_URL", "redis://redis:6379")

class ConnectionManager:
    def __init__(self):
        self.active_connections = {}

    async def connect(self, user_id: int, websocket: WebSocket):
        await websocket.accept()
        self.active_connections[user_id] = websocket
        print(f"[WS] User {user_id} connected. Total active: {len(self.active_connections)}", flush=True)

    def disconnect(self, user_id: int):
        if user_id in self.active_connections:
            del self.active_connections[user_id]
            print(f"[WS] User {user_id} disconnected.", flush=True)

    async def send_notification(self, user_id: int, message: dict):
        print(f"[WS] Attempting to route message to User {user_id}...", flush=True)
        if user_id in self.active_connections:
            try:
                await self.active_connections[user_id].send_json(message)
                print(f"[WS] SUCCESS: Message delivered to User {user_id}", flush=True)
            except Exception as e:
                print(f"[WS] FAILED: Could not send to User {user_id}: {e}", flush=True)
                self.disconnect(user_id)
        else:
            print(f"[WS] DROPPED: User {user_id} is not connected.", flush=True)

manager = ConnectionManager()

async def redis_listener():
    print("[REDIS] Starting Redis listener task...", flush=True)
    try:
        redis_client = await aioredis.from_url(REDIS_URL, decode_responses=True)
        pubsub = redis_client.pubsub()
        await pubsub.subscribe("payment_notifications")
        print("[REDIS] Subscribed to 'payment_notifications'.", flush=True)

        while True:
            try:
                message = await pubsub.get_message(ignore_subscribe_messages=True, timeout=1.0)
                if message is not None:
                    print(f"[REDIS] Raw message caught: {message}", flush=True)
                    data = json.loads(message["data"])
                    await manager.send_notification(int(data["user_id"]), data)

                await asyncio.sleep(0.01)
            except Exception as e:
                print(f"[REDIS] Error parsing message: {e}", flush=True)
                await asyncio.sleep(1)
    except Exception as fatal_e:
        print(f"[REDIS] FATAL CRASH: {fatal_e}", flush=True)

# Modern FastAPI architecture for background tasks
@asynccontextmanager
async def lifespan(app: FastAPI):
    task = asyncio.create_task(redis_listener())
    yield
    task.cancel()

app = FastAPI(lifespan=lifespan)

@app.websocket("/ws/notifications/{user_id}")
async def websocket_endpoint(websocket: WebSocket, user_id: int):
    await manager.connect(user_id, websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(user_id)
