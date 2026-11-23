pragma circom 2.0.0;
include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/comparators.circom";
include "circomlib/circuits/bitify.circom";
include "circomlib/circuits/pedersen.circom";
include "circomlib/circuits/eddsaposeidon.circom";

// Circuit v2: owner-bound transfers.
//
// Leaf = Poseidon(tokenId, PedersenX(balance, salt), nonce, ownerHash)
// ownerHash = Poseidon(Ax, Ay) of the owner's BabyJubJub key, 0 for an unowned slot.
//
// A transfer needs:
//   - the sender's EdDSA signature over M_s = Poseidon(tokenId, senderNonce, receiverOwnerHash, amount, fee)
//     by the key that hashes to the sender leaf's ownerHash;
//   - the receiver's EdDSA signature over M_r = Poseidon(tokenId, receiverNonce, senderId, amount);
//   - the receiver slot is either unowned (claimed by this transfer) or already owned by the receiver key.
//
// Public signals (order unchanged from v1):
//   newRoot, senderId, receiverId, newSenderCommitment, newReceiverCommitment, nullifier, tokenId, oldRoot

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

// Num2Bits(128) on balance and salt doubles as the balance range check:
// every old and new balance in a transfer passes through here.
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

template Leaf() {
    signal input tokenId;
    signal input balance;
    signal input salt;
    signal input nonce;
    signal input ownerHash;
    signal output out;

    component ped = PedersenCommitment();
    ped.balance <== balance;
    ped.salt <== salt;

    component h = Poseidon(4);
    h.inputs[0] <== tokenId;
    h.inputs[1] <== ped.out;
    h.inputs[2] <== nonce;
    h.inputs[3] <== ownerHash;
    out <== h.out;
}

