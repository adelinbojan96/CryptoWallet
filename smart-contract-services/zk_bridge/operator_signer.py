"""
Operator (liquidity pool) EdDSA signer for Circuit v2.

Pool slots 0..31 are owned by the operator's BabyJubJub key (OPERATOR_BJJ_KEY). Any
transfer where a pool slot is the sender (payout: buy, gift) or the receiver (sell) needs
the operator's signature, exactly like a user's slot needs the user's.

Access control (both are required):
  * X-Internal-Token  -- checked by InternalServiceAuthMiddleware (shared secret).
  * X-Pool-Signer-Token == POOL_SIGNER_TOKEN -- a secret of its own, given ONLY to the
    services that request pool signatures: commands today, the enclave from phase G on.
    Never the gateway: it holds the internal token, so the internal token alone must
    never be enough to sign pool payouts.

Policy (until a real pricing / atomic-swap policy exists -- TODO, phase G):
  * only pool slots 0..31, and slot i only for token i;
  * only for the pool slot's CURRENT nonce, read from chain and checked against the
    on-chain leaf, so nobody can stockpile signatures for future nonces;
  * sender role (payout): amount + fee <= POOL_SIGN_MAX_AMOUNT (default 1000 * 10^18);
  * every request is logged with role, slot, amount, fee and caller.
"""
import hmac
import json
import logging
import os

import ecies
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt

from hash_client import HashDaemon, HashDaemonError, uint

log = logging.getLogger("pool_signer")

POOL_SLOTS = 32
TREE_SLOTS = 256
TWO_128 = 1 << 128
DEFAULT_MAX_AMOUNT = 1000 * 10**18

# One client per process, started lazily on first use.
hashd = HashDaemon()


class SignRefused(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def _config():
    token = (os.environ.get("POOL_SIGNER_TOKEN") or "").strip()
    key = (os.environ.get("OPERATOR_BJJ_KEY") or "").strip()
    if len(token) < 32 or not key:
        raise SignRefused(500, "pool signer not configured")
    cap = uint(os.environ.get("POOL_SIGN_MAX_AMOUNT", str(DEFAULT_MAX_AMOUNT)), "POOL_SIGN_MAX_AMOUNT")
    return token, key, cap


def _chain_pool_state(slot):
    """(decrypted operator-encrypted state, on-chain leaf) for a pool slot."""
    from .views import exchange_contract  # lazy: keeps this module importable in tests
    blob = exchange_contract.functions.getAccountBackup(slot).call()
    leaf = str(exchange_contract.functions.commitments(slot).call())
    if not blob:
        raise SignRefused(409, "pool slot has no state on chain")
    priv = os.environ["PRIVATE_KEY"].replace("0x", "")
    try:
        state = json.loads(ecies.decrypt(priv, bytes(blob)).decode())
    except Exception:
        raise SignRefused(409, "pool slot state is not readable by the operator")
    return state, leaf


def _parse(body):
    try:
        role = body["role"]
        if role not in ("sender", "receiver"):
            raise SignRefused(400, "role must be 'sender' or 'receiver'")
        req = {k: uint(body[k], k) for k in ("slot", "tokenId", "nonce", "counterparty", "amount", "fee")}
    except KeyError as e:
        raise SignRefused(400, f"missing field {e}")
    except HashDaemonError as e:
        raise SignRefused(400, str(e))
    req["role"] = role
    if req["slot"] >= POOL_SLOTS:
        raise SignRefused(400, "only pool slots 0..31 can be signed by the operator")
    if req["tokenId"] != req["slot"]:
        raise SignRefused(400, "pool slot i only holds token i")
    if req["amount"] >= TWO_128 or req["fee"] >= TWO_128:
        raise SignRefused(400, "amount/fee out of range")
    if role == "receiver":
        if req["fee"] != 0:
            raise SignRefused(400, "fee is not part of the receiver message")
        if req["counterparty"] >= TREE_SLOTS or req["counterparty"] == req["slot"]:
            raise SignRefused(400, "counterparty must be another slot id (0..255)")
    return req


def sign_request(body, caller="?"):
    """Validate + sign. Returns the response dict or raises SignRefused."""
    _, key, cap = _config()
    req = _parse(body)
    log.warning("pool-sign request role=%s slot=%s amount=%s fee=%s caller=%s",
                req["role"], req["slot"], req["amount"], req["fee"], caller)

    if req["role"] == "sender" and req["amount"] + req["fee"] > cap:
        raise SignRefused(400, f"payout above POOL_SIGN_MAX_AMOUNT ({cap})")

    owner_hash = hashd.owner_hash(key)
    state, onchain_leaf = _chain_pool_state(req["slot"])
    leaf = hashd.commit(req["tokenId"], state["balance"], state["salt"], state["nonce"], owner_hash)
    if leaf != onchain_leaf:
        raise SignRefused(409, "pool state on chain is inconsistent; refusing to sign")
    if req["nonce"] != uint(state["nonce"], "nonce"):
        raise SignRefused(409, f"stale or future nonce; current pool nonce is {state['nonce']}")
    if req["role"] == "sender" and req["amount"] + req["fee"] > uint(state["balance"], "balance"):
        raise SignRefused(400, "pool balance too low")

    if req["role"] == "sender":
        # M_s = Poseidon(tokenId, senderNonce, receiverOwnerHash, amount, fee)
        msg = hashd.poseidon(req["tokenId"], req["nonce"], req["counterparty"], req["amount"], req["fee"])
    else:
        # M_r = Poseidon(tokenId, receiverNonce, senderId, amount)
        msg = hashd.poseidon(req["tokenId"], req["nonce"], req["counterparty"], req["amount"])

    ax, ay = hashd.pubkey(key)
    r8x, r8y, s = hashd.sign(key, msg)
    log.warning("pool-sign SIGNED role=%s slot=%s nonce=%s amount=%s caller=%s",
                req["role"], req["slot"], req["nonce"], req["amount"], caller)
    return {"status": "success", "Ax": ax, "Ay": ay, "R8x": r8x, "R8y": r8y, "S": s,
            "owner_hash": owner_hash}


@csrf_exempt
def pool_sign(request):
    if request.method != "POST":
        return JsonResponse({"error": "POST required"}, status=405)
    try:
        token, _, _ = _config()
        given = request.headers.get("X-Pool-Signer-Token", "")
        if not given or not hmac.compare_digest(given.encode(), token.encode()):
            return JsonResponse({"error": "forbidden"}, status=403)
        try:
            body = json.loads(request.body)
        except ValueError:
            return JsonResponse({"error": "invalid JSON"}, status=400)
        if not isinstance(body, dict):
            return JsonResponse({"error": "invalid JSON"}, status=400)
        return JsonResponse(sign_request(body, caller=request.META.get("REMOTE_ADDR", "?")))
    except SignRefused as e:
        return JsonResponse({"error": str(e)}, status=e.status)
    except Exception:
        log.exception("pool-sign failed")
        return JsonResponse({"error": "signing failed"}, status=500)
