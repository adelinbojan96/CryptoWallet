from ecdsa import SECP256k1
import os
import hashlib
import json

# Configurare Curba Eliptica
curve = SECP256k1
G = curve.generator
order = curve.order

def get_h_generator():
    h_hash = hashlib.sha256(G.to_bytes()).digest()
    return (int.from_bytes(h_hash, 'big') % order) * G

H = get_h_generator()

def create_commitment(v, r):
    return (v * G) + (r * H)

# --- SIMULARE TRANZACTIE NON-CUSTODIALA ---

# 1. Datele initiale (din telefon/Mongo)
v_bal = 1000
r_bal = int.from_bytes(os.urandom(32), 'big') % order
c_bal = create_commitment(v_bal, r_bal)

v_inv = 0
r_inv = int.from_bytes(os.urandom(32), 'big') % order
c_inv = create_commitment(v_inv, r_inv)

# 2. Utilizatorul investeste 200 USD
amount = 200
r_change = int.from_bytes(os.urandom(32), 'big') % order # salt pentru tranzactie

# Noi commitment-uri (calculate pe telefon)
v_bal_new = v_bal - amount
r_bal_new = (r_bal - r_change) % order
c_bal_new = create_commitment(v_bal_new, r_bal_new)

v_inv_new = v_inv + amount
r_inv_new = (r_inv + r_change) % order
c_inv_new = create_commitment(v_inv_new, r_inv_new)

# 3. CREAREA BLOB-ULUI DE BACKUP (Varianta 2)
# In realitate, aici folosesti o librarie de criptare (ex: cryptography.fernet)
metadata = {
    "action": "invest",
    "amount": amount,
    "asset": "Uniswap",
    "timestamp": "2024-05-20T12:00:00"
}
# Simulam criptarea: serverul vede doar un string hex
encrypted_history_blob = hashlib.sha256(json.dumps(metadata).encode()).hexdigest()

# --- CE SE TRIMITE LA MONGODB ---
payload_to_server = {
    "new_balance_commitment": c_bal_new.to_bytes().hex(),
    "new_invested_commitment": c_inv_new.to_bytes().hex(),
    "history_backup": encrypted_history_blob,
    "proof": "ZKP_GENERATED_BY_CIRCOM"
}

print("=== Date trimise la MongoDB (Serverul e orb) ===")
print(f"Commitment Balanta Noua: {payload_to_server['new_balance_commitment'][:30]}...")
print(f"Backup Istoric (Criptat): {payload_to_server['history_backup']}")

# --- VERIFICARE HOMOMORFICA (Ce face Blockchain-ul/Serverul) ---
# Suma punctelor vechi trebuie sa fie egala cu suma punctelor noi
if (c_bal + c_inv) == (c_bal_new + c_inv_new):
    print("\n[Blockchain] SUCCESS: Conservarea masei monetare verificata!")
    print("Niciun ban nu a fost creat din aer.")
else:
    print("\n[Blockchain] FAILED: Tranzactie invalida!")
