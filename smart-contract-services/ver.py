from ecdsa import SECP256k1
import os
import hashlib

curve = SECP256k1
G = curve.generator
order = curve.order

def get_h_generator():
    g_bytes = G.to_bytes()
    h_hash = hashlib.sha256(g_bytes).digest()
    return (int.from_bytes(h_hash, 'big') % order) * G

H = get_h_generator()

def create_commitment(v, r):
    return (v * G) + (r * H)

# 1. Starea inițială (ce ai în MongoDB)
v_old = 1000
r_old = int.from_bytes(os.urandom(32), 'big') % order
c_old = create_commitment(v_old, r_old)

# 2. Utilizatorul vrea să facă un swap de 300 USD
amount_to_spend = 300

# 3. LOGICA DE SPENDING (Oarbă pentru server)
# Serverul știe 'amount_to_spend' (e public în tranzacție), dar nu știe 'v_old'
# El scade valoarea publică (înmulțită cu G) din commitment-ul vechi
# C_new = C_old - (amount * G)
spend_point = amount_to_spend * G
c_new = c_old + (spend_point * -1) # Scădere pe curbă

# 4. SIMULARE ZKP (Dovada de cunoaștere și validitate)
# Utilizatorul trebuie să demonstreze că noul commitment e valid și >= 0
# Aici am calcula în realitate un Range Proof.
# Pentru demo, verificăm dacă matematica se păstrează:
v_new_expected = v_old - amount_to_spend
c_verify = create_commitment(v_new_expected, r_old)

print(f"Balanța veche (Criptată): {c_old.to_bytes().hex()[:30]}...")
print(f"Sumă de cheltuit:        {amount_to_spend} USD")
print(f"Balanța nouă (Criptată):  {c_new.to_bytes().hex()[:30]}...")

print("-" * 30)
if c_new == c_verify and v_new_expected >= 0:
    print("SUCCESS: Tranzacție Validă!")
    print(f"Balanța rămasă (calculată oarbă): {v_new_expected}")
else:
    print("FAILED: Fonduri insuficiente sau eroare matematică.")
