import redis
import os
from dotenv import load_dotenv

load_dotenv()

try:
    r = redis.Redis(
        host=os.getenv("REDIS_HOST", "100.126.72.9"),
        port=6380,
        db=0,
        decode_responses=True
    )

    keys_sig = r.keys("used_sig:*")
    if keys_sig:
        r.delete(*keys_sig)
        print(f"deleted {len(keys_sig)} transaction signatures from cache.")
    else:
        print("no transaction signatures found in cache.")

    # delete notification signature keys
    keys_notif = r.keys("used_notif_sig:*")
    if keys_notif:
        r.delete(*keys_notif)
        print(f"deleted {len(keys_notif)} notification signatures from cache.")
    else:
        print("no notification signatures found in cache.")

    # delete a stuck global lock
    lock_key = "zk_global_tx_lock"
    if r.exists(lock_key):
        r.delete(lock_key)
        print(f"released global lock ({lock_key}).")

    print("redis cache cleanup completed successfully.")

except redis.exceptions.ConnectionError as e:
    print(f"redis connection error: {e}")
except Exception as e:
    print(f"an unexpected error occurred: {e}")
