pragma solidity ^0.8.0;

interface IVerifier {
    function verifyProof(uint[2] calldata _pA, uint[2][2] calldata _pB, uint[2] calldata _pC, uint[7] calldata _pubSignals) external view returns (bool);
}

contract ZkExchange {
    IVerifier public verifier;
    uint256 public stateRoot;
    bool public isInitialized;

    event TradeExecuted(uint256 indexed senderId, uint256 indexed receiverId, uint256 tokenId, uint256 amount, uint256 fee, uint256 newRoot);

    constructor(address _verifierAddress) {
        verifier = IVerifier(_verifierAddress);
    }

    function initializeRoot(uint256 _root) external {
        require(!isInitialized, "Root already initialized");
        stateRoot = _root;
        isInitialized = true;
    }

    function executeTrade(uint[2] calldata _pA, uint[2][2] calldata _pB, uint[2] calldata _pC, uint[7] calldata pubSignals) external {
        require(isInitialized, "Contract not initialized");

        require(pubSignals[6] == stateRoot, "Invalid old root");

        require(verifier.verifyProof(_pA, _pB, _pC, pubSignals), "Invalid zero-knowledge proof");

        stateRoot = pubSignals[0];

        //senderId[1], receiverId[2], tokenId[3], amount[4], fee[5], newRoot[0]
        emit TradeExecuted(pubSignals[1], pubSignals[2], pubSignals[3], pubSignals[4], pubSignals[5], pubSignals[0]);
    }
}
