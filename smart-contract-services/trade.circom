pragma circom 2.0.0;
include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/comparators.circom";

template HashLeftRight() {
    signal input left;
    signal input right;
    signal output hash;

    component hasher = Poseidon(2);
    hasher.inputs[0] <== left;
    hasher.inputs[1] <== right;
    hash <== hasher.out;
}

template DualMux() {
    signal input in[2];
    signal input s;
    signal output out[2];

    s * (1 - s) === 0;
    out[0] <== (in[1] - in[0])*s + in[0];
    out[1] <== (in[0] - in[1])*s + in[1];
}

template MerkleTreeUpdater(levels) {
    signal input leaf;
    signal input pathElements[levels];
    signal input pathIndices[levels];
    signal output root;

    component selectors[levels];
    component hashers[levels];

    signal current[levels + 1];
    current[0] <== leaf;

    for (var i = 0; i < levels; i++) {
        selectors[i] = DualMux();
        selectors[i].in[0] <== current[i];
        selectors[i].in[1] <== pathElements[i];
        selectors[i].s <== pathIndices[i];

        hashers[i] = HashLeftRight();
        hashers[i].left <== selectors[i].out[0];
        hashers[i].right <== selectors[i].out[1];

        current[i + 1] <== hashers[i].hash;
    }

    root <== current[levels];
}

template Trade(levels) {
    signal input tokenId;
    signal input balance;
    signal input salt;
    signal input nonce;
    signal input amount;
    signal input fee;
    signal input pathElements[levels];
    signal input pathIndices[levels];
    signal input oldRoot;

    signal output newRoot;

    component oldHasher = Poseidon(4);
    oldHasher.inputs[0] <== tokenId;
    oldHasher.inputs[1] <== balance;
    oldHasher.inputs[2] <== salt;
    oldHasher.inputs[3] <== nonce;

    component oldTree = MerkleTreeUpdater(levels);
    oldTree.leaf <== oldHasher.out;
    for (var i = 0; i < levels; i++) {
        oldTree.pathElements[i] <== pathElements[i];
        oldTree.pathIndices[i] <== pathIndices[i];
    }
    oldRoot === oldTree.root;

    component lessEq = LessEqThan(64);
    lessEq.in[0] <== amount + fee;
    lessEq.in[1] <== balance;
    lessEq.out === 1;

    component newHasher = Poseidon(4);
    newHasher.inputs[0] <== tokenId;
    newHasher.inputs[1] <== balance - amount - fee;
    newHasher.inputs[2] <== salt;
    newHasher.inputs[3] <== nonce + 1;

    component newTree = MerkleTreeUpdater(levels);
    newTree.leaf <== newHasher.out;
    for (var i = 0; i < levels; i++) {
        newTree.pathElements[i] <== pathElements[i];
        newTree.pathIndices[i] <== pathIndices[i];
    }

    newRoot <== newTree.root;
}

component main {public [amount, fee, oldRoot]} = Trade(4);
