const { buildPoseidon, buildBabyjub, buildPedersenHash } = require("circomlibjs");
const readline = require("readline");

async function main() {
    const poseidon = await buildPoseidon();
    const babyJub = await buildBabyjub();

    // ATENTIE: Folosim pedersenHash, dar ii dam un buffer foarte specific
    const pedersen = await buildPedersenHash();

    const rl = readline.createInterface({
        input: process.stdin,
        terminal: false
    });

    rl.on("line", (line) => {
        try {
            const parts = line.trim().split(" ");
            if (parts.length < 2) return;

            if (parts[0] === "commit") {
                const tokenId = BigInt(parts[1]);
                const balance = BigInt(parts[2]);
                const salt = BigInt(parts[3]);
                const nonce = BigInt(parts[4]);

                // 1. Convertim la siruri binare exact ca Num2Bits din Circom (Little Endian)
                // Asta asigura ca bitul 0 din JS este bitul 0 din Circom.
                const balBits = toLittleEndianBits(balance, 128);
                const saltBits = toLittleEndianBits(salt, 128);

                // 2. Combinam exact cum face bucla din Circom: ped.in[i] si ped.in[i+128]
                const combinedBits = [...balBits, ...saltBits];

                // 3. Convertim sirul de 256 de biti in 32 de bytes pentru circomlibjs
                // circomlibjs se asteapta ca fiecare byte sa reprezinte 8 biti, in ordine
                const msgBuffer = packBitsToBytes(combinedBits);

                const pBuffer = pedersen.hash(msgBuffer);
                const pPoint = babyJub.unpackPoint(pBuffer);
                const pX = babyJub.F.toObject(pPoint[0]);

                const leafHash = poseidon([tokenId, pX, nonce]);
                process.stdout.write(poseidon.F.toString(leafHash) + "\n");

            } else if (parts[0] === "hash") {
                const left = BigInt(parts[1]);
                const right = BigInt(parts[2]);
                const hash = poseidon([left, right]);
                process.stdout.write(poseidon.F.toString(hash) + "\n");
            }
        } catch (err) {
            process.stdout.write("0\n");
            process.stderr.write("JS Error: " + err.message + "\n");
        }
    });
}

// Recreeaza Num2Bits din Circom
function toLittleEndianBits(num, length) {
    let bits = [];
    let n = BigInt(num);
    for (let i = 0; i < length; i++) {
        bits.push(Number(n & 1n));
        n >>= 1n;
    }
    return bits;
}

// Impacheteaza 256 de biti inapoi in 32 de bytes pentru pedersen.hash
function packBitsToBytes(bits) {
    let bytes = new Uint8Array(bits.length / 8);
    for (let i = 0; i < bytes.length; i++) {
        let b = 0;
        for (let j = 0; j < 8; j++) {
            if (bits[i * 8 + j]) {
                b |= (1 << j);
            }
        }
        bytes[i] = b;
    }
    return bytes;
}

main().catch((err) => {
    process.stderr.write("Fatal error: " + err.message + "\n");
    process.exit(1);
});
