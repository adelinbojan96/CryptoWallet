import asyncio
import websockets


async def listen():
    url = "ws://127.0.0.1:8000/ws/market-data/bitcoin"

    async with websockets.connect(url) as websocket:
        while True:
            msg = await websocket.recv()
            print(msg)


if __name__ == "__main__":
    asyncio.run(listen())