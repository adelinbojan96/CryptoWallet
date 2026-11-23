#!/usr/bin/env python3
"""
Attack harness for the ZK exchange (Circuit v2 plan, phase H).

  python attacks/run_attacks.py --label v2

The v1 baseline (phase A) was produced by the version of this script in commit 5063235,
against the v1 circuit; its output is docs/evidence/attacks_v1.txt.

Threat model: the attacker already holds the full witness (balance, salt, nonce) of the
slots involved -- what the prover, the enclave or a counterparty holds. We obtain those
witnesses by decrypting operator-encrypted states with PRIVATE_KEY; that only stands in
for "someone who has the witness". "Attacker" transactions come from an unlocked Ganache
account that is NOT the operator.

Output is mirrored to docs/evidence/attacks_<label>.txt.
WARNING: the control case sends a real transaction to the dev chain configured in .env.
"""
import argparse
import json
import os
import secrets
import subprocess
import sys
import tempfile

import ecies
from coincurve import PrivateKey as CCPrivateKey
from dotenv import load_dotenv
from web3 import Web3

HERE = os.path.dirname(os.path.abspath(__file__))
SCS = os.path.dirname(HERE)
REPO = os.path.dirname(SCS)
sys.path.insert(0, SCS)
load_dotenv(os.path.join(SCS, ".env"))

from hash_client import HashDaemon, MerkleTree  # noqa: E402

P = 21888242871839275222246405745257275088548364400416034343698204186575808495617
E18 = 10**18

# ---------------------------------------------------------------- output

