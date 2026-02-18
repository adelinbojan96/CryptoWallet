import time
import requests
import json
import redis
import os
from concurrent.futures import ThreadPoolExecutor
from coins import COINS

redis_host = os.getenv("REDIS_HOST", "localhost")
r = redis.Redis(host=redis_host, port=6379, db=0)

session = requests.Session()
adapter = requests.adapters.HTTPAdapter(pool_connections=30, pool_maxsize=30)
session.mount('https://', adapter)

def fetch_binance_data(args):
    coin_id, config = args
    symbol, ticker, name = config

    try:
        ticker_url = f"https://api.binance.com/api/v3/ticker/24hr?symbol={symbol}"
        resp = session.get(ticker_url, timeout=5)

        if resp.status_code != 200:
            return None

        ticker_data = resp.json()
        klines_url = f"https://api.binance.com/api/v3/klines?symbol={symbol}&interval=1h&limit=168"
        resp_k = session.get(klines_url, timeout=5)

        sparkline = []
        if resp_k.status_code == 200:
            sparkline = [float(k[4]) for k in resp_k.json()]
        return {
            "id": coin_id,
            "symbol": ticker,
            "name": name,
            "image": f"https://assets.coincap.io/assets/icons/{ticker}@2x.png",
            "current_price": float(ticker_data.get('lastPrice', 0)),
            "market_cap": 0,
            "market_cap_rank": 0,
            "total_volume": float(ticker_data.get('quoteVolume', 0)),
            "price_change_percentage_24h": float(ticker_data.get('priceChangePercent', 0)),
            "sparkline_in_7d": {
                "price": sparkline
            }
        }
    except Exception as e:
        print(f"Error {symbol}: {str(e)[:50]}")
        return None

print(f"Worker started (Binance 20-Threads) -> tracking {len(COINS)} coins...")

while True:
    start_time = time.time()
    coin_items = list(COINS.items())
    updates = {}

    with ThreadPoolExecutor(max_workers=20) as executor:
        results = executor.map(fetch_binance_data, coin_items)
        for res in results:
            if res:
                updates[f"price:{res['id']}"] = json.dumps(res)

    if updates:
        r.mset(updates)

    elapsed = time.time() - start_time
    print(f"Updated {len(updates)} coins in {elapsed:.2f} seconds.")

    target_interval = 5.0
    sleep_time = max(0, target_interval - elapsed)

    time.sleep(sleep_time)
