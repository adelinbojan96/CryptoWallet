import secrets
from coincurve import PrivateKey

def generate_ecies_keys():

    priv_bytes = secrets.token_bytes(32)
    pk = PrivateKey(priv_bytes)

    priv_hex = pk.to_hex()

    pub_hex = pk.public_key.format(compressed=False).hex()

    print("\n" + "="*50)
    print("GENERARE CHEI ECIES PENTRU ENCLAVĂ")
    print("="*50)
    print(f"\n[PENTRU FASTAPI] se pune in .env:")
    print(f"ENCLAVE_PRIVATE_KEY=0x{priv_hex}")

    print(f"\n[PENTRU REACT NATIVE] se pune asta în .env:")
    print(f"EXPO_PUBLIC_ENCLAVE_PUB_KEY=0x{pub_hex}")
    print("\n" + "="*50)

if __name__ == "__main__":
    generate_ecies_keys()
