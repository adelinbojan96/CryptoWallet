import secrets
import subprocess
import json

def generate_salt():
    return secrets.randbits(253)

balance = 1000
nonce = 0
salt = generate_salt()

result = subprocess.run(
    ["node", "generate_hash.js", str(balance), str(salt), str(nonce)],
    capture_output=True,
    text=True
)

commitment = result.stdout.strip()

db_entry = {
    "user_id": 2,
    "balance": balance,
    "nonce": nonce,
    "salt": str(salt),
    "commitment": commitment
}

print(json.dumps(db_entry, indent=4))