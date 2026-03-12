import json
from web3 import Web3
from ecies import decrypt

TENDERLY_RPC_URL = "https://virtual.mainnet.eu.rpc.tenderly.co/97361afb-b5f7-463c-9041-6eada2d7e256"
USER_PRIVATE_KEY = "0x6023fa3ac8ec0349e2a246b9e13b93594fa6bc493456f12f73aedd70fdc57feb"

w3 = Web3(Web3.HTTPProvider(TENDERLY_RPC_URL))
private_key_raw = bytes.fromhex(USER_PRIVATE_KEY.replace('0x', ''))

def get_contract_decoder():
    with open("ZkPrivacyExchange_abi.json", "r") as f:
        exchange_abi = json.load(f)
    dummy_address = Web3.to_checksum_address("0x0000000000000000000000000000000000000000")
    return w3.eth.contract(address=dummy_address, abi=exchange_abi)

def fast_scan():
    latest = w3.eth.block_number
    start_block = max(0, latest - 100)

    contract = get_contract_decoder()
    print(f"Scanning from block {latest} down to {start_block}...")

    for block_num in range(latest, start_block - 1, -1):
        print(f"Checking block {block_num}...   ", end="\r")
        try:
            block = w3.eth.get_block(block_num, full_transactions=True)
            for tx in block.transactions:
                try:
                    func_obj, func_params = contract.decode_function_input(tx['input'])

                    if "executePrivateTrade" not in func_obj.fn_name:
                        continue

                    values = list(func_params.values())
                    enc_sender = values[-2]
                    enc_receiver = values[-1]

                    for enc_data in [enc_receiver, enc_sender]:
                        try:
                            decrypted = decrypt(private_key_raw, enc_data)
                            state = json.loads(decrypted.decode('utf-8'))

                            tx_hash_str = Web3.to_hex(tx['hash']) if not isinstance(tx['hash'], str) else tx['hash']
                            print(f"\n\nFOUND IN BLOCK {block_num}!")
                            print(f"CONTRACT ADDRESS REVEALED: {tx['to']}")
                            return state['balance'], tx_hash_str, block_num
                        except Exception:
                            continue
                except Exception:
                    continue
        except Exception as e:
            pass

    return None, None, None

if __name__ == "__main__":
    balance, tx_hash, block_num = fast_scan()
    if balance:
        print(f"TX HASH: {tx_hash}")
        print(f"BALANCE: ${int(balance)/(10**18)}")
    else:
        print("\nNO BALANCE FOUND IN RECENT BLOCKS")
