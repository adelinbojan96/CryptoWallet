import time
import requests
import json
import redis

r = redis.Redis(host='localhost', port=6379, db=0)

COINS = ["bitcoin", "ethereum", "solana"]
COINGECKO_URL = "https://api.coingecko.com/api/v3/simple/price"

print("Worker started. Fetching prices...")

while True:
    try:
        response = requests.get(
            COINGECKO_URL,
            params={
                "ids": ",".join(COINS),
                "vs_currencies": "usd",
                "include_market_cap": "true"
            }
        )
        data = response.json()

        for coin, details in data.items():
            r.set(f"price:{coin}", json.dumps(details))
            print(f"Updated {coin}: ${details['usd']}")

        time.sleep(10)

    except Exception as e:
        print(f"Error fetching data: {e}")
        time.sleep(5)
