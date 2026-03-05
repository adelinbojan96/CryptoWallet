// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

interface IVerifier {
    function verifyProof(uint[2] calldata _pA, uint[2][2] calldata _pB, uint[2] calldata _pC, uint[4] calldata _pubSignals) external view returns (bool);
}

contract ZkExchange {
    IVerifier public verifier;
    uint256 public stateRoot;

    constructor(address _verifierAddress) {
        verifier = IVerifier(_verifierAddress);
    }

    function initializeRoot(uint256 initialRoot) public {
        require(stateRoot == 0, "Root already initialized");
        stateRoot = initialRoot;
    }

    function executeTrade(
        uint256[2] memory pA,
        uint256[2][2] memory pB,
        uint256[2] memory pC,
        uint256[4] memory pubSignals
    ) public {
        require(pubSignals[3] == stateRoot, "Invalid old root");

        bool isValid = verifier.verifyProof(pA, pB, pC, pubSignals);
        require(isValid, "ZKP verification failed");

        stateRoot = pubSignals[0];
    }
}
