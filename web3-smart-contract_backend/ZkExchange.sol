pragma solidity ^0.8.0;

interface IVerifier {
    function verifyProof(uint[2] calldata _pA, uint[2][2] calldata _pB, uint[2] calldata _pC, uint[3] calldata _pubSignals) external view returns (bool);
}

contract ZkExchange {
    IVerifier public verifier;
    uint256 public stateRoot;

    constructor(address _verifierAddress) {
        verifier = IVerifier(_verifierAddress);
    }

    function initializeRoot(uint256 initialRoot) public {
        require(stateRoot == 0);
        stateRoot = initialRoot;
    }

    function executeTrade(
        uint[2] calldata pA,
        uint[2][2] calldata pB,
        uint[2] calldata pC,
        uint[3] calldata pubSignals
    ) public {
        uint256 newRoot = pubSignals[0];
        uint256 oldRoot = pubSignals[2];

        require(stateRoot == oldRoot);
        require(verifier.verifyProof(pA, pB, pC, pubSignals));

        stateRoot = newRoot;
    }
}