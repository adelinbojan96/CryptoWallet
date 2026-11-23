"""
Strict Python client for hash_daemon.js (Circuit v2).

Keep the copies in smart-contract-services/, commands/ and zkp_calculator_backend/
byte-identical, like hash_daemon.js itself.

Safety rules:
  * Every numeric argument is converted to a plain non-negative int before the command
    line is built, so a client-supplied value (e.g. "5\\nhash 1 2") can never inject a
    second daemon command. The daemon range-checks values itself; any "ERR ..." reply
    raises HashDaemonError instead of being returned as a result.
  * Each reply is awaited for at most `timeout` seconds. On timeout the daemon is killed
    (and reaped) and HashDaemonError is raised; the next call starts a fresh daemon.

Usage rules:
  * The calls block (pipe I/O). Use them from plain `def` endpoints / worker code or via
    run_in_threadpool, never directly inside an `async def` handler.
  * One client per process. A module-level instance is fine: the daemon starts lazily on
    first use and the client notices a fork (pid change), so a forked Celery worker starts
    its own daemon instead of sharing the parent's pipe. Still, don't call it before the
    fork.
  * Build a MerkleTree once per request and reuse it: building costs 255 daemon
    round-trips, a proof from an existing tree costs none, an update costs 8.
    If any MerkleTree call raises, discard the tree and build a new one.
"""
import os
import queue
import re
import subprocess
import threading

_DIR = os.path.dirname(os.path.abspath(__file__))
_UINT = re.compile(r"[0-9]{1,80}")
_PRIV = re.compile(r"(0x)?[0-9a-fA-F]{64}")


class HashDaemonError(Exception):
    pass


def uint(value, name="value"):
    """int or decimal string -> int. Rejects bools, floats, signs, whitespace, hex."""
    if isinstance(value, bool):
        raise HashDaemonError(f"{name}: bool is not a valid integer")
    if isinstance(value, int):
        if value < 0:
            raise HashDaemonError(f"{name}: negative value")
        return value
    if isinstance(value, str) and _UINT.fullmatch(value):
        return int(value)
    raise HashDaemonError(f"{name}: expected a non-negative decimal integer")


def priv_hex(key):
    if not isinstance(key, str) or not _PRIV.fullmatch(key):
        raise HashDaemonError("private key must be 32 bytes of hex")
    return key[2:] if key.startswith("0x") else key


