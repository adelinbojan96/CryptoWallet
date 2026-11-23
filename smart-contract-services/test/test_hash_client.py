"""Tests for hash_client.py.  Run from smart-contract-services/:
    python test/test_hash_client.py -v
"""
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from hash_client import HashDaemon, HashDaemonError, MerkleTree, uint  # noqa: E402

P = 21888242871839275222246405745257275088548364400416034343698204186575808495617


class HashClientTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.d = HashDaemon()

    @classmethod
    def tearDownClass(cls):
        cls.d.close()

    def test_uint_rejects_injection_and_non_integers(self):
        for bad in ["5\nhash 1 2", "1 2", " 1", "-1", "0x10", "1.0", 1.5, True, -3, None, "١٢"]:
            with self.assertRaises(HashDaemonError, msg=repr(bad)):
                uint(bad)
        self.assertEqual(uint("42"), 42)
        self.assertEqual(uint(7), 7)

    def test_injection_never_reaches_daemon(self):
        with self.assertRaises(HashDaemonError):
            self.d.commit(0, "5\nhash 1 2", 1, 0, 0)
        # the daemon is still in sync: next reply belongs to the next command
        self.assertEqual(self.d.hash(1, 2), self.d.poseidon(1, 2))

    def test_err_replies_raise(self):
        with self.assertRaises(HashDaemonError):
            self.d.commit(0, 1 << 128, 1, 0, 0)
        with self.assertRaises(HashDaemonError):
            self.d.hash(P, 1)
        with self.assertRaises(HashDaemonError):
            self.d.pubkey("12")

    def test_owner_hash_zero_is_not_an_error(self):
        leaf = self.d.commit(0, 0, 1, 0, 0)
        self.assertTrue(leaf.isdigit() and leaf != "0")

    def test_tree_update_matches_rebuild(self):
        leaves = [str(i * 7 + 1) for i in range(256)]
        t = MerkleTree(self.d, leaves)
        t.update(5, 999)
        t.update(200, 123456)
        leaves[5], leaves[200] = "999", "123456"
        fresh = MerkleTree(self.d, leaves)
        self.assertEqual(t.root, fresh.root)
        self.assertEqual(t.proof(200), fresh.proof(200))

    def test_failed_update_discards_tree(self):
        t = MerkleTree(self.d, ["1"] * 256)
        before = list(t.levels[0])
        with self.assertRaises(HashDaemonError):
            t.update(3, P)  # daemon rejects P when hashing -> ERR
        self.assertEqual(t.levels[0], before, "leaf must not be half-written")
        with self.assertRaises(HashDaemonError):
            _ = t.root

    def test_timeout_kills_and_reaps(self):
        with tempfile.TemporaryDirectory() as tmp:
            with open(os.path.join(tmp, "hash_daemon.js"), "w") as f:
                f.write("setInterval(() => {}, 1000);\n")  # reads nothing, answers nothing
            hung = HashDaemon(script_dir=tmp, timeout=0.5)
            hung._ensure()
            proc = hung._proc
            with self.assertRaises(HashDaemonError):
                hung.hash(1, 2)
            self.assertIsNotNone(proc.poll(), "daemon must be killed and reaped")
            self.assertIsNone(hung._proc)


if __name__ == "__main__":
    unittest.main()
