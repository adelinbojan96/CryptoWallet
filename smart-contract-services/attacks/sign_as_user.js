// Simulates the phone's receiver consent for Circuit v2 (phase H positive path).
//
//   node attacks/sign_as_user.js --nonce 0 [--key <hex32>] [--token 0] [--sender 0] [--amount <wei>]
//
// Prints JSON with the fields /api/give-gift expects (receiver_ax, receiver_ay,
// receiver_sig) plus the key and owner hash. With no --key a fresh key is generated.
// M_r = Poseidon(tokenId, receiverNonce, senderId, amount)
const crypto = require("crypto");
const { buildEddsa, buildPoseidon } = require("circomlibjs");

function arg(name, dflt) {
    const i = process.argv.indexOf(`--${name}`);
    if (i === -1) {
        if (dflt === undefined) throw new Error(`--${name} is required`);
        return dflt;
    }
    return process.argv[i + 1];
}

async function main() {
    const eddsa = await buildEddsa();
    const poseidon = await buildPoseidon();
    const F = poseidon.F;

    const keyHex = arg("key", crypto.randomBytes(32).toString("hex")).replace(/^0x/, "");
    if (!/^[0-9a-fA-F]{64}$/.test(keyHex)) throw new Error("--key must be 32 bytes of hex");
    const prv = Buffer.from(keyHex, "hex");
    const token = BigInt(arg("token", "0"));
    const nonce = BigInt(arg("nonce"));
    const sender = BigInt(arg("sender", "0"));
    const amount = BigInt(arg("amount", (500n * 10n ** 18n).toString()));

    const A = eddsa.prv2pub(prv);
    const ax = eddsa.F.toObject(A[0]), ay = eddsa.F.toObject(A[1]);
    const msg = poseidon([token, nonce, sender, amount]);
    const sig = eddsa.signPoseidon(prv, eddsa.F.e(F.toObject(msg)));

    console.log(JSON.stringify({
        bjj_private_key: keyHex,
        owner_hash: F.toString(poseidon([ax, ay])),
        receiver_ax: ax.toString(),
        receiver_ay: ay.toString(),
        receiver_sig: {
            R8x: eddsa.F.toObject(sig.R8[0]).toString(),
            R8y: eddsa.F.toObject(sig.R8[1]).toString(),
            S: sig.S.toString(),
        },
    }, null, 2));
}

main().catch((e) => { console.error(e.message); process.exit(1); });
