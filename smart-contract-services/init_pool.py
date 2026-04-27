import os
import json
from pymongo import MongoClient
from dotenv import load_dotenv
import ecies
from coincurve import PrivateKey as CCPrivateKey

# Importăm funcția de commitment direct din view-urile tale 
# ca să folosim daemon-ul de Node.js (hash_daemon.js) deja existent
from zk_bridge.views import get_commitment

load_dotenv()

# 1. Conexiunea la baza de date Mongo
client = MongoClient(os.environ.get("MONGO_URI"))
db = client["CryptoWalletDB"]

# 2. Generăm Cheia Publică a Pool-ului (din cheia privată a serverului)
private_key = os.environ.get("PRIVATE_KEY")
priv_key_bytes = bytes.fromhex(private_key.replace('0x', ''))
pool_public_key = CCPrivateKey(priv_key_bytes).public_key.format(False).hex()

# Balanța: 1 Milion de tokeni (cu 18 zecimale)
HUGE_BALANCE = "1000000000000000000000000"

print("🔧 Inițializând Liquidity Pool-urile (Sloturile 0-31)...")

# Creăm cele 32 de sloturi pentru Pool
for i in range(32):
    token_id = i  # Slotul 0 = Token 0 (USD), Slotul 1 = Token 1 (BTC) etc.
    balance = HUGE_BALANCE
    salt = "0"
    nonce = 0
    
    # 3. Construim și criptăm state-ul cu cheia Pool-ului
    payload = json.dumps({
        "token_id": token_id,
        "balance": balance,
        "salt": salt,
        "nonce": nonce
    }).encode('utf-8')
    
    enc_state = ecies.encrypt(pool_public_key, payload).hex()
    
    # 4. Generăm hash-ul (Commitment) pentru frunza Merkle
    comm = get_commitment(token_id, balance, salt, nonce)
    
    # 5. Salvare în Mongo (Upsert - suprascrie doar slotul curent, nu șterge nimic altceva)
    db.accounts.update_one(
        {"account_id": i},
        {"$set": {
            "user_id": 0,
            "token_id": token_id,
            "commitment": comm,
            "encrypted_state": enc_state,
            "public_key": "0x" + pool_public_key,
            "wallet_address": "POOL_ADDRESS"
        }},
        upsert=True
    )
    print(f"✅ Pool #{i} (Token {token_id}) a fost finanțat cu 1,000,000 unități.")

print("\n🚀 Gata! Pool-ul are bani suficienți. Contul tău personal a rămas neatins!")
