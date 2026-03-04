const { buildPoseidon } = require("circomlibjs");

async function hashNode() {
    const poseidon = await buildPoseidon();
    const left = process.argv[2];
    const right = process.argv[3];

    const hash = poseidon([left, right]);
    const root = poseidon.F.toString(hash);
    console.log(root);
}

hashNode();