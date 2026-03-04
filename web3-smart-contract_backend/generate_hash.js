const { buildPoseidon } = require("circomlibjs");

async function generateCommitment() {
    const poseidon = await buildPoseidon();
    const balance = process.argv[2];
    const salt = process.argv[3];
    const nonce = process.argv[4];

    const hash = poseidon([balance, salt, nonce]);
    const commitment = poseidon.F.toString(hash);
    console.log(commitment);
}

generateCommitment();