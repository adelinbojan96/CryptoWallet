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

    // tree operator
    address public owner;

    modifier onlyOwner() {
        require(msg.sender == owner, "Only owner");
        _;
    }

    mapping(uint256 => bytes) public lastEncryptedState;
    mapping(uint256 => bool) public usedNullifiers;

    // account commitments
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
        owner = msg.sender;
    }

    function initializeState(uint256 _root) external onlyOwner {
        stateRoot = _root;
    }

    // seed commitments
    function seedCommitments(
        uint256 startId,
        uint256[] calldata comms
    ) external onlyOwner {
        for (uint256 i = 0; i < comms.length; i++) {
            commitments[startId + i] = comms[i];
        }
    }

    // return all leaves
    function getAllCommitments()
    external
    view
    returns (uint256[256] memory out)
    {
        for (uint256 i = 0; i < 256; i++) {
            out[i] = commitments[i];
        }
    }

    // seed encrypted states
    function seedEncryptedStates(
        uint256 startId,
        bytes[] calldata states
    ) external onlyOwner {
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
        require(
            verifier.verifyProof(_pA, _pB, _pC, pubSignals),
                "REVERT: Invalid Groth16 proof! (Mathematical verification failed)"
        );

        require(
            pubSignals[7] == stateRoot,
            "REVERT: Root mismatch! (Merkle root does not match the blockchain state)"
        );

        uint256 nullifier = pubSignals[5];

        require(
            !usedNullifiers[nullifier],
            "REVERT: Nullifier already used! (Double-spend detected)"
        );

        uint256 newRoot = pubSignals[0];
        uint256 senderId = pubSignals[1];
        uint256 receiverId = pubSignals[2];

        usedNullifiers[nullifier] = true;
        stateRoot = newRoot;

        // update commitments
        commitments[senderId] = pubSignals[3];
        commitments[receiverId] = pubSignals[4];

        // update encrypted states
        lastEncryptedState[senderId] = encryptedSenderData;
        lastEncryptedState[receiverId] = encryptedReceiverData;

        emit TradeExecuted(
            senderId,
            receiverId,
            stateRoot,
            encryptedSenderData,
            encryptedReceiverData
        );
    }

    function getAccountBackup(
        uint256 accountId
    ) external view returns (bytes memory) {
        return lastEncryptedState[accountId];
    }
}
