import redis
import os
from dotenv import load_dotenv

# Încărcăm variabilele de mediu pentru a lua host-ul corect (la fel ca în views.py)
load_dotenv()

# Ne conectăm la Redis
try:
    r = redis.Redis(host=os.getenv("REDIS_HOST", "100.126.72.9"), port=6380, db=0, decode_responses=True)

    # 1. Ștergem cheile pentru tranzacții
    keys_sig = r.keys("used_sig:*")
    if keys_sig:
        r.delete(*keys_sig)
        print(f"✅ S-au șters {len(keys_sig)} semnături de tranzacții din cache.")
    else:
        print("ℹ️ Nu s-au găsit semnături de tranzacții în cache.")

    # 2. Ștergem cheile pentru notificări
    keys_notif = r.keys("used_notif_sig:*")
    if keys_notif:
        r.delete(*keys_notif)
        print(f"✅ S-au șters {len(keys_notif)} semnături de notificări din cache.")
    else:
        print("ℹ️ Nu s-au găsit semnături de notificări în cache.")

    # 3. Ștergem orice lock blocat (opțional, dar util dacă un script a crăpat în mijlocul tranzacției)
    lock_key = "zk_global_tx_lock"
    if r.exists(lock_key):
        r.delete(lock_key)
        print(f"🔓 S-a eliberat lock-ul global ({lock_key}).")

    print("🚀 Curățare cache Redis finalizată cu succes!")

except redis.exceptions.ConnectionError as e:
    print(f"❌ Eroare de conectare la Redis: {e}")
except Exception as e:
    print(f"❌ A apărut o eroare neașteptată: {e}")
