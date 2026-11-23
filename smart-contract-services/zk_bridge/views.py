import secrets
import os
import json
import atexit
import traceback
import uuid
import requests
import redis
import pika
import psycopg2
import ecies
import time
import redis.exceptions

from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from dotenv import load_dotenv
from web3 import Web3
from decimal import Decimal
from coincurve import PrivateKey as CCPrivateKey
from eth_account.messages import encode_defunct
from .tasks import process_zk_trade_task
from hash_client import HashDaemon, MerkleTree

load_dotenv()

PENDING_TX_TTL = 24 * 3600

# signals from zkp
NEW_ROOT_IDX = 0
S_COMM_IDX = 3
R_COMM_IDX = 4
NULLIFIER_IDX = 5
TOKEN_ID_IDX = 6
OLD_ROOT_IDX = 7

w3 = Web3(Web3.HTTPProvider(os.environ.get("WEB3_PROVIDER")))
private_key = os.environ.get("PRIVATE_KEY")
my_address = os.environ.get("MY_ADDRESS")
contract_address = os.environ.get("EXCHANGE_ADDRESS")

r = redis.Redis(host=os.getenv("REDIS_HOST", "localhost"), port=6379, db=0, decode_responses=True)

priv_key_bytes = bytes.fromhex(private_key.replace('0x', ''))
pool_public_key = "0x" + CCPrivateKey(priv_key_bytes).public_key.format(False).hex()

base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
try:
    with open(os.path.join(base_dir, "ZkPrivacyExchange_abi.json"), "r") as f:
        exchange_abi = json.load(f)
except:
    with open("ZkPrivacyExchange_abi.json", "r") as f:
        exchange_abi = json.load(f)

exchange_contract = w3.eth.contract(address=contract_address, abi=exchange_abi)

# Strict hash-daemon client (Circuit v2). One per process, started lazily on first use,
# so it is never shared across the Celery fork.
hashd = HashDaemon()
atexit.register(hashd.close)


def get_leaves_from_chain():
    raw = exchange_contract.functions.getAllCommitments().call()
    return [str(c) for c in raw]


def get_account_state_hex(acc_id):
    b = exchange_contract.functions.getAccountBackup(int(acc_id)).call()
    if not b:
        return ""
    h = b.hex()
    return h[2:] if h.startswith("0x") else h


def is_unowned(state):
    """v2: a slot is free only while its ownerHash is 0. A user's slot stays theirs even at
    balance 0, so balance alone must never be used to hand a slot to someone else."""
    try:
        return int(state.get("owner_hash", 0)) == 0 and int(state.get("balance", 1)) == 0
    except (TypeError, ValueError):
        return False


def find_first_empty_pool_slot(token_id):
    priv_key_hex = os.environ.get("PRIVATE_KEY").replace('0x', '')
    for acc_id in range(32, 256):
        if r.sismember("user_owned_slots", acc_id):
            continue
        enc = get_account_state_hex(acc_id)
        if not enc:
            continue  # every slot is seeded in v2; an empty backup is not a usable slot
        try:
            dec = json.loads(ecies.decrypt(priv_key_hex, bytes.fromhex(enc)).decode('utf-8'))
        except Exception:
            continue
        if is_unowned(dec) and int(dec.get("token_id", -1)) == token_id:
            return acc_id, dec.get("salt", "0"), dec.get("nonce", 0)
    return None, "0", 0


@csrf_exempt
def get_pool_status(request):
    try:
        token_id = int(request.GET.get('token_id', 0))

        pool_enc = get_account_state_hex(token_id)
        if not pool_enc:
            return JsonResponse({"status": "error", "message": f"Pool account for token {token_id} not found."}, status=404)

        first_empty_id, first_empty_salt, first_empty_nonce = find_first_empty_pool_slot(token_id)
        if first_empty_id is None:
            return JsonResponse({"status": "error", "message": "There aren't any other free slots for this coin!"}, status=400)

        leaves = get_leaves_from_chain()

        return JsonResponse({
            "status": "success",
            "pool_account_id": token_id,
            "token_id": token_id,
            "encrypted_state": pool_enc,
            "leaves": leaves,
            "first_empty_id": first_empty_id,
            "first_empty_salt": first_empty_salt,
            "first_empty_nonce": first_empty_nonce
        })
    except Exception as e:
        traceback.print_exc()
        return JsonResponse({"status": "error", "message": str(e)}, status=500)

