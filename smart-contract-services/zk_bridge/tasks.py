# tasks.py
from celery import shared_task
from celery.exceptions import MaxRetriesExceededError
from pymongo import MongoClient
import os
import json
from web3 import Web3
from web3.exceptions import TimeExhausted

client = MongoClient(os.environ.get("MONGO_URI"))
db = client["CryptoWalletDB"]

w3 = Web3(Web3.HTTPProvider(os.environ.get("WEB3_PROVIDER")))
private_key = os.environ.get("PRIVATE_KEY")
my_address = os.environ.get("MY_ADDRESS")
contract_address = os.environ.get("EXCHANGE_ADDRESS")

base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
try:
    with open(os.path.join(base_dir, "ZkPrivacyExchange_abi.json"), "r") as f:
        exchange_abi = json.load(f)
except:
    with open("ZkPrivacyExchange_abi.json", "r") as f:
        exchange_abi = json.load(f)

exchange_contract = w3.eth.contract(address=contract_address, abi=exchange_abi)

_PERMANENT_ERROR_KEYWORDS = ["Revert Reason", "revert", "Root mismatch", "nullifier", "invalid proof"]


def _is_permanent_error(error: Exception) -> bool:
    msg = str(error).lower()
    return any(kw.lower() in msg for kw in _PERMANENT_ERROR_KEYWORDS)


def submit_to_blockchain_local(proof, pub_signals, enc_sender, enc_receiver):
    pA = [int(proof["pi_a"][0]), int(proof["pi_a"][1])]
    pB = [[int(proof["pi_b"][0][1]), int(proof["pi_b"][0][0])], [int(proof["pi_b"][1][1]), int(proof["pi_b"][1][0])]]
    pC = [int(proof["pi_c"][0]), int(proof["pi_c"][1])]
    pub_sigs = [int(x) for x in pub_signals]

    enc_s_bytes = bytes.fromhex(enc_sender.replace('0x', ''))
    enc_r_bytes = bytes.fromhex(enc_receiver.replace('0x', ''))

    on_chain_root = exchange_contract.functions.stateRoot().call()
    proof_old_root = int(pub_signals[7])
    if on_chain_root != proof_old_root:
        raise Exception(
            f"Permanent: Root mismatch — on-chain stateRoot={on_chain_root}, "
            f"proof old_root={proof_old_root}. "
            f"MongoDB and the blockchain have diverged (Ganache was likely reset). "
            f"Re-initialize the contract root or reset MongoDB to match."
        )

    try:
        exchange_contract.functions.executePrivateTrade(
            pA, pB, pC, pub_sigs, enc_s_bytes, enc_r_bytes
        ).call({"from": my_address})
    except Exception as e:
        print(f"\n[!!!] Contract has declined the transaction: {str(e)}\n")
        raise Exception(f"Revert Reason: {str(e)}")

    print("[DEBUG] SUCCESS! Send the transaction to blockchain...")
    tx = exchange_contract.functions.executePrivateTrade(
        pA, pB, pC, pub_sigs, enc_s_bytes, enc_r_bytes
    ).build_transaction({
        "chainId": w3.eth.chain_id,
        "gasPrice": w3.eth.gas_price,
        "gas": 3000000,
        "from": my_address,
        "nonce": w3.eth.get_transaction_count(my_address)
    })

    signed_tx = w3.eth.account.sign_transaction(tx, private_key=private_key)
    tx_receipt = w3.eth.send_raw_transaction(signed_tx.raw_transaction)

    receipt = w3.eth.wait_for_transaction_receipt(tx_receipt, timeout=90)
    if receipt.status == 0:
        raise Exception("Transaction execution failed on-chain")

    return tx_receipt.hex()


@shared_task(bind=True, max_retries=10)
def process_zk_trade_task(self, zk_data, pending_id):
    pending_tx = db.pending_transactions.find_one({"pending_id": pending_id})
    if pending_tx and pending_tx.get("status") == "success":
        return f"Already done: {pending_tx.get('tx_hash')}"

    # Merkle slot IDs are embedded in the ZK data — no relational user IDs needed
    s_slot = int(zk_data.get("sender_account_id") or zk_data.get("s_id"))
    r_slot = int(zk_data.get("receiver_account_id") or zk_data.get("r_id"))

    try:
        tx_hash = submit_to_blockchain_local(
            zk_data["proof"],
            zk_data["publicSignals"],
            zk_data["enc_sender"],
            zk_data["enc_receiver"]
        )

        db.accounts.update_one(
            {"account_id": s_slot},
            {"$set": {"commitment": str(zk_data["publicSignals"][3]), "encrypted_state": zk_data["enc_sender"], "owner_type": "user"}}
        )
        db.accounts.update_one(
            {"account_id": r_slot},
            {"$set": {"commitment": str(zk_data["publicSignals"][4]), "encrypted_state": zk_data["enc_receiver"], "owner_type": "user"}}
        )

        if "enc_pool" in zk_data:
            pool_comm = str(zk_data["publicSignals"][7]) if len(zk_data["publicSignals"]) > 7 else "0"
            db.accounts.update_one(
                {"account_id": int(zk_data.get("token_id", 0))},
                {"$set": {"commitment": pool_comm, "encrypted_state": zk_data["enc_pool"]}}
            )

        db.merkle_tree.update_one({}, {"$set": {"root": str(zk_data["publicSignals"][0])}})

        db.pending_transactions.update_one(
            {"pending_id": pending_id},
            {"$set": {"status": "success", "tx_hash": tx_hash}}
        )

        return tx_hash

    except Exception as e:
        error_str = str(e)

        if _is_permanent_error(e):
            print(f"[TASK] Permanent error for {pending_id}: {error_str}")
            db.pending_transactions.update_one(
                {"pending_id": pending_id},
                {"$set": {"status": "failed", "error": error_str}}
            )
            return

        if self.request.retries >= self.max_retries:
            print(f"[TASK] Max retries exhausted for {pending_id}: {error_str}")
            db.pending_transactions.update_one(
                {"pending_id": pending_id},
                {"$set": {"status": "failed", "error": error_str}}
            )
            return

        countdown = min(5 * (2 ** self.request.retries), 120)
        print(f"[TASK] Transient error for {pending_id} (attempt {self.request.retries + 1}/{self.max_retries}), "
              f"retrying in {countdown}s: {error_str}")
        db.pending_transactions.update_one(
            {"pending_id": pending_id},
            {"$set": {
                "status": "processing",
                "retry_count": self.request.retries + 1,
                "last_error": error_str
            }}
        )
        raise self.retry(exc=e, countdown=countdown)
