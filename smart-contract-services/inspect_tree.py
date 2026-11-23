

import os, sys, json
from dotenv import load_dotenv
from web3 import Web3
import ecies

load_dotenv()
w3 = Web3(Web3.HTTPProvider(os.environ["WEB3_PROVIDER"]))
addr = Web3.to_checksum_address(os.environ["EXCHANGE_ADDRESS"])
priv = os.environ["PRIVATE_KEY"].replace("0x", "")

base = os.path.dirname(os.path.abspath(__file__))
abi = json.load(open(os.path.join(base, "ZkPrivacyExchange_abi.json")))
c = w3.eth.contract(address=addr, abi=abi)


def short(n):
    s = str(n)
    return s if len(s) <= 18 else f"{s[:10]}…{s[-6:]}"


def decode_state(enc_hex):
    if not enc_hex:
        return None, "empty"
    try:
        d = json.loads(ecies.decrypt(priv, bytes.fromhex(enc_hex)).decode())
        return d, "pool"
    except Exception:
        return None, "user"  # cannot decrypt with pool key => belongs to a user


def slot_row(i, comm):
    b = c.functions.getAccountBackup(i).call()
    enc = b.hex()
    enc = enc[2:] if enc.startswith("0x") else enc
    d, owner = decode_state(enc)
    token = d["token_id"] if d else ""
    bal = (int(d["balance"]) / 1e18) if d else ""
    return {
        "acc": i, "owner": owner, "token": token, "balance": bal,
        "commitment": comm, "enc_len": len(enc) // 2, "enc_head": enc[:16],
    }


def main():
    args = sys.argv[1:]
    leaves = c.functions.getAllCommitments().call()
    print(f"root           : {c.functions.stateRoot().call()}")
    print(f"contract       : {addr}")
    print(f"leaves on-chain: {len(leaves)}\n")

    if "--slot" in args:
        i = int(args[args.index("--slot") + 1])
        r = slot_row(i, leaves[i])
        print(f"account_id     : {r['acc']}")
        print(f"owner          : {r['owner']}")
        print(f"token_id       : {r['token']}")
        print(f"balance        : {r['balance']}")
        print(f"commitment     : {r['commitment']}")
        print(f"encrypted_state: {r['enc_len']} bytes ({r['enc_head']}…)")
        return

    occupied_only = "--occupied" in args
    hdr = f"{'acc':>3} | {'owner':<5} | {'tok':>3} | {'balance':>16} | {'commitment':<18} | {'enc(bytes)':>10}"
    print(hdr); print("-" * len(hdr))
    shown = 0
    for i, comm in enumerate(leaves):
        r = slot_row(i, comm)
        if occupied_only and not (r["owner"] == "user" or (isinstance(r["balance"], float) and r["balance"] > 0)):
            continue
        bal = f"{r['balance']:.4f}" if isinstance(r["balance"], float) else ""
        print(f"{r['acc']:>3} | {r['owner']:<5} | {str(r['token']):>3} | {bal:>16} | {short(r['commitment']):<18} | {r['enc_len']:>10}")
        shown += 1
    print(f"\n{shown} slot(s) shown.")


if __name__ == "__main__":
    main()
