// Acceptance tests for Circuit v2 (owner-bound transfers).
// Run from smart-contract-services/:  npx mocha test/trade.test.js
const path = require("path");
const { spawn } = require("child_process");
const readline = require("readline");
const { expect } = require("chai");
const wasmTester = require("circom_tester").wasm;
const { buildPoseidon, buildBabyjub, buildPedersenHash, buildEddsa } = require("circomlibjs");

const P = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;
const LEVELS = 8;
const E18 = 10n ** 18n;

const KEYS = {
    operator: "01".repeat(32),
    alice: "02".repeat(32),
    bob: "03".repeat(32),
    carol: "04".repeat(32),
    eve: "05".repeat(32),
};

let circuit, poseidon, babyJub, pedersen, eddsa, F;

// ------------------------------------------------------------ hashing helpers (mirror hash_daemon.js)

const H = (xs) => F.toObject(poseidon(xs.map((x) => BigInt(x))));

function bits(n, len) {
    const out = [];
    let v = BigInt(n);
    for (let i = 0; i < len; i++) { out.push(Number(v & 1n)); v >>= 1n; }
    return out;
}

function packBits(b) {
    const bytes = new Uint8Array(Math.ceil(b.length / 8));
    for (let i = 0; i < bytes.length; i++) {
        let x = 0;
        for (let j = 0; j < 8; j++) if (b[i * 8 + j]) x |= 1 << j;
        bytes[i] = x;
    }
    return bytes;
}

function leaf(tokenId, balance, salt, nonce, ownerHash) {
    const p = babyJub.unpackPoint(pedersen.hash(packBits([...bits(balance, 128), ...bits(salt, 128)])));
    return H([tokenId, F.toObject(p[0]), nonce, ownerHash]);
}

function pub(name) {
    const [ax, ay] = eddsa.prv2pub(Buffer.from(KEYS[name], "hex"));
    return [eddsa.F.toObject(ax), eddsa.F.toObject(ay)];
}

const ownerHash = (name) => H(pub(name));

function sign(name, msg) {
    const sig = eddsa.signPoseidon(Buffer.from(KEYS[name], "hex"), eddsa.F.e(msg));
    return [eddsa.F.toObject(sig.R8[0]), eddsa.F.toObject(sig.R8[1]), sig.S];
}

function levels(leaves) {
    const out = [leaves.slice()];
    for (let l = 0; l < LEVELS; l++) {
        const cur = out[l], next = [];
        for (let i = 0; i < cur.length; i += 2) next.push(H([cur[i], cur[i + 1]]));
        out.push(next);
    }
    return out;
}

function proof(leaves, index) {
    const lv = levels(leaves);
    const elems = [], idx = [];
    let i = index;
    for (let l = 0; l < LEVELS; l++) { idx.push(i % 2); elems.push(lv[l][i ^ 1]); i = Math.floor(i / 2); }
    return { elems, idx, root: lv[LEVELS][0] };
}

// ------------------------------------------------------------ fixture tree

// slot 0: pool (operator), slot 3: alice, slot 5: bob, slot 7: unowned + empty. Token 0 everywhere.
const ACCOUNTS = {
    0: { balance: 1000000n * E18, salt: 111n, nonce: 4n, owner: "operator" },
    3: { balance: 1000n * E18, salt: 333n, nonce: 2n, owner: "alice" },
    5: { balance: 50n * E18, salt: 555n, nonce: 1n, owner: "bob" },
    7: { balance: 0n, salt: 777n, nonce: 0n, owner: null },
};
const TOKEN = 0n;

function baseLeaves() {
    const leaves = Array(256).fill(0n);
    for (const [slot, a] of Object.entries(ACCOUNTS)) {
        leaves[slot] = leaf(TOKEN, a.balance, a.salt, a.nonce, a.owner ? ownerHash(a.owner) : 0n);
    }
    return leaves;
}