@csrf_exempt
def initiate_transfer(request):
    if request.method != "POST":
        return JsonResponse({"error": "POST required"}, status=400)
    try:
        data = json.loads(request.body)

        signed_message = data.get("signed_message")
        user_signature = data.get("signature")
        claimed_address = data.get("sender_address")

        if not signed_message or not user_signature:
             return JsonResponse({"status": "error", "message": "Missing signature!"}, status=400)

        recovered_address = w3.eth.account.recover_message(encode_defunct(text=signed_message), signature=user_signature)
        if recovered_address.lower() != claimed_address.lower():
            return JsonResponse({"status": "error", "message": "Invalid signature! Spam detected."}, status=403)

        try:
            msg_timestamp = int(signed_message.split(':')[-1])
            server_time = int(time.time() * 1000)
            diff = abs(server_time - msg_timestamp)

            if diff > 180000:
                return JsonResponse({"status": "error", "message": "Signature expired!"}, status=403)
            if r.exists(f"used_notif_sig:{user_signature}"):
                return JsonResponse({"status": "error", "message": "Notification already sent!"}, status=403)
        except:
            return JsonResponse({"status": "error", "message": "Invalid format!"}, status=400)

        r.setex(f"used_notif_sig:{user_signature}", 120, "1")

        pending_id = str(uuid.uuid4())

        return JsonResponse({"status": "success", "pending_id": pending_id})

    except Exception as e:
        return JsonResponse({"status": "error", "message": str(e)}, status=500)

@csrf_exempt
def accept_transfer(request):
    if request.method != "POST":
        return JsonResponse({"error": "POST required"}, status=400)

    try:
        body = json.loads(request.body)
        zk_data = body.get("data", body)
        r_id = int(zk_data["receiver_account_id"])
        s_id = int(zk_data["sender_account_id"])

        pending_id = body.get("pending_id", str(uuid.uuid4()))

        signed_message = body.get("signed_message")
        user_signature = body.get("signature")
        claimed_address = body.get("wallet_address")

        if not signed_message or not user_signature:
             return JsonResponse({"status": "error", "message": "Missing signature for P2P acceptance!"}, status=400)

        message_hash = encode_defunct(text=signed_message)
        recovered_address = w3.eth.account.recover_message(message_hash, signature=user_signature)

        if recovered_address.lower() != claimed_address.lower():
            return JsonResponse({"status": "error", "message": "Invalid signature! Hacker detected."}, status=403)

        try:
            msg_timestamp = int(signed_message.split(':')[-1])
            server_time = int(time.time() * 1000)
            diff = abs(server_time - msg_timestamp)

            if diff > 180000:
                return JsonResponse({"status": "error", "message": "Signature expired! Request a new one."}, status=403)
        except Exception:
            return JsonResponse({"status": "error", "message": "Invalid signed message format! Expected timestamp."}, status=400)

        try:
            with r.lock("zk_global_tx_lock", timeout=30, blocking_timeout=15):
                if r.exists(f"used_sig:{user_signature}"):
                    return JsonResponse({"status": "error", "message": "Replay attack detected! Signature already used."}, status=403)

                if not (0 <= r_id < 256):
                    return JsonResponse({"status": "error", "message": "Receiver slot out of range!"}, status=404)

                on_chain_root = str(exchange_contract.functions.stateRoot().call())
                if on_chain_root != str(zk_data["publicSignals"][OLD_ROOT_IDX]):
                    return JsonResponse({"status": "error", "message": "Transaction declined: Root has changed. Regenerate proof!"}, status=400)

                r.hset(f"pending_tx:{pending_id}", mapping={"status": "processing"})
                r.expire(f"pending_tx:{pending_id}", PENDING_TX_TTL)

                print(f"[GATEWAY] Dispatching P2P Accept to Celery (operator relays gas)... Pending ID: {pending_id}")

                process_zk_trade_task.delay(zk_data, pending_id)

                r.setex(f"used_sig:{user_signature}", 120, "1")

                return JsonResponse({
                    "status": "processing",
                    "pending_id": pending_id,
                    "message": "P2P acceptance queued for blockchain execution."
                })

        except redis.exceptions.LockError:
            return JsonResponse({"status": "error", "message": "Network is busy. Please try again in a few seconds."}, status=503)

    except Exception as e:
        traceback.print_exc()
        return JsonResponse({"status": "error", "message": str(e)}, status=500)

