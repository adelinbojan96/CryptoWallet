import time
import requests
import json
import redis
import os
from coins import COINS

redis_host = os.getenv("REDIS_HOST", "localhost")
r = redis.Redis(host=redis_host, port=6379, db=0)

MARKETS_URL = "https://api.coingecko.com/api/v3/coins/markets"

print(f"Worker started -> tracking {len(COINS)} coins...")

while True:
    try:
        response = requests.get(
            MARKETS_URL,
            params={
                "vs_currency": "usd",
                "ids": ",".join(COINS),
                "order": "market_cap_desc",
                "sparkline": "true",
                "price_change_percentage": "24h"
            }
        )

        if response.status_code != 200:
            print(f"API Error {response.status_code}: {response.text}")
            time.sleep(60)
            continue

        data = response.json()

        batch_updates = {}

        for coin_data in data:
            coin_id = coin_data['id']
            batch_updates[f"price:{coin_id}"] = json.dumps(coin_data)

        if batch_updates:
            r.mset(batch_updates)
            print(f"Updated {len(batch_updates)} coins successfully.")

        time.sleep(20)

    except Exception as e:
        print(f"Critical Error: {e}")
        time.sleep(5)
