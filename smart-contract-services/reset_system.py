# reset_system.py - chain is the sole source of truth (NO MongoDB)
#
# Seeds a fresh 256-slot tree entirely on-chain:
#   1) initializeState(root)
#   2) seedCommitments(...)      -> the 256 leaf commitments
#   3) seedEncryptedStates(...)  -> the 256 pool/empty encrypted states (carry the
#                                   secret salts). This is what replaces the old
#                                   db.accounts mirror so MongoDB can be removed.

import os, json, subprocess, secrets
from web3 import Web3
from dotenv import load_dotenv
from coincurve import PrivateKey as CCPrivateKey
import ecies

load_dotenv()
w3 = Web3(Web3.HTTPProvider(os.environ.get("WEB3_PROVIDER")))
private_key = os.environ.get("PRIVATE_KEY")
contract_address = os.environ.get("EXCHANGE_ADDRESS")
my_address = os.environ.get("MY_ADDRESS")

priv_key_bytes = bytes.fromhex(private_key.replace('0x', ''))
pool_public_key = "0x" + CCPrivateKey(priv_key_bytes).public_key.format(False).hex()

hash_proc = subprocess.Popen(["node", "hash_daemon.js"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)

def get_commitment(t_id, bal, salt, nonce):
    hash_proc.stdin.write(f"commit {t_id} {bal} {salt} {nonce}\n")
    hash_proc.stdin.flush()
    return hash_proc.stdout.readline().strip()

def hash_nodes(l, r):
    hash_proc.stdin.write(f"hash {l} {r}\n")
    hash_proc.stdin.flush()
    return hash_proc.stdout.readline().strip()

pool_balance = str(1000000000 * (10**18))
leaves = []
enc_states = []  # bytes per slot, parallel to `leaves`

print("🚀 Initializing 256 slots (chain-only, Modulo 32 Pre-allocation)...")
for acc_id in range(256):
    # Random 128-bit salt per slot. For empty slots this salt is the secret the
    # operator needs later to allocate the slot, so it must be persisted on-chain.
    r_salt = str(secrets.randbits(128))
    t_id = acc_id if acc_id < 32 else (acc_id % 32)
    bal = pool_balance if acc_id < 32 else "0"

    comm = get_commitment(t_id, bal, r_salt, 0)
    state = {"token_id": t_id, "balance": bal, "salt": r_salt, "nonce": 0}
    enc_bytes = ecies.encrypt(pool_public_key.replace("0x", ""), json.dumps(state).encode('utf-8'))

    leaves.append(comm)
    enc_states.append(enc_bytes)

# Merkle root (8 levels)
current_level = leaves
for _ in range(8):
    current_level = [hash_nodes(current_level[i], current_level[i+1]) for i in range(0, len(current_level), 2)]
global_root = current_level[0]

contract = w3.eth.contract(address=contract_address, abi=json.load(open("ZkPrivacyExchange_abi.json")))

def send(fn):
    tx = fn.build_transaction({
        "chainId": w3.eth.chain_id, "gas": 6000000, "from": my_address,
        "nonce": w3.eth.get_transaction_count(my_address)
    })
    signed = w3.eth.account.sign_transaction(tx, private_key)
    h = w3.eth.send_raw_transaction(signed.raw_transaction)
    w3.eth.wait_for_transaction_receipt(h)

# 1) Commit the root.
send(contract.functions.initializeState(int(global_root)))

# 2) Publish all 256 leaf commitments on-chain (chunked to stay under gas limit).
int_leaves = [int(c) for c in leaves]
CHUNK = 64
for start in range(0, 256, CHUNK):
    send(contract.functions.seedCommitments(start, int_leaves[start:start + CHUNK]))
    print(f"   seeded commitments [{start}, {start + CHUNK})")

# 3) Publish all 256 encrypted states on-chain (smaller chunks — bytes are large).
ECHUNK = 16
for start in range(0, 256, ECHUNK):
    send(contract.functions.seedEncryptedStates(start, enc_states[start:start + ECHUNK]))
    print(f"   seeded encrypted states [{start}, {start + ECHUNK})")

print(f"✅ System ready (chain-only)! Root: {global_root}")
hash_proc.terminate()
