# websocket proxy consumer 

import asyncio
import websockets
from channels.generic.websocket import AsyncWebsocketConsumer

class NotificationProxyConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        await self.accept()
        user_id = self.scope['url_route']['kwargs']['user_id']
        target_url = f"ws://notifications-service:8000/ws/notifications/{user_id}"
        
        try:
            self.backend_ws = await websockets.connect(target_url)
            self.listen_task = asyncio.create_task(self.listen_to_backend())
        except Exception as e:
            print(f"Error connecting to proxy of WS intern: {e}")
            await self.close()

    async def listen_to_backend(self):
        try:
            while True:
                message = await self.backend_ws.recv()
                await self.send(text_data=message)
        except websockets.exceptions.ConnectionClosed:
            await self.close()
        except Exception as e:
            print(f"Error listening to WS: {e}")
            await self.close()

    async def disconnect(self, close_code):
        if hasattr(self, 'listen_task'):
            self.listen_task.cancel()
        if hasattr(self, 'backend_ws'):
            await self.backend_ws.close()

    async def receive(self, text_data=None, bytes_data=None):
        if hasattr(self, 'backend_ws'):
            try:
                await self.backend_ws.send(text_data)
            except websockets.exceptions.ConnectionClosed:
                pass
