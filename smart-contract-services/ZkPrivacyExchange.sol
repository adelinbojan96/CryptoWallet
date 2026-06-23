pragma solidity ^0.8.0;

interface IVerifier {
    function verifyProof(
        uint[2] calldata _pA,
        uint[2][2] calldata _pB,
        uint[2] calldata _pC,
        uint[8] calldata _pubSignals
    ) external view returns (bool);
}

contract ZkPrivacyExchange {
    IVerifier public verifier;
    uint256 public stateRoot;

    mapping(uint256 => bytes) public lastEncryptedState;
    mapping(uint256 => bool) public usedNullifiers;

    // account_id -> leaf commitment. This is what makes the blockchain the
    // source of truth for the Merkle tree: anyone can read all 256 leaves
    // from here and rebuild the tree without trusting an off-chain database.
    // Commitments are hiding Poseidon hashes, so publishing them leaks nothing.
    mapping(uint256 => uint256) public commitments;

    event TradeExecuted(
        uint256 indexed senderId,
        uint256 indexed receiverId,
        uint256 newRoot,
        bytes encryptedSenderData,
        bytes encryptedReceiverData
    );

    constructor(address _verifierAddress) {
        verifier = IVerifier(_verifierAddress);
    }

    function initializeState(uint256 _root) external {
        stateRoot = _root;
    }

    // Seed the initial leaf commitments on-chain (called once after a reset,
    // in chunks to stay under the block gas limit). Empty user slots carry a
    // unique random-salt commitment, so they cannot be derived on-chain and
    // must be published here for the tree to be reconstructible from the chain.
    // NOTE: intentionally unguarded to match the existing operator-trust model
    // of initializeState; add an onlyOwner guard before any public deployment.
    function seedCommitments(uint256 startId, uint256[] calldata comms) external {
        for (uint256 i = 0; i < comms.length; i++) {
            commitments[startId + i] = comms[i];
        }
    }

    // Returns all 256 leaves in account_id order — a drop-in, chain-native
    // replacement for the old MongoDB /merkle-leaves/ query.
    function getAllCommitments() external view returns (uint256[256] memory out) {
        for (uint256 i = 0; i < 256; i++) {
            out[i] = commitments[i];
        }
    }

    // Seed the initial per-account encrypted states on-chain (called once after a
    // reset, in chunks). executePrivateTrade only writes lastEncryptedState for the
    // two slots a trade touches, so without this the initial pool balances and the
    // empty slots' secret salts would have no on-chain home. Publishing them here is
    // what lets the operator drop MongoDB and treat the chain as the sole database.
    // NOTE: unguarded to match initializeState/seedCommitments; add onlyOwner before
    // any public deployment.
    function seedEncryptedStates(uint256 startId, bytes[] calldata states) external {
        for (uint256 i = 0; i < states.length; i++) {
            lastEncryptedState[startId + i] = states[i];
        }
    }

    function executePrivateTrade(
        uint[2] calldata _pA,
        uint[2][2] calldata _pB,
        uint[2] calldata _pC,
        uint[8] calldata pubSignals,
        bytes calldata encryptedSenderData,
        bytes calldata encryptedReceiverData
    ) external {
        require(verifier.verifyProof(_pA, _pB, _pC, pubSignals), "REVERT: Invalid Groth16 proof! (Matematica a picat)");
        require(pubSignals[7] == stateRoot, "REVERT: Root mismatch! (Radacina din Mongo nu bate cu cea din Blockchain)");
        uint256 nullifier = pubSignals[5];
        require(!usedNullifiers[nullifier], "REVERT: Nullifier deja folosit! (Double-spend detectat)");

        uint256 newRoot = pubSignals[0];
        uint256 senderId = pubSignals[1];
        uint256 receiverId = pubSignals[2];

        usedNullifiers[nullifier] = true;
        stateRoot = newRoot;

        // Keep the on-chain leaf set in sync with the new root. These two
        // commitments are the only leaves a trade changes (pubSignals[3]/[4]).
        commitments[senderId] = pubSignals[3];
        commitments[receiverId] = pubSignals[4];

        lastEncryptedState[senderId] = encryptedSenderData;
        lastEncryptedState[receiverId] = encryptedReceiverData;

        emit TradeExecuted(senderId, receiverId, stateRoot, encryptedSenderData, encryptedReceiverData);
    }

    function getAccountBackup(uint256 accountId) external view returns (bytes memory) {
        return lastEncryptedState[accountId];
    }
}
