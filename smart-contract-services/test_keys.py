import os
import json
from web3 import Web3
from ecies import decrypt

TENDERLY_RPC_URL = "https://virtual.mainnet.eu.rpc.tenderly.co/97361afb-b5f7-463c-9041-6eada2d7e256"
TX_HASH = "0x24b2e71d3a4bb966eded2f6debb5d5197e53576b7a2d87f7ea4e5c0ec154d243"
USER_PRIVATE_KEY = "0x6023fa3ac8ec0349e2a246b9e13b93594fa6bc493456f12f73aedd70fdc57feb"

w3 = Web3(Web3.HTTPProvider(TENDERLY_RPC_URL))

def recover_from_blockchain():
    with open("ZkPrivacyExchange_abi.json", "r") as f:
        exchange_abi = json.load(f)

    dummy_address = Web3.to_checksum_address("0x0000000000000000000000000000000000000000")
    contract = w3.eth.contract(address=dummy_address, abi=exchange_abi)

    tx = w3.eth.get_transaction(TX_HASH)

    func_obj, func_params = contract.decode_function_input(tx['input'])

    values = list(func_params.values())
    enc_sender = values[-2]
    enc_receiver = values[-1]

    private_key_raw = bytes.fromhex(USER_PRIVATE_KEY.replace('0x', ''))

    try:
        decrypted_data = decrypt(private_key_raw, enc_receiver)
        state = json.loads(decrypted_data.decode('utf-8'))

        balance_wei = int(state['balance'])
        balance_usd = balance_wei / (10**18)

        print(f"RECOVERY SUCCESSFUL")
        print(f"Balance: ${balance_usd}")
        print(f"Nonce: {state['nonce']}")
    except Exception:
        decrypted_data = decrypt(private_key_raw, enc_sender)
        state = json.loads(decrypted_data.decode('utf-8'))
        print(f"RECOVERY SUCCESSFUL (as Sender)")
        print(f"Balance: ${int(state['balance']) / (10**18)}")

if __name__ == "__main__":
    recover_from_blockchain()
