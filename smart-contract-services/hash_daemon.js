const { buildPoseidon } = require("circomlibjs");
const readline = require("readline");

async function main() {
    const poseidon = await buildPoseidon();
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
        terminal: false
    });

    rl.on("line", (line) => {
        const parts = line.trim().split(" ");
        if (parts[0] === "commit") {
            const hash = poseidon([BigInt(parts[1]), BigInt(parts[2]), BigInt(parts[3]), BigInt(parts[4])]);
            console.log(poseidon.F.toString(hash));
        } else if (parts[0] === "hash") {
            const hash = poseidon([BigInt(parts[1]), BigInt(parts[2])]);
            console.log(poseidon.F.toString(hash));
        }
    });
}
main();