@csrf_exempt
def execute_zk_trade(request):
    if request.method != "POST":
        return JsonResponse({"error": "POST required"}, status=400)
    try:
        body = json.loads(request.body)
        zk_data = body.get("data", body)
        s_id = int(zk_data["s_id"])
        r_id = int(zk_data["r_id"])
        pending_id = body.get("pending_id", str(uuid.uuid4()))

        print(f"\n[GATEWAY-DEBUG] INITIATING TRADE: Sender {s_id} -> Receiver {r_id} | Pending ID: {pending_id}", flush=True)

        signed_message = body.get("signed_message")
        user_signature = body.get("signature")
        claimed_address = body.get("wallet_address")

        message_hash = encode_defunct(text=signed_message)
        recovered_address = w3.eth.account.recover_message(message_hash, signature=user_signature)

        if recovered_address.lower() != claimed_address.lower():
            print(f"[GATEWAY-DEBUG] Invalid signature!", flush=True)
            return JsonResponse({"status": "error", "message": "Invalid signature!"}, status=403)

        try:
            with r.lock("zk_global_tx_lock", timeout=30, blocking_timeout=15):

                if r.exists(f"used_sig:{user_signature}"):
                    return JsonResponse({"status": "error", "message": "Transaction already processed!"}, status=403)

                msg_timestamp = int(signed_message.split(':')[-1])
                server_time = int(time.time() * 1000)
                if abs(server_time - msg_timestamp) > 180000:
                    return JsonResponse({"status": "error", "message": "Signature expired!"}, status=403)

                on_chain_root = str(exchange_contract.functions.stateRoot().call())
                proof_old_root = str(zk_data["publicSignals"][OLD_ROOT_IDX])

                if on_chain_root != proof_old_root:
                    return JsonResponse({"status": "error", "message": "Root has changed. Regenerate proof!"}, status=400)

                r.hset(f"pending_tx:{pending_id}", mapping={"status": "processing"})
                r.expire(f"pending_tx:{pending_id}", PENDING_TX_TTL)

                print(f"[GATEWAY-DEBUG] Dispatching to Celery (operator relays gas)...", flush=True)

                process_zk_trade_task.delay(zk_data, pending_id)

                r.setex(f"used_sig:{user_signature}", 120, "1")

                return JsonResponse({
                    "status": "processing",
                    "pending_id": pending_id,
                    "message": "Transaction queued for blockchain mining."
                })

        except redis.exceptions.LockError:
            return JsonResponse({"status": "error", "message": "Network is busy. Please try again."}, status=503)

    except Exception as e:
        print(f"[GATEWAY-DEBUG] CRITICAL ERROR: {str(e)}", flush=True)
        traceback.print_exc()
        return JsonResponse({"status": "error", "message": str(e)}, status=500)

@csrf_exempt
def check_tx_status(request, pending_id):

    if request.method != "GET":
        return JsonResponse({"error": "GET required"}, status=400)

    tx = r.hgetall(f"pending_tx:{pending_id}")
    if not tx:
        return JsonResponse({"status": "error", "message": "Transaction not found or already deleted."}, status=404)

    return JsonResponse({
        "status": tx.get("status"),
        "tx_hash": tx.get("tx_hash", None),
        "error": tx.get("error", None)
    })

