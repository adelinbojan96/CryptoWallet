pragma solidity ^0.8.0;

interface IVerifier {
    function verifyProof(
        uint[2] calldata _pA,
        uint[2][2] calldata _pB,
        uint[2] calldata _pC,
        uint[7] calldata _pubSignals
    ) external view returns (bool);
}

contract ZkPrivacyExchange {
    IVerifier public verifier;
    uint256 public stateRoot;

    mapping(uint256 => uint256) public userCommitments;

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
        uint[7] calldata pubSignals,
        bytes calldata encryptedSenderData,
        bytes calldata encryptedReceiverData
    ) external {
        require(verifier.verifyProof(_pA, _pB, _pC, pubSignals), "Invalid Groth16 proof");
        require(pubSignals[6] == stateRoot, "Root mismatch");

        uint256 newRoot = pubSignals[0];
        uint256 senderId = pubSignals[1];
        uint256 receiverId = pubSignals[2];
        uint256 newSenderCommitment = pubSignals[3];
        uint256 newReceiverCommitment = pubSignals[4];

        stateRoot = newRoot;
        userCommitments[senderId] = newSenderCommitment;
        userCommitments[receiverId] = newReceiverCommitment;

        emit TradeExecuted(senderId, receiverId, stateRoot, encryptedSenderData, encryptedReceiverData);
    }
}
