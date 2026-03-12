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
    signal input amount;
    signal input fee;
    signal input oldRoot;

    signal input senderBalance;
    signal input senderSalt;
    signal input senderNonce;
    signal input senderPathElements[levels];
    signal input senderPathIndices[levels];

    signal input receiverBalance;
    signal input receiverSalt;
    signal input receiverNonce;
    signal input receiverPathElements[levels];
    signal input receiverPathIndices[levels];

    signal output newRoot;
    signal output senderId;
    signal output receiverId;
    signal output newSenderCommitment;
    signal output newReceiverCommitment;

    signal senderIdSum[levels + 1];
    senderIdSum[0] <== 0;
    for (var i = 0; i < levels; i++) {
        senderIdSum[i + 1] <== senderIdSum[i] + senderPathIndices[i] * (2 ** i);
    }
    senderId <== senderIdSum[levels];

    signal receiverIdSum[levels + 1];
    receiverIdSum[0] <== 0;
    for (var i = 0; i < levels; i++) {
        receiverIdSum[i + 1] <== receiverIdSum[i] + receiverPathIndices[i] * (2 ** i);
    }
    receiverId <== receiverIdSum[levels];

    component senderOldHasher = Poseidon(4);
    senderOldHasher.inputs[0] <== tokenId;
    senderOldHasher.inputs[1] <== senderBalance;
    senderOldHasher.inputs[2] <== senderSalt;
    senderOldHasher.inputs[3] <== senderNonce;

    component senderOldTree = MerkleTreeUpdater(levels);
    senderOldTree.leaf <== senderOldHasher.out;
    for (var i = 0; i < levels; i++) {
        senderOldTree.pathElements[i] <== senderPathElements[i];
        senderOldTree.pathIndices[i] <== senderPathIndices[i];
    }
    oldRoot === senderOldTree.root;

    component lessEq = LessEqThan(252);
    lessEq.in[0] <== amount + fee;
    lessEq.in[1] <== senderBalance;
    lessEq.out === 1;

    component senderNewHasher = Poseidon(4);
    senderNewHasher.inputs[0] <== tokenId;
    senderNewHasher.inputs[1] <== senderBalance - amount - fee;
    senderNewHasher.inputs[2] <== senderSalt;
    senderNewHasher.inputs[3] <== senderNonce + 1;

    newSenderCommitment <== senderNewHasher.out;

    component senderNewTree = MerkleTreeUpdater(levels);
    senderNewTree.leaf <== newSenderCommitment;
    for (var i = 0; i < levels; i++) {
        senderNewTree.pathElements[i] <== senderPathElements[i];
        senderNewTree.pathIndices[i] <== senderPathIndices[i];
    }

    signal midRoot;
    midRoot <== senderNewTree.root;

    component receiverOldHasher = Poseidon(4);
    receiverOldHasher.inputs[0] <== tokenId;
    receiverOldHasher.inputs[1] <== receiverBalance;
    receiverOldHasher.inputs[2] <== receiverSalt;
    receiverOldHasher.inputs[3] <== receiverNonce;

    component receiverOldTree = MerkleTreeUpdater(levels);
    receiverOldTree.leaf <== receiverOldHasher.out;
    for (var i = 0; i < levels; i++) {
        receiverOldTree.pathElements[i] <== receiverPathElements[i];
        receiverOldTree.pathIndices[i] <== receiverPathIndices[i];
    }
    midRoot === receiverOldTree.root;

    component receiverNewHasher = Poseidon(4);
    receiverNewHasher.inputs[0] <== tokenId;
    receiverNewHasher.inputs[1] <== receiverBalance + amount;
    receiverNewHasher.inputs[2] <== receiverSalt;
    receiverNewHasher.inputs[3] <== receiverNonce + 1;

    newReceiverCommitment <== receiverNewHasher.out;

    component receiverNewTree = MerkleTreeUpdater(levels);
    receiverNewTree.leaf <== newReceiverCommitment;
    for (var i = 0; i < levels; i++) {
        receiverNewTree.pathElements[i] <== receiverPathElements[i];
        receiverNewTree.pathIndices[i] <== receiverPathIndices[i];
    }

    newRoot <== receiverNewTree.root;
}

component main {public [oldRoot, tokenId]} = Trade(8);
