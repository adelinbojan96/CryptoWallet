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
            const hash = poseidon([parts[1], parts[2], parts[3], parts[4]]);
            console.log(poseidon.F.toString(hash));
        } else if (parts[0] === "hash") {
            const hash = poseidon([parts[1], parts[2]]);
            console.log(poseidon.F.toString(hash));
        }
    });
}
main();
