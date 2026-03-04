pragma solidity ^0.8.0;

contract Storage {
    address public owner;

    constructor(){
        owner = msg.sender;
    }

    receive() external payable {}

    function getBalance() public view returns (uint256){
        return address(this).balance;
    }

    function withdraw(uint256 _amount) public {
        require(msg.sender == owner);
        require(address(this).balance >= _amount);
        payable(owner).transfer(_amount);
    }
}