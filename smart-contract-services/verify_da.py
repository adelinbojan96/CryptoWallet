import os
import json
from web3 import Web3
from dotenv import load_dotenv
import ecies

load_dotenv()

w3 = Web3(Web3.HTTPProvider(os.environ.get("WEB3_PROVIDER")))
tx_hash = ""
private_key = os.environ.get("PRIVATE_KEY")

with open("ZkPrivacyExchange_abi.json", "r") as f:
    abi = json.load(f)

contract = w3.eth.contract(abi=abi)

def verify_and_decrypt():
    tx = w3.eth.get_transaction(tx_hash)
    func_obj, func_params = contract.decode_function_input(tx.input)

    enc_sender = func_params['encryptedSenderData']
    enc_receiver = func_params['encryptedReceiverData']

    print("--- DECRYPTING DATA AVAILABILITY FROM L1 ---")

    try:
        sender_data = ecies.decrypt(private_key, enc_sender).decode('utf-8')
        receiver_data = ecies.decrypt(private_key, enc_receiver).decode('utf-8')

        print(f"Sender Decrypted: {sender_data}")
        print(f"Receiver Decrypted: {receiver_data}")

    except Exception as e:
        print(f"Decryption failed: {e}")

if __name__ == "__main__":
    verify_and_decrypt()