class Tee:
    def __init__(self, path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        self.f = open(path, "w")

    def __call__(self, *args):
        line = " ".join(str(a) for a in args)
        print(line, flush=True)
        self.f.write(line + "\n")
        self.f.flush()

log = print

# ---------------------------------------------------------------- chain

w3 = Web3(Web3.HTTPProvider(os.environ["WEB3_PROVIDER"]))
OPERATOR = Web3.to_checksum_address(os.environ["MY_ADDRESS"])
OP_PRIV = os.environ["PRIVATE_KEY"].replace("0x", "")
POOL_PUB = CCPrivateKey(bytes.fromhex(OP_PRIV)).public_key.format(False).hex()
with open(os.path.join(SCS, "ZkPrivacyExchange_abi.json")) as f:
    contract = w3.eth.contract(address=os.environ["EXCHANGE_ADDRESS"], abi=json.load(f))


def attacker_account():
    for a in w3.eth.accounts:
        if a.lower() != OPERATOR.lower():
            return a
    raise RuntimeError("no unlocked non-operator account on this chain")


def leaves_now():
    return [str(c) for c in contract.functions.getAllCommitments().call()]


def read_state(slot):
    """Operator-encrypted slot state, or None if it is encrypted to someone else."""
    blob = contract.functions.getAccountBackup(slot).call()
    if not blob:
        return None
    try:
        return json.loads(ecies.decrypt(OP_PRIV, bytes(blob)).decode())
    except Exception:
        return None


def enc_state(token, bal, salt, nonce, owner):
    st = {"token_id": token, "balance": str(bal), "salt": str(salt), "nonce": int(nonce),
          "owner_hash": str(owner)}
    return ecies.encrypt(POOL_PUB, json.dumps(st).encode())


def find_empty_slot(token):
    for slot in range(32, 256):
        if slot % 32 != token:
            continue
        st = read_state(slot)
        if st and int(st["balance"]) == 0 and int(st.get("owner_hash", 0)) == 0:
            return slot, st
    raise RuntimeError(f"no operator-readable unowned slot for token {token}")

# ---------------------------------------------------------------- proving

def prove(zk_input):
    with tempfile.TemporaryDirectory() as tmp:
        inp, wtns = os.path.join(tmp, "in.json"), os.path.join(tmp, "w.wtns")
        pf, pub = os.path.join(tmp, "p.json"), os.path.join(tmp, "pub.json")
        with open(inp, "w") as f:
            json.dump(zk_input, f)
        r = subprocess.run(["node", "trade_js/generate_witness.js", "trade_js/trade.wasm", inp, wtns],
                           cwd=SCS, capture_output=True, text=True)
        if r.returncode != 0:
            err = (r.stderr or r.stdout).strip().splitlines()
            # the circuit error trace lists the innermost template first, Trade_* last
            where = [l.strip() for l in err if "Error in template" in l]
            return None, None, "witness generation failed: " + (" <- ".join(where) or "?")
        r = subprocess.run(["snarkjs", "groth16", "prove", "trade_final.zkey", wtns, pf, pub],
                           cwd=SCS, capture_output=True, text=True)
        if r.returncode != 0:
            return None, None, f"prove failed: {r.stderr.strip()[-300:]}"
        with open(pf) as f1, open(pub) as f2:
            return json.load(f1), json.load(f2), None


def submit(proof, pub, enc_s, enc_r, sender):
    fn = contract.functions.executePrivateTrade(
        [int(proof["pi_a"][0]), int(proof["pi_a"][1])],
        [[int(proof["pi_b"][0][1]), int(proof["pi_b"][0][0])],
         [int(proof["pi_b"][1][1]), int(proof["pi_b"][1][0])]],
        [int(proof["pi_c"][0]), int(proof["pi_c"][1])],
        [int(x) for x in pub], enc_s, enc_r)
    try:
        fn.call({"from": sender})
    except Exception as e:
        return None, f"reverted: {e}"
    if sender.lower() == OPERATOR.lower():
        tx = fn.build_transaction({"from": sender, "gas": 3_000_000, "chainId": w3.eth.chain_id,
                                   "nonce": w3.eth.get_transaction_count(sender)})
        h = w3.eth.send_raw_transaction(w3.eth.account.sign_transaction(tx, OP_PRIV).raw_transaction)
    else:
        h = fn.transact({"from": sender, "gas": 3_000_000})
    rc = w3.eth.wait_for_transaction_receipt(h)
    return rc, None if rc.status == 1 else "mined with status 0"

# ---------------------------------------------------------------- witness building

def v2_fields(d, token, s_slot, s_nonce, s_key, r_nonce, r_key, amount, fee,
              s_sign_key=None, r_sign_key=None):
    """Keys are BJJ private keys (hex). *_sign_key overrides who actually signs."""
    sAx, sAy = d.pubkey(s_key)
    rAx, rAy = d.pubkey(r_key)
    sH, rH = d.poseidon(sAx, sAy), d.poseidon(rAx, rAy)
    m_s = d.poseidon(token, s_nonce, rH, amount % P, fee % P)
    m_r = d.poseidon(token, r_nonce, s_slot, amount % P)
    sR8x, sR8y, sS = d.sign(s_sign_key or s_key, m_s)
    rR8x, rR8y, rS = d.sign(r_sign_key or r_key, m_r)
    return {"sH": sH, "rH": rH, "fields": {
        "senderAx": sAx, "senderAy": sAy, "senderR8x": sR8x, "senderR8y": sR8y, "senderS": sS,
        "receiverAx": rAx, "receiverAy": rAy, "receiverR8x": rR8x, "receiverR8y": rR8y, "receiverS": rS}}


def build_input(d, leaves, token, s_slot, s, r_slot, r, amount, fee, v2):
    """s / r: dicts with balance, salt, nonce, owner_hash. Raw (field-reduced) witness, no
    validation: this is the attacker's own tooling, not the enclave."""
    tree = MerkleTree(d, leaves)
    old_root = tree.root
    s_path, s_idx = tree.proof(s_slot)
    new_s_bal = (int(s["balance"]) - amount - fee) % P
    if new_s_bal < 2**128:
        tree.update(s_slot, d.commit(token, new_s_bal, s["salt"], int(s["nonce"]) + 1, v2["sH"]))
    # else: the daemon refuses an out-of-range balance; the circuit will reject the witness
    # anyway, so the receiver path from the unmodified tree is good enough to show that
    r_path, r_idx = tree.proof(r_slot)
    inp = {
        "tokenId": str(token), "amount": str(amount % P), "fee": str(fee % P), "oldRoot": old_root,
        "senderBalance": str(s["balance"]), "senderSalt": str(s["salt"]), "senderNonce": str(s["nonce"]),
        "senderPathElements": s_path, "senderPathIndices": s_idx,
        "receiverBalance": str(r["balance"]), "receiverSalt": str(r["salt"]), "receiverNonce": str(r["nonce"]),
        "receiverPathElements": r_path, "receiverPathIndices": r_idx,
        "receiverOldOwnerHash": str(int(r.get("owner_hash", 0))),
    }
    inp.update({k: str(v) for k, v in v2["fields"].items()})
    return inp

# ---------------------------------------------------------------- scenarios

def run_v2(d, attacker):
    token, amt = 0, 1000 * E18
    op_key = os.environ.get("OPERATOR_BJJ_KEY", "").replace("0x", "")
    if not op_key:
        sys.exit("OPERATOR_BJJ_KEY missing from smart-contract-services/.env")
    user_key = secrets.token_hex(32)       # the legitimate receiver (a phone)
    thief_key = secrets.token_hex(32)      # attacker's own key
    pool = read_state(0)
    r_slot, empty = find_empty_slot(token)
    leaves = leaves_now()
    log(f"   pool slot 0 balance {int(pool['balance']) / E18:,.2f}, receiver slot {r_slot} (unowned)")

    def attempt(title, amount, fee, submit_from=None, **sig_overrides):
        log(f"\n== {title}")
        v2 = v2_fields(d, token, 0, pool["nonce"], op_key, empty["nonce"], user_key,
                       amount, fee, **sig_overrides)
        proof, pub, err = prove(build_input(d, leaves, token, 0, pool, r_slot, empty, amount, fee, v2))
        if err:
            log("   RESULT: ATTACK FAILED --", err); return
        if submit_from is None:
            log("   RESULT: proof produced (unexpected for an attack)"); return
        log(f"   proof produced; submitting from {submit_from} (operator is {OPERATOR})")
        rc, err = submit(proof, pub, b"\x00", b"\x00", submit_from)
        if err:
            log(f"   RESULT: ATTACK FAILED -- {err}")
        else:
            log(f"   RESULT: ATTACK SUCCEEDED -- tx {rc.transactionHash.hex()}")

    attempt("Attack 1: valid, fully signed proof submitted from a foreign account", amt, 0,
            submit_from=attacker)
    attempt("Attack 2: field-negative amount (amount = p - k, fee = k), all signatures valid",
            P - 250 * E18, 250 * E18)
    attempt("Attack 3a: full witness of the pool slot, attacker signs as sender with own key", amt, 0,
            s_sign_key=thief_key)
    attempt("Attack 3b: full witness, receiver consent forged by attacker", amt, 0,
            r_sign_key=thief_key)

    log("\n== Control: same legitimate transfer, submitted by the operator")
    v2 = v2_fields(d, token, 0, pool["nonce"], op_key, empty["nonce"], user_key, amt, 0)
    proof, pub, err = prove(build_input(d, leaves, token, 0, pool, r_slot, empty, amt, 0, v2))
    if err:
        log("   RESULT: control FAILED --", err); return
    new_pool = int(pool["balance"]) - amt
    rc, err = submit(proof, pub,
                     enc_state(token, new_pool, pool["salt"], int(pool["nonce"]) + 1, v2["sH"]),
                     enc_state(token, amt, empty["salt"], int(empty["nonce"]) + 1, v2["rH"]), OPERATOR)
    if err:
        log("   RESULT: control FAILED --", err); return
    ok = leaves_now()[r_slot] == d.commit(token, amt, empty["salt"], int(empty["nonce"]) + 1, v2["rH"])
    log(f"   RESULT: control OK -- tx {rc.transactionHash.hex()}; slot {r_slot} now owned by the user key: {ok}")


def main():
    global log
    ap = argparse.ArgumentParser()
    ap.add_argument("--label", choices=["v2"], required=True)
    args = ap.parse_args()
    log = Tee(os.path.join(REPO, "docs", "evidence", f"attacks_{args.label}.txt"))
    if not w3.is_connected():
        sys.exit("chain not reachable")
    attacker = attacker_account()
    log(f"# Attack run '{args.label}' -- chain {w3.eth.chain_id}, block {w3.eth.block_number}")
    log(f"# contract {contract.address}, stateRoot {contract.functions.stateRoot().call()}, "
        f"setupDone {contract.functions.setupDone().call()}")
    d = HashDaemon()
    try:
        run_v2(d, attacker)
    finally:
        d.close()
        log(f"\n# final stateRoot {contract.functions.stateRoot().call()}")


if __name__ == "__main__":
    main()
