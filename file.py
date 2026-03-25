
import ecies
import json

# User 1's Public Key from your table (Stripped 0x)
user_1_pub = "049aa28e65258877d65a83153dec5dd66b47948a6c941f47c4da0b3351c151ba4447ea3c97be12f84e96fbbb0a60670da835a73a70df6816a676918e45e9f39d83"
data = {"amount": "50.00", "symbol": "USD"}

encrypted_bytes = ecies.encrypt(user_1_pub, json.dumps(data).encode())
print(encrypted_bytes.hex())