/**
 * Build a full v2 input.
 * opts: sSlot, rSlot, amount, fee, sKey, rKey (claimed owner keys),
 *       sSigner, rSigner (who actually signs), receiverOldOwnerHash, sigOverride
 */
function buildInput(opts) {
    const o = Object.assign({ fee: 0n }, opts);
    const s = ACCOUNTS[o.sSlot];
    const r = o.receiverState || ACCOUNTS[o.rSlot];
    const leaves = baseLeaves();
    const amount = ((o.amount % P) + P) % P, fee = ((o.fee % P) + P) % P;

    const [sAx, sAy] = pub(o.sKey);
    const [rAx, rAy] = pub(o.rKey);
    const sH = H([sAx, sAy]), rH = H([rAx, rAy]);
    const rOld = o.receiverOldOwnerHash !== undefined ? o.receiverOldOwnerHash
        : (r.owner ? ownerHash(r.owner) : 0n);

    const sp = proof(leaves, o.sSlot);
    const mid = leaves.slice();
    mid[o.sSlot] = leaf(TOKEN, ((s.balance - amount - fee) % P + P) % P, s.salt, s.nonce + 1n, sH);
    const rp = proof(mid, o.rSlot);

    const mS = H([TOKEN, s.nonce, rH, amount, fee]);
    const mR = H([TOKEN, r.nonce, BigInt(o.sSlot), amount]);
    const [sR8x, sR8y, sS] = sign(o.sSigner || o.sKey, mS);
    const [rR8x, rR8y, rS] = sign(o.rSigner || o.rKey, mR);

    const input = {
        tokenId: TOKEN, amount, fee, oldRoot: sp.root,
        senderBalance: s.balance, senderSalt: s.salt, senderNonce: s.nonce,
        senderPathElements: sp.elems, senderPathIndices: sp.idx,
        receiverBalance: r.balance, receiverSalt: r.salt, receiverNonce: r.nonce,
        receiverPathElements: rp.elems, receiverPathIndices: rp.idx,
        senderAx: sAx, senderAy: sAy, senderR8x: sR8x, senderR8y: sR8y, senderS: sS,
        receiverAx: rAx, receiverAy: rAy, receiverR8x: rR8x, receiverR8y: rR8y, receiverS: rS,
        receiverOldOwnerHash: rOld,
    };
    Object.assign(input, o.override || {});
    const expected = {
        senderId: BigInt(o.sSlot), receiverId: BigInt(o.rSlot),
        newSenderCommitment: mid[o.sSlot],
        newReceiverCommitment: leaf(TOKEN, r.balance + amount, r.salt, r.nonce + 1n, rH),
        nullifier: H([s.salt, s.nonce]),
    };
    return { input, expected };
}

async function expectPass(input, expected) {
    const w = await circuit.calculateWitness(input, true);
    await circuit.checkConstraints(w);
    if (expected) await circuit.assertOut(w, expected);
}

async function expectFail(input) {
    let threw = false;
    try {
        const w = await circuit.calculateWitness(input, true);
        await circuit.checkConstraints(w);
    } catch (e) {
        threw = true;
    }
    expect(threw, "witness should be rejected").to.equal(true);
}

// ------------------------------------------------------------ tests

