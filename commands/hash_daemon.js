// Line-oriented hashing helper (Circuit v2). One command per line on stdin,
// one line of output on stdout. Keep the copies in smart-contract-services/,
// commands/ and zkp_calculator_backend/ byte-identical.
//
//   commit <tokenId> <balance> <salt> <nonce> <ownerHash>  -> leaf
//          leaf = Poseidon(tokenId, PedersenX(balance, salt), nonce, ownerHash)
//   hash <left> <right>                                    -> Poseidon(left, right)
//   poseidon <x1> ... <xn>                                 -> Poseidon(x1..xn)   (1 <= n <= 16)
//   pubkey <privHex32>                                     -> "<Ax> <Ay>"  (BabyJubJub, EdDSA-Poseidon)
//   sign <privHex32> <msg>                                 -> "<R8x> <R8y> <S>"
//
// Inputs are strict: numbers must be plain non-negative decimal integers below the
// field prime p, and balance/salt must be below 2^128 (what the circuit's Num2Bits(128)
// accepts). Nothing is silently truncated or reduced.
//
// On any error the reply is "ERR <reason>" (never a number), so callers can't mistake
// a failure for a valid hash such as 0, the ownerHash of an unowned slot.
const { buildPoseidon, buildBabyjub, buildPedersenHash, buildEddsa } = require("circomlibjs");
const readline = require("readline");

const P = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;
const TWO_128 = 1n << 128n;

async function main() {
    const poseidon = await buildPoseidon();
    const babyJub = await buildBabyjub();
    const pedersen = await buildPedersenHash();
    const eddsa = await buildEddsa();
    const F = poseidon.F;

    const rl = readline.createInterface({ input: process.stdin, terminal: false });

    rl.on("line", (line) => {
        let out;
        try {
            const parts = line.trim().split(/\s+/);
            const cmd = parts[0];
            const args = parts.slice(1);

            if (cmd === "commit") {
                need(args, 5, "commit tokenId balance salt nonce ownerHash");
                const tokenId = field(args[0], "tokenId");
                const balance = bounded(args[1], TWO_128, "balance");
                const salt = bounded(args[2], TWO_128, "salt");
                const nonce = field(args[3], "nonce");
                const ownerHash = field(args[4], "ownerHash");
                const msg = packBitsToBytes([
                    ...toLittleEndianBits(balance, 128),
                    ...toLittleEndianBits(salt, 128),
                ]);
                const pX = babyJub.F.toObject(babyJub.unpackPoint(pedersen.hash(msg))[0]);
                out = F.toString(poseidon([tokenId, pX, nonce, ownerHash]));

            } else if (cmd === "hash") {
                need(args, 2, "hash left right");
                out = F.toString(poseidon(args.map((x, i) => field(x, `arg${i}`))));

            } else if (cmd === "poseidon") {
                if (args.length < 1 || args.length > 16) throw new Error("poseidon takes 1..16 inputs");
                out = F.toString(poseidon(args.map((x, i) => field(x, `arg${i}`))));

            } else if (cmd === "pubkey") {
                need(args, 1, "pubkey privHex");
                const A = eddsa.prv2pub(privKey(args[0]));
                out = `${eddsa.F.toObject(A[0])} ${eddsa.F.toObject(A[1])}`;

            } else if (cmd === "sign") {
                need(args, 2, "sign privHex msg");
                const sig = eddsa.signPoseidon(privKey(args[0]), eddsa.F.e(field(args[1], "msg")));
                out = `${eddsa.F.toObject(sig.R8[0])} ${eddsa.F.toObject(sig.R8[1])} ${sig.S}`;

            } else {
                throw new Error(`unknown command '${cmd}'`);
            }
        } catch (err) {
            out = "ERR " + String(err.message).replace(/[\r\n]+/g, " ");
        }
        process.stdout.write(out + "\n");
    });
}

function need(args, n, usage) {
    if (args.length !== n) throw new Error(`usage: ${usage}`);
}

function parseUint(s, name) {
    if (!/^[0-9]{1,80}$/.test(s)) throw new Error(`${name} must be a non-negative decimal integer`);
    return BigInt(s);
}

function bounded(s, limit, name) {
    const v = parseUint(s, name);
    if (v >= limit) throw new Error(`${name} out of range`);
    return v;
}

function field(s, name) {
    return bounded(s, P, name);
}

function privKey(hex) {
    const h = hex.replace(/^0x/, "");
    if (!/^[0-9a-fA-F]{64}$/.test(h)) throw new Error("private key must be 32 bytes of hex");
    return Buffer.from(h, "hex");
}

function toLittleEndianBits(num, length) {
    const bits = [];
    let n = BigInt(num);
    for (let i = 0; i < length; i++) {
        bits.push(Number(n & 1n));
        n >>= 1n;
    }
    return bits;
}

function packBitsToBytes(bits) {
    const bytes = new Uint8Array(Math.ceil(bits.length / 8));
    for (let i = 0; i < bytes.length; i++) {
        let b = 0;
        for (let j = 0; j < 8; j++) {
            if (bits[i * 8 + j]) b |= (1 << j);
        }
        bytes[i] = b;
    }
    return bytes;
}

main().catch((err) => {
    process.stderr.write("Fatal error: " + err.message + "\n");
    process.exit(1);
});