@csrf_exempt
def get_merkle_leaves(request):
    if request.method != "GET":
        return JsonResponse({"error": "GET required"}, status=400)
    try:
        leaves = get_leaves_from_chain()
        return JsonResponse({"status": "success", "leaves": leaves})
    except Exception as e:
        traceback.print_exc()
        return JsonResponse({"status": "error", "message": str(e)}, status=500)

@csrf_exempt
def get_transfer_proofs(request):
    data = json.loads(request.body)
    s_idx = int(data.get('sender_account_id', 0))
    r_idx = int(data.get('receiver_account_id', 0))

    tree = MerkleTree(hashd, get_leaves_from_chain())  # built once per request

    s_proof, s_indices = tree.proof(s_idx)
    r_proof, r_indices = tree.proof(r_idx)
    old_root = tree.root

    return JsonResponse({
        "oldRoot": str(old_root),
        "senderProof": [str(x) for x in s_proof],
        "senderIndices": [str(x) for x in s_indices],
        "receiverProof": [str(x) for x in r_proof],
        "receiverIndices": [str(x) for x in r_indices]
    })

@csrf_exempt
def sync_accounts(request):
    if request.method != "GET":
        return JsonResponse({"error": "GET required"}, status=400)
    try:
        last_id = int(request.GET.get('last_id', -1))

        updates = []
        for acc_id in range(max(last_id + 1, 0), 256):
            backup = exchange_contract.functions.getAccountBackup(acc_id).call()
            if not backup:
                continue
            enc_hex = backup.hex()
            if enc_hex.startswith("0x"):
                enc_hex = enc_hex[2:]
            updates.append({"account_id": acc_id, "encrypted_state": enc_hex})

        return JsonResponse({
            "status": "success",
            "updates": updates,
            "has_more": False
        })
    except Exception as e:
        traceback.print_exc()
        return JsonResponse({"status": "error", "message": str(e)}, status=500)

@csrf_exempt
def zk_register_empty(request):
    try:
        priv_key_hex = os.environ.get("PRIVATE_KEY").replace('0x', '')
        for acc_id in range(32, 256):
            if r.sismember("user_owned_slots", acc_id):
                continue
            enc = get_account_state_hex(acc_id)
            if not enc:
                continue
            try:
                dec = json.loads(ecies.decrypt(priv_key_hex, bytes.fromhex(enc)).decode('utf-8'))
            except Exception:
                continue
            if is_unowned(dec):
                return JsonResponse({"status": "success", "account_id": acc_id})

        return JsonResponse({"status": "error", "message": "No slots left in the tree"}, status=400)
    except Exception as e:
        return JsonResponse({"status": "error", "message": str(e)}, status=500)

@csrf_exempt
def decommission_user_leaves(request):
    if request.method != "POST":
        return JsonResponse({"error": "POST required"}, status=400)
    # Circuit v2: a slot's ownerHash can never change once claimed, so leaves cannot be
    # handed back to the pool. The old response claimed success without doing anything.
    return JsonResponse({
        "status": "error",
        "message": "Decommissioning is not supported: in v2 a claimed slot stays owned by its key.",
    }, status=410)


@csrf_exempt
def debug_root_status(request):
    if request.method != "GET":
        return JsonResponse({"error": "GET required"}, status=400)
    try:
        on_chain_root = exchange_contract.functions.stateRoot().call()
        return JsonResponse({
            "on_chain_root": str(on_chain_root),
            "in_sync": True,
        })
    except Exception as e:
        return JsonResponse({"error": str(e)}, status=500)


@csrf_exempt
def resync_root_from_chain(request):
    if request.method != "POST":
        return JsonResponse({"error": "POST required"}, status=400)
    try:
        on_chain_root = exchange_contract.functions.stateRoot().call()
        return JsonResponse({
            "status": "success",
            "new_root": str(on_chain_root),
            "message": "No-op: chain is the source of truth (MongoDB removed).",
        })
    except Exception as e:
        return JsonResponse({"error": str(e)}, status=500)
