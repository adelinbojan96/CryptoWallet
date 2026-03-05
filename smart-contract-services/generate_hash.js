const { buildPoseidon } = require("circomlibjs");

async function generateCommitment() {
    const poseidon = await buildPoseidon();
    const tokenId = process.argv[2];
    const balance = process.argv[3];
    const salt = process.argv[4];
    const nonce = process.argv[5];

    const hash = poseidon([tokenId, balance, salt, nonce]);
    const commitment = poseidon.F.toString(hash);
    console.log(commitment);
}

generateCommitment();
