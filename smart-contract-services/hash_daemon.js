const { buildPoseidon } = require("circomlibjs");
const readline = require("readline");

async function main() {
    const poseidon = await buildPoseidon();
    const rl = readline.createInterface({
        input: process.stdin,
        terminal: false
    });

    rl.on("line", (line) => {
        try {
            const parts = line.trim().split(" ");
            if (parts.length < 2) return;

            if (parts[0] === "commit") {
                const hash = poseidon([BigInt(parts[1]), BigInt(parts[2]), BigInt(parts[3]), BigInt(parts[4])]);
                process.stdout.write(poseidon.F.toString(hash) + "\n");
            } else if (parts[0] === "hash") {
                const hash = poseidon([BigInt(parts[1]), BigInt(parts[2])]);
                process.stdout.write(poseidon.F.toString(hash) + "\n");
            }
        } catch (err) {
            process.stdout.write("\n");
        }
    });
}

main().catch(() => process.exit(1));
