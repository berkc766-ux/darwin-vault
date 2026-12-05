// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IEntropyConsumer {
    function _entropyCallback(uint64 sequenceNumber, address provider, bytes32 randomNumber) external;
}

/// Test double for Pyth Entropy v2: records requests, and `reveal` delivers the callback.
contract MockEntropy {
    uint128 public fee = 0.01 ether;
    uint64 public sequence;
    mapping(uint64 => address) public requester;

    function getFeeV2() external view returns (uint128) {
        return fee;
    }

    function requestV2() external payable returns (uint64) {
        require(msg.value >= fee, "fee");
        requester[++sequence] = msg.sender;
        return sequence;
    }

    function reveal(uint64 sequenceNumber, bytes32 randomNumber) external {
        IEntropyConsumer(requester[sequenceNumber])._entropyCallback(sequenceNumber, address(this), randomNumber);
    }
}
