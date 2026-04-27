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

    function executePrivateTrade(
        uint[2] calldata _pA,
        uint[2][2] calldata _pB,
        uint[2] calldata _pC,
        uint[8] calldata pubSignals,
        bytes calldata encryptedSenderData,
        bytes calldata encryptedReceiverData
    ) external {
        // ERROR LOG 1: Chei gresite
        require(verifier.verifyProof(_pA, _pB, _pC, pubSignals), "REVERT: Invalid Groth16 proof! (Matematica a picat)");

        // ERROR LOG 2: Root-ul nu bate (cel mai frecvent cand uiti sa dai reset_system.py)
        require(pubSignals[7] == stateRoot, "REVERT: Root mismatch! (Radacina din Mongo nu bate cu cea din Blockchain)");

        // ERROR LOG 3: Double spend
        uint256 nullifier = pubSignals[5];
        require(!usedNullifiers[nullifier], "REVERT: Nullifier deja folosit! (Double-spend detectat)");

        uint256 newRoot = pubSignals[0];
        uint256 senderId = pubSignals[1];
        uint256 receiverId = pubSignals[2];

        usedNullifiers[nullifier] = true;
        stateRoot = newRoot;

        lastEncryptedState[senderId] = encryptedSenderData;
        lastEncryptedState[receiverId] = encryptedReceiverData;

        emit TradeExecuted(senderId, receiverId, stateRoot, encryptedSenderData, encryptedReceiverData);
    }

    function getAccountBackup(uint256 accountId) external view returns (bytes memory) {
        return lastEncryptedState[accountId];
    }
}
