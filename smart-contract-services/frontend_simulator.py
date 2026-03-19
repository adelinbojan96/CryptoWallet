import requests
import json
import ecies
from coincurve.keys import PrivateKey

GATEWAY_URL = "http://127.0.0.1:8088/api/gateway"

print("=== 1. Generare Chei Locale (Pe 'telefonul' utilizatorului) ===")
# Generăm un portofel nou local
priv_key = PrivateKey()
client_private_key = priv_key.to_hex()
client_public_key = priv_key.public_key.format(compressed=False).hex()

print(f"Private Key: {client_private_key}")
print(f"Public Key:  0x{client_public_key}\n")

print("=== 2. Înregistrare pe Server (Trimitere Public Key) ===")
reg_response = requests.post(
    f"{GATEWAY_URL}/zk-register/", 
    json={"public_key": "0x" + client_public_key}
)
user_data = reg_response.json()
print("Răspuns Server:", user_data)
user_id = user_data.get("user_id")

if not user_id:
    print("Eroare la înregistrare. Oprește-te aici.")
    exit()

print("\n=== 3. Cerere Balanță (Serverul ne dă date oarbe) ===")
bal_response = requests.get(f"{GATEWAY_URL}/wallet/balance/{user_id}/")
bal_data = bal_response.json()
encrypted_hex = bal_data.get("encrypted_usd_state")

print(f"Primit de la server (Encrypted): {encrypted_hex[:30]}...")

print("\n=== 4. Decriptare Locală (Folosind Cheia Privată) ===")
try:
    # Transformăm hex-ul înapoi în bytes și decriptăm
    encrypted_bytes = bytes.fromhex(encrypted_hex)
    decrypted_bytes = ecies.decrypt(client_private_key, encrypted_bytes)
    decrypted_state = json.loads(decrypted_bytes.decode('utf-8'))
    
    print("🔓 SUCCES! Date decriptate local:")
    print(json.dumps(decrypted_state, indent=4))
    
    # Acum aplicația ta știe că are 500 USD (cu 18 zecimale)
    # Aici poți împărți la 10**18 pentru a afișa "500.00 USD" în interfață
    
except Exception as e:
    print(f"Eroare la decriptare: {e}")
