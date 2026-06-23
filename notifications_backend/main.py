import json
import asyncio
import os
from contextlib import asynccontextmanager
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from redis import asyncio as aioredis
import aio_pika
from aio_pika import ExchangeType

REDIS_HOST = os.getenv("REDIS_HOST", "localhost")
REDIS_URL = f"redis://{REDIS_HOST}:6379"

RABBIT_USER = os.getenv("RABBITMQ_USER", "guest")
RABBIT_PASS = os.getenv("RABBITMQ_PASS", "guest")
RABBIT_HOST = os.getenv("RABBITMQ_HOST", "localhost")
RABBIT_PORT = os.getenv("RABBITMQ_PORT", "5672")

RABBIT_URL = f"amqp://{RABBIT_USER}:{RABBIT_PASS}@{RABBIT_HOST}:{RABBIT_PORT}/"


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

    async def send_notification(self, user_id: int, message: dict) -> bool:
        print(f"[WS] Attempting to route message to User {user_id}...", flush=True)
        if user_id in self.active_connections:
            try:
                await self.active_connections[user_id].send_json(message)
                print(f"[WS] SUCCESS: Message delivered to User {user_id}", flush=True)
                return True
            except Exception as e:
                print(f"[WS] FAILED: Could not send to User {user_id}: {e}", flush=True)
                self.disconnect(user_id)
        else:
            print(f"[WS] DROPPED: User {user_id} is not connected on this node.", flush=True)
        return False

manager = ConnectionManager()

# Shared Redis client (set in lifespan) used to persist/replay missed notifications.
redis_client = None

async def replay_pending(user_id: int, websocket):
    """On (re)connect, flush any notifications that were queued while the user was
    offline, then clear the queue so they are delivered exactly once."""
    if redis_client is None:
        return
    key = f"pending_notifs:{user_id}"
    try:
        items = await redis_client.lrange(key, 0, -1)
        if items:
            await redis_client.delete(key)
            for raw in items:
                try:
                    await websocket.send_json(json.loads(raw))
                except Exception:
                    pass
            print(f"[WS] Replayed {len(items)} missed notification(s) to User {user_id}", flush=True)
    except Exception as e:
        print(f"[WS] Replay error for User {user_id}: {e}", flush=True)

async def rabbit_listener():
    print("[RABBIT] Starting RabbitMQ listener...", flush=True)
    redis_client = await aioredis.from_url(REDIS_URL, decode_responses=True)
    while True:
        try:
            connection = await aio_pika.connect_robust(RABBIT_URL)

            print("[RABBIT] SUCCESS! Connected to RabbitMQ!", flush=True)

            async with connection:
                channel = await connection.channel()
                exchange = await channel.declare_exchange(
                    "notifications_exchange",
                    ExchangeType.FANOUT,
                    durable=True
                )
                queue = await channel.declare_queue(exclusive=True)
                await queue.bind(exchange)

                async with queue.iterator() as queue_iter:
                    async for message in queue_iter:
                        async with message.process():
                            data = json.loads(message.body)
                            # Static relational IDs are no longer in the broker payload.
                            # For transfer_request messages, resolve the recipient via the
                            # ephemeral Redis key written by the gateway at dispatch time.
                            user_id = data.get("target_user_id") or data.get("user_id")
                            if not user_id and data.get("pending_id"):
                                user_id = await redis_client.get(f"notif_route:{data['pending_id']}")
                            if user_id:
                                delivered = await manager.send_notification(int(user_id), data)
                                # Delivered live -> drop the offline copy so the user
                                # doesn't see it again when they next reconnect.
                                if delivered and data.get("type") == "transfer_request":
                                    try:
                                        await redis_client.lrem(f"pending_notifs:{user_id}", 0, json.dumps(data))
                                    except Exception as e:
                                        print(f"[WS] queue cleanup error: {e}", flush=True)
        except Exception as e:
            print(f"[RABBIT] Connection failed, retrying in 5s: {e}", flush=True)
            await asyncio.sleep(5)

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


@asynccontextmanager
async def lifespan(app: FastAPI):
    global redis_client
    redis_client = await aioredis.from_url(REDIS_URL, decode_responses=True)
    redis_task = asyncio.create_task(redis_listener())
    rabbit_task = asyncio.create_task(rabbit_listener())

    yield
    redis_task.cancel()
    rabbit_task.cancel()

app = FastAPI(lifespan=lifespan)

@app.websocket("/ws/notifications/{user_id}")
async def websocket_endpoint(websocket: WebSocket, user_id: int):
    await manager.connect(user_id, websocket)
    # Deliver anything that arrived while this user was offline.
    await replay_pending(user_id, websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(user_id)
