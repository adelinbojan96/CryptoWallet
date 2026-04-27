pragma circom 2.0.0;
include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/comparators.circom";
include "circomlib/circuits/bitify.circom";
include "circomlib/circuits/pedersen.circom";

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

template PedersenCommitment() {
    signal input balance;
    signal input salt;
    signal output out;

    component n2b_bal = Num2Bits(128);
    n2b_bal.in <== balance;

    component n2b_salt = Num2Bits(128);
    n2b_salt.in <== salt;

    component ped = Pedersen(256);

    for (var i = 0; i < 128; i++) {
        ped.in[i] <== n2b_bal.out[i];
    }
    for (var i = 0; i < 128; i++) {
        ped.in[i + 128] <== n2b_salt.out[i];
    }

    out <== ped.out[0];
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

    // AM ADĂUGAT NULLIFIER-UL AICI
    signal output nullifier;

    // --- CALCULARE NULLIFIER ---
    // Îl generăm dintr-un hash între salt și nonce (va fi unic la fiecare transfer)
    component nullifierHasher = Poseidon(2);
    nullifierHasher.inputs[0] <== senderSalt;
    nullifierHasher.inputs[1] <== senderNonce;
    nullifier <== nullifierHasher.out;
    // ---------------------------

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

    component senderOldPed = PedersenCommitment();
    senderOldPed.balance <== senderBalance;
    senderOldPed.salt <== senderSalt;

    component senderOldHasher = Poseidon(3);
    senderOldHasher.inputs[0] <== tokenId;
    senderOldHasher.inputs[1] <== senderOldPed.out;
    senderOldHasher.inputs[2] <== senderNonce;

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

    component senderNewPed = PedersenCommitment();
    senderNewPed.balance <== senderBalance - amount - fee;
    senderNewPed.salt <== senderSalt;

    component senderNewHasher = Poseidon(3);
    senderNewHasher.inputs[0] <== tokenId;
    senderNewHasher.inputs[1] <== senderNewPed.out;
    senderNewHasher.inputs[2] <== senderNonce + 1;

    newSenderCommitment <== senderNewHasher.out;

    component senderNewTree = MerkleTreeUpdater(levels);
    senderNewTree.leaf <== newSenderCommitment;
    for (var i = 0; i < levels; i++) {
        senderNewTree.pathElements[i] <== senderPathElements[i];
        senderNewTree.pathIndices[i] <== senderPathIndices[i];
    }

    signal midRoot;
    midRoot <== senderNewTree.root;

    component receiverOldPed = PedersenCommitment();
    receiverOldPed.balance <== receiverBalance;
    receiverOldPed.salt <== receiverSalt;

    component receiverOldHasher = Poseidon(3);
    receiverOldHasher.inputs[0] <== tokenId;
    receiverOldHasher.inputs[1] <== receiverOldPed.out;
    receiverOldHasher.inputs[2] <== receiverNonce;

    component receiverOldTree = MerkleTreeUpdater(levels);
    receiverOldTree.leaf <== receiverOldHasher.out;
    for (var i = 0; i < levels; i++) {
        receiverOldTree.pathElements[i] <== receiverPathElements[i];
        receiverOldTree.pathIndices[i] <== receiverPathIndices[i];
    }
    midRoot === receiverOldTree.root;

    component receiverNewPed = PedersenCommitment();
    receiverNewPed.balance <== receiverBalance + amount;
    receiverNewPed.salt <== receiverSalt;

    component receiverNewHasher = Poseidon(3);
    receiverNewHasher.inputs[0] <== tokenId;
    receiverNewHasher.inputs[1] <== receiverNewPed.out;
    receiverNewHasher.inputs[2] <== receiverNonce + 1;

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
