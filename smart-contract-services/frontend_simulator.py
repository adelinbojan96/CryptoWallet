import requests
import json
import ecies
from coincurve.keys import privatekey as privatekey

gateway_url = "http://127.0.0.1:8088/api/gateway"

print("=== 1. local key generation (on the user's 'phone') ===")

priv_key = privatekey()
client_private_key = priv_key.to_hex()
client_public_key = priv_key.public_key.format(compressed=false).hex()

print(f"private key: {client_private_key}")
print(f"public key:  0x{client_public_key}\n")

print("=== 2. server registration (sending public key) ===")
reg_response = requests.post(
    f"{gateway_url}/zk-register/",
    json={"public_key": "0x" + client_public_key}
)
user_data = reg_response.json()
print("server response:", user_data)
user_id = user_data.get("user_id")

if not user_id:
    print("registration error. stop here.")
    exit()

print("\n=== 3. balance request (server gives us encrypted data) ===")
bal_response = requests.get(f"{gateway_url}/wallet/balance/{user_id}/")
bal_data = bal_response.json()
encrypted_hex = bal_data.get("encrypted_usd_state")

print(f"received from server (encrypted): {encrypted_hex[:30]}...")

print("\n=== 4. local decryption (using the private key) ===")
try:
    encrypted_bytes = bytes.fromhex(encrypted_hex)
    decrypted_bytes = ecies.decrypt(client_private_key, encrypted_bytes)
    decrypted_state = json.loads(decrypted_bytes.decode("utf-8"))

    print("success! data decrypted locally:")
    print(json.dumps(decrypted_state, indent=4))

except exception as e:
    print(f"decryption error: {e}")
