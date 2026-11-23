import os, json, secrets
from web3 import Web3
from dotenv import load_dotenv
from coincurve import PrivateKey as CCPrivateKey
import ecies

from hash_client import HashDaemon, MerkleTree

load_dotenv()
w3 = Web3(Web3.HTTPProvider(os.environ.get("WEB3_PROVIDER")))
private_key = os.environ.get("PRIVATE_KEY")
contract_address = os.environ.get("EXCHANGE_ADDRESS")
my_address = os.environ.get("MY_ADDRESS")

# Operator's BabyJubJub key: owns the pool slots 0..31 (Circuit v2).
operator_bjj_key = os.environ.get("OPERATOR_BJJ_KEY")
if not operator_bjj_key:
    raise SystemExit("OPERATOR_BJJ_KEY missing from smart-contract-services/.env")

priv_key_bytes = bytes.fromhex(private_key.replace('0x', ''))
pool_public_key = "0x" + CCPrivateKey(priv_key_bytes).public_key.format(False).hex()

hashd = HashDaemon()
operator_owner_hash = hashd.owner_hash(operator_bjj_key)

pool_balance = str(1000000000 * (10**18))
leaves = []
enc_states = []  # bytes per slot, parallel to `leaves`

print("Initializing 256 slots (chain-only, Modulo 32 Pre-allocation, v2 owner-bound leaves)...")
for acc_id in range(256):
    # random 128-bit salt per slot. For empty slots this salt is the secret the
    # operator needs later to allocate the slot, so it must be persisted on-chain.
    r_salt = str(secrets.randbits(128))
    t_id = acc_id if acc_id < 32 else (acc_id % 32)
    is_pool = acc_id < 32
    bal = pool_balance if is_pool else "0"
    owner = operator_owner_hash if is_pool else "0"   # 0 = unowned, claimable once

    comm = hashd.commit(t_id, bal, r_salt, 0, owner)
    state = {"token_id": t_id, "balance": bal, "salt": r_salt, "nonce": 0, "owner_hash": owner}
    enc_bytes = ecies.encrypt(pool_public_key.replace("0x", ""), json.dumps(state).encode('utf-8'))

    leaves.append(comm)
    enc_states.append(enc_bytes)

# Merkle root (8 levels)
global_root = MerkleTree(hashd, leaves).root

contract = w3.eth.contract(address=contract_address, abi=json.load(open("ZkPrivacyExchange_abi.json")))

def send(fn):
    tx = fn.build_transaction({
        "chainId": w3.eth.chain_id, "gas": 6000000, "from": my_address,
        "nonce": w3.eth.get_transaction_count(my_address)
    })
    signed = w3.eth.account.sign_transaction(tx, private_key)
    h = w3.eth.send_raw_transaction(signed.raw_transaction)
    receipt = w3.eth.wait_for_transaction_receipt(h)
    if receipt.status != 1:
        raise SystemExit(f"setup transaction reverted: {h.hex()}")

# 1) commit the root.
send(contract.functions.initializeState(int(global_root)))

# 2) publish all 256 leaf commitments on-chain (chunked to stay under gas limit).
int_leaves = [int(c) for c in leaves]
CHUNK = 64
for start in range(0, 256, CHUNK):
    send(contract.functions.seedCommitments(start, int_leaves[start:start + CHUNK]))
    print(f"   seeded commitments [{start}, {start + CHUNK})")

# 3) publish all 256 encrypted states on-chain (smaller chunks — bytes are large).
ECHUNK = 16
for start in range(0, 256, ECHUNK):
    send(contract.functions.seedEncryptedStates(start, enc_states[start:start + ECHUNK]))
    print(f"   seeded encrypted states [{start}, {start + ECHUNK})")

# 4) lock the setup functions for good.
send(contract.functions.finalizeSetup())

print(f" System ready (chain-only, setup locked)! Root: {global_root}")
hashd.close()