template PathToIndex(levels) {
    signal input pathIndices[levels];
    signal output index;

    signal sum[levels + 1];
    sum[0] <== 0;
    for (var i = 0; i < levels; i++) {
        sum[i + 1] <== sum[i] + pathIndices[i] * (2 ** i);
    }
    index <== sum[levels];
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

    // v2: owner keys and signatures
    signal input senderAx;
    signal input senderAy;
    signal input senderR8x;
    signal input senderR8y;
    signal input senderS;

    signal input receiverAx;
    signal input receiverAy;
    signal input receiverR8x;
    signal input receiverR8y;
    signal input receiverS;

    signal input receiverOldOwnerHash;

    signal output newRoot;
    signal output senderId;
    signal output receiverId;
    signal output newSenderCommitment;
    signal output newReceiverCommitment;
    signal output nullifier;

    // ---- range checks (balances are checked inside every Leaf) ----
    component amountBits = Num2Bits(128);
    amountBits.in <== amount;
    component feeBits = Num2Bits(128);
    feeBits.in <== fee;

    // ---- nullifier ----
    component nullifierHasher = Poseidon(2);
    nullifierHasher.inputs[0] <== senderSalt;
    nullifierHasher.inputs[1] <== senderNonce;
    nullifier <== nullifierHasher.out;

    // ---- slot ids ----
    component senderIdx = PathToIndex(levels);
    component receiverIdx = PathToIndex(levels);
    for (var i = 0; i < levels; i++) {
        senderIdx.pathIndices[i] <== senderPathIndices[i];
        receiverIdx.pathIndices[i] <== receiverPathIndices[i];
    }
    senderId <== senderIdx.index;
    receiverId <== receiverIdx.index;

    component sameSlot = IsEqual();
    sameSlot.in[0] <== senderId;
    sameSlot.in[1] <== receiverId;
    sameSlot.out === 0;

    // ---- ownership ----
    component senderOwner = Poseidon(2);
    senderOwner.inputs[0] <== senderAx;
    senderOwner.inputs[1] <== senderAy;
    signal senderOwnerHash;
    senderOwnerHash <== senderOwner.out;

    component receiverOwner = Poseidon(2);
    receiverOwner.inputs[0] <== receiverAx;
    receiverOwner.inputs[1] <== receiverAy;
    signal receiverOwnerHash;
    receiverOwnerHash <== receiverOwner.out;

    // receiver slot is unowned (claimed now) or already owned by this receiver
    receiverOldOwnerHash * (receiverOldOwnerHash - receiverOwnerHash) === 0;

    // ---- sender authorization ----
    component msgSender = Poseidon(5);
    msgSender.inputs[0] <== tokenId;
    msgSender.inputs[1] <== senderNonce;
    msgSender.inputs[2] <== receiverOwnerHash;
    msgSender.inputs[3] <== amount;
    msgSender.inputs[4] <== fee;

    component senderSig = EdDSAPoseidonVerifier();
    senderSig.enabled <== 1;
    senderSig.Ax <== senderAx;
    senderSig.Ay <== senderAy;
    senderSig.R8x <== senderR8x;
    senderSig.R8y <== senderR8y;
    senderSig.S <== senderS;
    senderSig.M <== msgSender.out;

    // ---- receiver consent ----
    component msgReceiver = Poseidon(4);
    msgReceiver.inputs[0] <== tokenId;
    msgReceiver.inputs[1] <== receiverNonce;
    msgReceiver.inputs[2] <== senderId;
    msgReceiver.inputs[3] <== amount;

    component receiverSig = EdDSAPoseidonVerifier();
    receiverSig.enabled <== 1;
    receiverSig.Ax <== receiverAx;
    receiverSig.Ay <== receiverAy;
    receiverSig.R8x <== receiverR8x;
    receiverSig.R8y <== receiverR8y;
    receiverSig.S <== receiverS;
    receiverSig.M <== msgReceiver.out;

    // ---- sender: old leaf must be in oldRoot ----
    component senderOld = Leaf();
    senderOld.tokenId <== tokenId;
    senderOld.balance <== senderBalance;
    senderOld.salt <== senderSalt;
    senderOld.nonce <== senderNonce;
    senderOld.ownerHash <== senderOwnerHash;

    component senderOldTree = MerkleTreeUpdater(levels);
    senderOldTree.leaf <== senderOld.out;
    for (var i = 0; i < levels; i++) {
        senderOldTree.pathElements[i] <== senderPathElements[i];
        senderOldTree.pathIndices[i] <== senderPathIndices[i];
    }
    oldRoot === senderOldTree.root;

    // amount, fee < 2^128 and senderBalance < 2^128, so 129 bits is sound
    component lessEq = LessEqThan(129);
    lessEq.in[0] <== amount + fee;
    lessEq.in[1] <== senderBalance;
    lessEq.out === 1;

    // ---- sender: new leaf (owner unchanged) ----
    component senderNew = Leaf();
    senderNew.tokenId <== tokenId;
    senderNew.balance <== senderBalance - amount - fee;
    senderNew.salt <== senderSalt;
    senderNew.nonce <== senderNonce + 1;
    senderNew.ownerHash <== senderOwnerHash;
    newSenderCommitment <== senderNew.out;

    component senderNewTree = MerkleTreeUpdater(levels);
    senderNewTree.leaf <== newSenderCommitment;
    for (var i = 0; i < levels; i++) {
        senderNewTree.pathElements[i] <== senderPathElements[i];
        senderNewTree.pathIndices[i] <== senderPathIndices[i];
    }

    signal midRoot;
    midRoot <== senderNewTree.root;

    // ---- receiver: old leaf must be in midRoot ----
    component receiverOld = Leaf();
    receiverOld.tokenId <== tokenId;
    receiverOld.balance <== receiverBalance;
    receiverOld.salt <== receiverSalt;
    receiverOld.nonce <== receiverNonce;
    receiverOld.ownerHash <== receiverOldOwnerHash;

    component receiverOldTree = MerkleTreeUpdater(levels);
    receiverOldTree.leaf <== receiverOld.out;
    for (var i = 0; i < levels; i++) {
        receiverOldTree.pathElements[i] <== receiverPathElements[i];
        receiverOldTree.pathIndices[i] <== receiverPathIndices[i];
    }
    midRoot === receiverOldTree.root;

    // ---- receiver: new leaf, owned by the receiver key ----
    component receiverNew = Leaf();
    receiverNew.tokenId <== tokenId;
    receiverNew.balance <== receiverBalance + amount;
    receiverNew.salt <== receiverSalt;
    receiverNew.nonce <== receiverNonce + 1;
    receiverNew.ownerHash <== receiverOwnerHash;
    newReceiverCommitment <== receiverNew.out;

    component receiverNewTree = MerkleTreeUpdater(levels);
    receiverNewTree.leaf <== newReceiverCommitment;
    for (var i = 0; i < levels; i++) {
        receiverNewTree.pathElements[i] <== receiverPathElements[i];
        receiverNewTree.pathIndices[i] <== receiverPathIndices[i];
    }

    newRoot <== receiverNewTree.root;
}

component main {public [tokenId, oldRoot]} = Trade(8);