describe("Trade v2 circuit", function () {
    this.timeout(600000);

    before(async () => {
        poseidon = await buildPoseidon();
        babyJub = await buildBabyjub();
        pedersen = await buildPedersenHash();
        eddsa = await buildEddsa();
        F = poseidon.F;
        circuit = await wasmTester(path.join(__dirname, "..", "trade.circom"));
    });

    const amount = 100n * E18;

    it("valid transfer with both signatures passes", async () => {
        const { input, expected } = buildInput({ sSlot: 3, rSlot: 5, amount, sKey: "alice", rKey: "bob" });
        await expectPass(input, expected);
    });

    it("pool (operator key) paying a user passes", async () => {
        const { input, expected } = buildInput({ sSlot: 0, rSlot: 5, amount, sKey: "operator", rKey: "bob" });
        await expectPass(input, expected);
    });

    it("first claim of an unowned slot passes", async () => {
        const { input, expected } = buildInput({ sSlot: 3, rSlot: 7, amount, sKey: "alice", rKey: "carol" });
        await expectPass(input, expected);
    });

    it("field-negative amount (amount = p - k, fee = k) fails", async () => {
        const k = 25n * E18;
        const { input } = buildInput({ sSlot: 3, rSlot: 5, amount: P - k, fee: k, sKey: "alice", rKey: "bob" });
        await expectFail(input);
    });

    it("oversized amount (2^128) fails", async () => {
        const { input } = buildInput({ sSlot: 0, rSlot: 5, amount: 1n << 128n, sKey: "operator", rKey: "bob" });
        await expectFail(input);
    });

    it("oversized fee (2^128) fails", async () => {
        const { input } = buildInput({ sSlot: 0, rSlot: 5, amount, fee: 1n << 128n, sKey: "operator", rKey: "bob" });
        await expectFail(input);
    });

    it("amount + fee above sender balance fails", async () => {
        const { input } = buildInput({ sSlot: 5, rSlot: 3, amount: 51n * E18, sKey: "bob", rKey: "alice" });
        await expectFail(input);
    });

    it("sender signature over a different amount fails", async () => {
        const { input: other } = buildInput({ sSlot: 3, rSlot: 5, amount: amount + 1n, sKey: "alice", rKey: "bob" });
        const { input } = buildInput({ sSlot: 3, rSlot: 5, amount, sKey: "alice", rKey: "bob",
            override: { senderR8x: other.senderR8x, senderR8y: other.senderR8y, senderS: other.senderS } });
        await expectFail(input);
    });

    it("sender key that does not hash to the leaf's ownerHash fails", async () => {
        // eve holds alice's full witness and signs with her own key, presenting her own pubkey
        const { input } = buildInput({ sSlot: 3, rSlot: 5, amount, sKey: "eve", rKey: "bob" });
        await expectFail(input);
    });

    it("full witness, owner's pubkey, but signature by another key fails", async () => {
        const { input } = buildInput({ sSlot: 3, rSlot: 5, amount, sKey: "alice", sSigner: "eve", rKey: "bob" });
        await expectFail(input);
    });

    it("missing receiver signature fails", async () => {
        const { input } = buildInput({ sSlot: 3, rSlot: 5, amount, sKey: "alice", rKey: "bob",
            override: { receiverR8x: 0n, receiverR8y: 1n, receiverS: 0n } });
        await expectFail(input);
    });

    it("receiver consent signed by the wrong key fails", async () => {
        const { input } = buildInput({ sSlot: 3, rSlot: 7, amount, sKey: "alice", rKey: "carol", rSigner: "eve" });
        await expectFail(input);
    });

    it("second owner claiming an already owned slot fails (true old owner hash)", async () => {
        const { input } = buildInput({ sSlot: 3, rSlot: 5, amount, sKey: "alice", rKey: "carol" });
        await expectFail(input);
    });

    it("second owner claiming an already owned slot fails (lying old owner hash = 0)", async () => {
        const { input } = buildInput({ sSlot: 3, rSlot: 5, amount, sKey: "alice", rKey: "carol",
            receiverOldOwnerHash: 0n });
        await expectFail(input);
    });

    it("unowned slot can never be a sender", async () => {
        const { input } = buildInput({ sSlot: 7, rSlot: 5, amount: 0n, sKey: "eve", rKey: "bob" });
        await expectFail(input);
    });

    it("senderId == receiverId fails", async () => {
        // receiver state = sender's state after the debit, so only the IsEqual check can reject it
        const s = ACCOUNTS[3];
        const receiverState = { balance: s.balance - amount, salt: s.salt, nonce: s.nonce + 1n, owner: "alice" };
        const { input } = buildInput({ sSlot: 3, rSlot: 3, amount, sKey: "alice", rKey: "alice", receiverState });
        await expectFail(input);
    });

    // -------------------------------------------------------- hash_daemon.js vs circuit
    // Every service computes leaves through hash_daemon.js; if it ever disagrees with the
    // circuit's Leaf(), every proof fails with a root mismatch.
    describe("hash_daemon.js agrees with the circuit", () => {
        let daemon, lines, pending;

        const ask = (line) => new Promise((resolve) => { pending.push(resolve); daemon.stdin.write(line + "\n"); });

        before(() => {
            daemon = spawn("node", ["hash_daemon.js"], { cwd: path.join(__dirname, "..") });
            pending = [];
            lines = readline.createInterface({ input: daemon.stdout });
            lines.on("line", (l) => pending.shift()(l));
        });

        after(() => daemon.kill());

        it("daemon commit == circuit Leaf() outputs of a real transfer", async () => {
            const { input } = buildInput({ sSlot: 3, rSlot: 7, amount, sKey: "alice", rKey: "carol" });
            const s = ACCOUNTS[3], r = ACCOUNTS[7];
            const newS = await ask(`commit 0 ${s.balance - amount} ${s.salt} ${s.nonce + 1n} ${ownerHash("alice")}`);
            const newR = await ask(`commit 0 ${r.balance + amount} ${r.salt} ${r.nonce + 1n} ${ownerHash("carol")}`);
            const w = await circuit.calculateWitness(input, true);
            await circuit.assertOut(w, { newSenderCommitment: BigInt(newS), newReceiverCommitment: BigInt(newR) });
        });

        it("daemon commit == leaf mirror at edge values", async () => {
            const max = (1n << 128n) - 1n;
            for (const [t, b, s, n, o] of [[0n, 0n, 0n, 0n, 0n], [31n, max, max, P - 1n, P - 1n], [7n, 1n, max, 3n, 0n]]) {
                expect(BigInt(await ask(`commit ${t} ${b} ${s} ${n} ${o}`))).to.equal(leaf(t, b, s, n, o));
            }
        });

        it("daemon pubkey/sign produce signatures the circuit accepts", async () => {
            const { input } = buildInput({ sSlot: 0, rSlot: 5, amount, sKey: "operator", rKey: "bob" });
            const [ax, ay] = (await ask(`pubkey ${KEYS.operator}`)).split(" ").map(BigInt);
            expect([ax, ay]).to.deep.equal(pub("operator"));
            const rH = ownerHash("bob");
            const mS = BigInt(await ask(`poseidon 0 ${ACCOUNTS[0].nonce} ${rH} ${amount} 0`));
            expect(mS).to.equal(H([0n, ACCOUNTS[0].nonce, rH, amount, 0n]));
            const [r8x, r8y, sS] = (await ask(`sign ${KEYS.operator} ${mS}`)).split(" ").map(BigInt);
            await expectPass(Object.assign(input, { senderR8x: r8x, senderR8y: r8y, senderS: sS }));
        });

        it("daemon rejects out-of-range or malformed input with ERR", async () => {
            const bad = [
                `commit 0 ${1n << 128n} 1 0 0`,          // balance = 2^128
                `commit 0 1 ${1n << 128n} 0 0`,          // salt = 2^128
                "commit 0 -1 1 0 0",                     // negative balance
                `commit ${P} 1 1 0 0`,                   // tokenId = p
                `commit 0 1 1 0 ${P}`,                   // ownerHash = p
                "commit 0 1 1 0",                        // missing ownerHash
                "commit 0 0x10 1 0 0",                   // non-decimal
                `hash ${P} 1`,
                `poseidon 1 ${P}`,
                "pubkey 1234",
                `sign ${KEYS.alice} ${P}`,
                "nonsense 1 2",
            ];
            for (const line of bad) {
                expect(await ask(line), line).to.match(/^ERR /);
            }
            expect(await ask(`commit 0 ${(1n << 128n) - 1n} 1 0 0`)).to.match(/^[0-9]+$/);
        });
    });
});
