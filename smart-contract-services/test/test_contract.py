"""
End-to-end contract test on an in-memory EVM (no Ganache): real v2 Groth16 proof against
the generated Verifier.sol, plus the setup lock and operator-only submission.

Needs: py-solc-x (solc 0.8.0), eth-tester[py-evm], node + snarkjs on PATH.
Run from smart-contract-services/:  python test/test_contract.py -v
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

from solcx import compile_standard, install_solc
from web3 import EthereumTesterProvider, Web3

SCS = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, SCS)
from hash_client import HashDaemon, MerkleTree  # noqa: E402

E18 = 10**18
OP_KEY = "01" * 32
USER_KEY = "02" * 32
POOL = {"balance": 10**9 * E18, "salt": 1111, "nonce": 0}
EMPTY = {"balance": 0, "salt": 3232, "nonce": 0}
R_SLOT = 32
AMOUNT = 500 * E18


def compile_contracts():
    install_solc("0.8.0")
    src = {}
    for n in ["Verifier.sol", "ZkPrivacyExchange.sol"]:
        with open(os.path.join(SCS, n)) as f:
            src[n] = {"content": f.read()}
    out = compile_standard({"language": "Solidity", "sources": src, "settings": {
        "optimizer": {"enabled": True, "runs": 200},
        "outputSelection": {"*": {"*": ["abi", "evm.bytecode"]}}}}, solc_version="0.8.0")
    v = out["contracts"]["Verifier.sol"]["Groth16Verifier"]
    e = out["contracts"]["ZkPrivacyExchange.sol"]["ZkPrivacyExchange"]
    return v, e


def prove(zk_input):
    with tempfile.TemporaryDirectory() as tmp:
        inp, wtns = os.path.join(tmp, "in.json"), os.path.join(tmp, "w.wtns")
        pf, pub = os.path.join(tmp, "p.json"), os.path.join(tmp, "pub.json")
        with open(inp, "w") as f:
            json.dump(zk_input, f)
        subprocess.run(["node", "trade_js/generate_witness.js", "trade_js/trade.wasm", inp, wtns],
                       cwd=SCS, check=True, capture_output=True)
        subprocess.run(["snarkjs", "groth16", "prove", "trade_final.zkey", wtns, pf, pub],
                       cwd=SCS, check=True, capture_output=True)
        with open(pf) as a, open(pub) as b:
            return json.load(a), json.load(b)


def call_args(proof, pub):
    return ([int(proof["pi_a"][0]), int(proof["pi_a"][1])],
            [[int(proof["pi_b"][0][1]), int(proof["pi_b"][0][0])],
             [int(proof["pi_b"][1][1]), int(proof["pi_b"][1][0])]],
            [int(proof["pi_c"][0]), int(proof["pi_c"][1])],
            [int(x) for x in pub], b"\x01", b"\x02")


class ContractV2Test(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.d = HashDaemon()
        cls.w3 = Web3(EthereumTesterProvider())
        cls.owner, cls.other = cls.w3.eth.accounts[0], cls.w3.eth.accounts[1]
        v, e = compile_contracts()
        V = cls.w3.eth.contract(abi=v["abi"], bytecode=v["evm"]["bytecode"]["object"])
        vaddr = cls.w3.eth.wait_for_transaction_receipt(V.constructor().transact({"from": cls.owner})).contractAddress
        E = cls.w3.eth.contract(abi=e["abi"], bytecode=e["evm"]["bytecode"]["object"])
        eaddr = cls.w3.eth.wait_for_transaction_receipt(E.constructor(vaddr).transact({"from": cls.owner})).contractAddress
        cls.c = cls.w3.eth.contract(address=eaddr, abi=e["abi"])

        d = cls.d
        cls.op_hash = d.owner_hash(OP_KEY)
        leaves = ["0"] * 256
        leaves[0] = d.commit(0, POOL["balance"], POOL["salt"], POOL["nonce"], cls.op_hash)
        leaves[R_SLOT] = d.commit(0, EMPTY["balance"], EMPTY["salt"], EMPTY["nonce"], 0)
        cls.leaves = leaves

    @classmethod
    def tearDownClass(cls):
        cls.d.close()

    def tx(self, fn, sender=None):
        h = fn.transact({"from": sender or self.owner, "gas": 6_000_000})
        return self.w3.eth.wait_for_transaction_receipt(h)

    def reverts(self, fn, sender, reason):
        with self.assertRaises(Exception) as ctx:
            fn.call({"from": sender})
        self.assertIn(reason, str(ctx.exception))

    def build_proof(self):
        d = self.d
        tree = MerkleTree(d, self.leaves)
        old_root = tree.root
        s_path, s_bits = tree.proof(0)
        sAx, sAy = d.pubkey(OP_KEY)
        rAx, rAy = d.pubkey(USER_KEY)
        rH = d.poseidon(rAx, rAy)
        tree.update(0, d.commit(0, POOL["balance"] - AMOUNT, POOL["salt"], POOL["nonce"] + 1, self.op_hash))
        r_path, r_bits = tree.proof(R_SLOT)
        sR8x, sR8y, sS = d.sign(OP_KEY, d.poseidon(0, POOL["nonce"], rH, AMOUNT, 0))
        rR8x, rR8y, rS = d.sign(USER_KEY, d.poseidon(0, EMPTY["nonce"], 0, AMOUNT))
        zk = {
            "tokenId": "0", "amount": str(AMOUNT), "fee": "0", "oldRoot": old_root,
            "senderBalance": str(POOL["balance"]), "senderSalt": str(POOL["salt"]), "senderNonce": "0",
            "senderPathElements": s_path, "senderPathIndices": s_bits,
            "receiverBalance": "0", "receiverSalt": str(EMPTY["salt"]), "receiverNonce": "0",
            "receiverPathElements": r_path, "receiverPathIndices": r_bits,
            "senderAx": sAx, "senderAy": sAy, "senderR8x": sR8x, "senderR8y": sR8y, "senderS": sS,
            "receiverAx": rAx, "receiverAy": rAy, "receiverR8x": rR8x, "receiverR8y": rR8y, "receiverS": rS,
            "receiverOldOwnerHash": "0",
        }
        return old_root, prove(zk), rH

    def test_full_flow(self):
        c, owner, other = self.c, self.owner, self.other
        root = MerkleTree(self.d, self.leaves).root

        # --- setup lock ---
        self.reverts(c.functions.finalizeSetup(), owner, "Root not initialized")
        self.reverts(c.functions.initializeState(1), other, "Only owner")
        self.tx(c.functions.initializeState(int(root)))
        for start in range(0, 256, 64):
            self.tx(c.functions.seedCommitments(start, [int(x) for x in self.leaves[start:start + 64]]))
        self.reverts(c.functions.finalizeSetup(), other, "Only owner")

        old_root, (proof, pub), rH = self.build_proof()
        self.assertEqual(int(pub[7]), int(root))
        args = call_args(proof, pub)
        self.reverts(c.functions.executePrivateTrade(*args), owner, "Setup not finalized")

        self.tx(c.functions.finalizeSetup())
        self.assertTrue(c.functions.setupDone().call())
        self.reverts(c.functions.initializeState(1), owner, "Setup already finalized")
        self.reverts(c.functions.seedCommitments(0, [1]), owner, "Setup already finalized")
        self.reverts(c.functions.seedEncryptedStates(0, [b"x"]), owner, "Setup already finalized")

        # --- operator-only submission ---
        self.reverts(c.functions.executePrivateTrade(*args), other, "Only owner")

        # --- tampered public signal: proof no longer verifies ---
        bad = list(args)
        bad[3] = list(args[3])
        bad[3][2] = 33  # receiverId
        self.reverts(c.functions.executePrivateTrade(*bad), owner, "Invalid Groth16 proof")

        # --- the real, signed v2 transfer ---
        rc = self.tx(c.functions.executePrivateTrade(*args))
        self.assertEqual(rc.status, 1)
        self.assertEqual(c.functions.stateRoot().call(), int(pub[0]))
        expected_r = self.d.commit(0, AMOUNT, EMPTY["salt"], EMPTY["nonce"] + 1, rH)
        self.assertEqual(c.functions.commitments(R_SLOT).call(), int(expected_r))
        self.assertTrue(c.functions.usedNullifiers(int(pub[5])).call())

        # --- replay is rejected ---
        with self.assertRaises(Exception):
            c.functions.executePrivateTrade(*args).call({"from": owner})


if __name__ == "__main__":
    unittest.main()