class HashDaemon:
    def __init__(self, script_dir=_DIR, timeout=10.0):
        self._dir = script_dir
        self._timeout = timeout
        self._lock = threading.Lock()
        self._proc = None
        self._replies = None
        self._pid = None

    # ---- process management -------------------------------------------

    def _ensure(self):
        if self._pid != os.getpid():
            # forked child: the inherited pipe belongs to the parent, never touch it
            self._proc, self._replies = None, None
        if self._proc is None or self._proc.poll() is not None:
            if self._proc is not None:
                self._kill()  # reap the dead one
            proc = subprocess.Popen(["node", "hash_daemon.js"], cwd=self._dir, text=True,
                                    stdin=subprocess.PIPE, stdout=subprocess.PIPE)
            replies = queue.Queue()
            threading.Thread(target=self._reader, args=(proc, replies), daemon=True).start()
            self._proc, self._replies, self._pid = proc, replies, os.getpid()

    @staticmethod
    def _reader(proc, replies):
        try:
            for line in proc.stdout:
                replies.put(line.strip())
        except (ValueError, OSError):
            pass  # pipe closed by _kill
        replies.put(None)  # EOF: daemon died

    def _kill(self):
        proc = self._proc
        self._proc, self._replies = None, None
        if proc is None or self._pid != os.getpid():
            return
        try:
            proc.kill()
        except Exception:
            pass
        try:
            proc.wait(timeout=1)  # reap, no zombie
        except Exception:
            pass
        for pipe in (proc.stdin, proc.stdout):
            try:
                pipe.close()
            except Exception:
                pass

    def _ask(self, line):
        with self._lock:
            self._ensure()
            try:
                self._proc.stdin.write(line + "\n")
                self._proc.stdin.flush()
                out = self._replies.get(timeout=self._timeout)
            except queue.Empty:
                self._kill()
                raise HashDaemonError(f"hash daemon timed out after {self._timeout}s")
            except (BrokenPipeError, OSError) as e:
                self._kill()
                raise HashDaemonError(f"hash daemon pipe error: {e}")
            if out is None:
                self._kill()
                raise HashDaemonError("hash daemon exited")
        if out.startswith("ERR"):
            raise HashDaemonError(f"{line.split(' ', 1)[0]}: {out[4:]}")
        return out

    def _num(self, cmd, *args):
        return self._ask(" ".join([cmd] + [str(uint(a, f"arg{i}")) for i, a in enumerate(args)]))

    def close(self):
        with self._lock:
            self._kill()

    # ---- commands -------------------------------------------------------

    def commit(self, token_id, balance, salt, nonce, owner_hash):
        return self._num("commit", token_id, balance, salt, nonce, owner_hash)

    def hash(self, left, right):
        return self._num("hash", left, right)

    def poseidon(self, *xs):
        return self._num("poseidon", *xs)

    def pubkey(self, key):
        ax, ay = self._ask(f"pubkey {priv_hex(key)}").split()
        return ax, ay

    def owner_hash(self, key):
        return self.poseidon(*self.pubkey(key))

    def sign(self, key, msg):
        r8x, r8y, s = self._ask(f"sign {priv_hex(key)} {uint(msg, 'msg')}").split()
        return r8x, r8y, s


class MerkleTree:
    """Binary Poseidon tree over a fixed leaf list, built once (2^levels - 1 hashes).

    Any exception from update() leaves the tree marked invalid; every later call then
    raises until the caller builds a new tree.
    """

    def __init__(self, daemon, leaves, levels=8):
        if len(leaves) != 2 ** levels:
            raise HashDaemonError(f"expected {2 ** levels} leaves, got {len(leaves)}")
        self.d = daemon
        self.depth = levels
        self._valid = False
        self.levels = [[str(uint(x, "leaf")) for x in leaves]]
        for _ in range(levels):
            cur = self.levels[-1]
            self.levels.append([daemon.hash(cur[i], cur[i + 1]) for i in range(0, len(cur), 2)])
        self._valid = True

    def _check(self):
        if not self._valid:
            raise HashDaemonError("Merkle tree discarded after a failed update; rebuild it")

    @property
    def root(self):
        self._check()
        return self.levels[-1][0]

    def leaf(self, index):
        self._check()
        return self.levels[0][index]

    def proof(self, index):
        """-> (pathElements, pathIndices) for the current tree; no daemon calls."""
        self._check()
        idx = uint(index, "index")
        if idx >= len(self.levels[0]):
            raise HashDaemonError("index out of range")
        path, bits = [], []
        for level in range(self.depth):
            bits.append(str(idx % 2))
            path.append(self.levels[level][idx ^ 1])
            idx //= 2
        return path, bits

    def update(self, index, leaf):
        """Replace one leaf and recompute its path (depth hashes). All-or-nothing."""
        self._check()
        try:
            idx = uint(index, "index")
            if idx >= len(self.levels[0]):
                raise HashDaemonError("index out of range")
            node = str(uint(leaf, "leaf"))
            new_nodes = [node]          # new value at each level along the path
            i = idx
            for level in range(self.depth):
                sibling = self.levels[level][i ^ 1]
                left, right = (node, sibling) if i % 2 == 0 else (sibling, node)
                node = self.d.hash(left, right)
                new_nodes.append(node)
                i //= 2
        except Exception:
            self._valid = False
            raise
        i = idx
        for level, value in enumerate(new_nodes):
            self.levels[level][i] = value
            i //= 2
        return self.root
