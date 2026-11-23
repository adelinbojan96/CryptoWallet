#!/usr/bin/env python3
"""
Phase H positive path: the real gift flow through the running services.

  commands /api/give-gift -> smart-contract-services /api/pool/sign/ (pool signature)
                          -> zkp-calculator /generate-proof (enclave)
                          -> operator submits executePrivateTrade on chain

A fresh "user" is simulated: a BabyJubJub key that signs M_r (as the phone will) and an
ECIES key pair standing in for the contact card. No key is printed.

  python attacks/gift_e2e.py [--commands-url http://localhost:8005]

Output is mirrored to docs/evidence/gift_v2.txt.
"""
import argparse
import json
import os
import secrets
import subprocess
import sys

import ecies
import requests
from coincurve import PrivateKey
from dotenv import load_dotenv
from web3 import Web3

HERE = os.path.dirname(os.path.abspath(__file__))
SCS = os.path.dirname(HERE)
REPO = os.path.dirname(SCS)
sys.path.insert(0, SCS)
load_dotenv(os.path.join(SCS, ".env"))

from hash_client import HashDaemon  # noqa: E402

E18 = 10**18
GIFT = 500 * E18

w3 = Web3(Web3.HTTPProvider(os.environ["WEB3_PROVIDER"]))
OP_PRIV = os.environ["PRIVATE_KEY"].replace("0x", "")
with open(os.path.join(SCS, "ZkPrivacyExchange_abi.json")) as f:
    contract = w3.eth.contract(address=os.environ["EXCHANGE_ADDRESS"], abi=json.load(f))

out_path = os.path.join(REPO, "docs", "evidence", "gift_v2.txt")
os.makedirs(os.path.dirname(out_path), exist_ok=True)
_out = open(out_path, "w")


def log(*a):
    line = " ".join(str(x) for x in a)
    print(line, flush=True)
    _out.write(line + "\n")
    _out.flush()


def op_state(slot):
    blob = contract.functions.getAccountBackup(slot).call()
    try:
        return json.loads(ecies.decrypt(OP_PRIV, bytes(blob)).decode())
    except Exception:
        return None


def free_usd_slot(skip=()):
    for slot in range(32, 256, 32):  # token 0 slots
        if slot in skip:
            continue
        st = op_state(slot)
        if st and int(st.get("owner_hash", 0)) == 0 and int(st["balance"]) == 0:
            return slot, st
    raise SystemExit("no free USD slot")


def new_user():
    bjj = secrets.token_hex(32)
    ecies_key = PrivateKey()
    return {"bjj": bjj, "ecies_priv": ecies_key.secret.hex(),
            "ecies_pub": ecies_key.public_key.format(False).hex()}


def consent(user, nonce, sender_slot=0, amount=GIFT):
    r = subprocess.run(["node", "attacks/sign_as_user.js", "--key", user["bjj"], "--nonce", str(nonce),
                        "--sender", str(sender_slot), "--amount", str(amount)],
                       cwd=SCS, capture_output=True, text=True, check=True)
    j = json.loads(r.stdout)
    return j["receiver_ax"], j["receiver_ay"], j["receiver_sig"], j["owner_hash"]


def gift(url, slot, user, ax, ay, sig):
    return requests.post(f"{url}/api/give-gift", timeout=900, json={
        "account_id": slot, "public_key": user["ecies_pub"],
        "receiver_ax": ax, "receiver_ay": ay, "receiver_sig": sig})


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--commands-url", default="http://localhost:8005")
    url = ap.parse_args().commands_url
    d = HashDaemon()
    ok_all = True

    log(f"# Gift e2e (v2) -- chain {w3.eth.chain_id}, block {w3.eth.block_number}, contract {contract.address}")

    # ---------------------------------------------------------- positive path
    slot, target = free_usd_slot()
    pool = op_state(0)
    user = new_user()
    ax, ay, sig, owner_hash = consent(user, target["nonce"])
    log(f"\n== Gift 500 USD from pool slot 0 to unowned slot {slot}")
    log(f"   pool before: balance {int(pool['balance']) / E18:,.2f}, nonce {pool['nonce']}")
    root_before = contract.functions.stateRoot().call()
    r = gift(url, slot, user, ax, ay, sig)
    log(f"   HTTP {r.status_code}: {r.text[:200]}")
    if r.status_code != 200:
        log("   RESULT: GIFT FAILED")
        sys.exit(1)

    leaves = [str(x) for x in contract.functions.getAllCommitments().call()]
    leaf_ok = leaves[slot] == d.commit(0, GIFT, target["salt"], int(target["nonce"]) + 1, owner_hash)
    mine = json.loads(ecies.decrypt(user["ecies_priv"], bytes(contract.functions.getAccountBackup(slot).call())).decode())
    pool_after = op_state(0)
    pool_ok = (int(pool_after["balance"]) == int(pool["balance"]) - GIFT
               and int(pool_after["nonce"]) == int(pool["nonce"]) + 1
               and leaves[0] == d.commit(0, pool_after["balance"], pool_after["salt"], pool_after["nonce"],
                                         pool_after["owner_hash"]))
    checks = {
        "root moved": contract.functions.stateRoot().call() != root_before,
        f"slot {slot} leaf == commit(500, owner = user key)": leaf_ok,
        "user decrypts own state with contact-card key, balance 500": int(mine["balance"]) == GIFT
            and mine["owner_hash"] == owner_hash,
        "pool debited 500, nonce +1, pool leaf recomputes": pool_ok,
    }
    for k, v in checks.items():
        log(f"   {'OK ' if v else 'BAD'} {k}")
        ok_all &= v

    # ---------------------------------------------------------- negative paths
    log("\n== Negative: forged receiver consent (signed by another key) on a fresh slot")
    slot2, target2 = free_usd_slot(skip=(slot,))
    victim, thief = new_user(), new_user()
    vax, vay, _, _ = consent(victim, target2["nonce"])
    _, _, thief_sig, _ = consent(thief, target2["nonce"])
    r = gift(url, slot2, victim, vax, vay, thief_sig)
    rejected = r.status_code == 400 and "proof rejected" in r.text
    log(f"   HTTP {r.status_code}: {r.text[:200]}")
    log(f"   {'OK ' if rejected else 'BAD'} enclave refuses to prove without the receiver's own signature")
    ok_all &= rejected

    log(f"\n== Negative: second gift to the now-owned slot {slot}")
    r = gift(url, slot, user, ax, ay, sig)
    refused = r.status_code == 409
    log(f"   HTTP {r.status_code}: {r.text[:200]}")
    log(f"   {'OK ' if refused else 'BAD'} owned slot is refused")
    ok_all &= refused

    log("\n== Negative: contact-card key that is not a curve point")
    bad = dict(user, ecies_pub="04" + "11" * 64)
    r = gift(url, slot2, bad, vax, vay, thief_sig)
    log(f"   HTTP {r.status_code}: {r.text[:160]}")
    ok_all &= r.status_code == 400

    log(f"\n# RESULT: {'ALL CHECKS PASSED' if ok_all else 'SOME CHECKS FAILED'}")
    d.close()
    sys.exit(0 if ok_all else 1)


if __name__ == "__main__":
    main()
