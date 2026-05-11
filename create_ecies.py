import secrets
from coincurve import PrivateKey

def generate_ecies_keys():
    # 1. Generăm 32 de byți de entropie pură (haos matematic)
    priv_bytes = secrets.token_bytes(32)
    pk = PrivateKey(priv_bytes)

    # 2. Extragem cheia privată în format Hex (pentru Enclava FastAPI)
    # Asta e cheia pe care NU o vede nimeni niciodată
    priv_hex = pk.to_hex()

    # 3. Extragem cheia publică în format UNCOMPRESSED (65 byți)
    # ECIES-ul de pe mobil (WalletService) preferă formatul ăsta (începe cu 04)
    pub_hex = pk.public_key.format(compressed=False).hex()

    print("\n" + "="*50)
    print("🔑 GENERARE CHEI ECIES PENTRU ENCLAVĂ")
    print("="*50)
    print(f"\n[PENTRU FASTAPI] Pune asta în .env:")
    print(f"ENCLAVE_PRIVATE_KEY=0x{priv_hex}")

    print(f"\n[PENTRU REACT NATIVE] Pune asta în .env:")
    print(f"EXPO_PUBLIC_ENCLAVE_PUB_KEY=0x{pub_hex}")
    print("\n" + "="*50)
    print("⚠️  ATENȚIE: Nu da cheia privată la nimeni, nici măcar pisicii!")

if __name__ == "__main__":
    generate_ecies_keys()
