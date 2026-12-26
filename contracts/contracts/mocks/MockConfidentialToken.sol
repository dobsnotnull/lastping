// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IConfidentialToken} from "../interfaces/IConfidentialToken.sol";

/// @notice Test-only stand-in for cUSDCMock. Like the real token, a transfer the sender cannot
/// afford moves an encrypted zero instead of reverting.
contract MockConfidentialToken is IConfidentialToken, ZamaBscConfig {
    mapping(address => euint64) private _balances;
    mapping(address => mapping(address => uint48)) private _operators;

    error Unauthorized();

    function mint(address to, uint64 amount) external {
        euint64 balance = FHE.isInitialized(_balances[to]) ? _balances[to] : FHE.asEuint64(0);
        _set(to, FHE.add(balance, amount));
    }

    function setOperator(address operator, uint48 until) external {
        _operators[msg.sender][operator] = until;
    }

    function confidentialBalanceOf(address account) external view returns (euint64) {
        return _balances[account];
    }

    function confidentialTransfer(address to, euint64 amount) external returns (euint64) {
        return _move(msg.sender, to, amount);
    }

    function confidentialTransferFrom(address from, address to, euint64 amount) external returns (euint64) {
        if (msg.sender != from && block.timestamp > _operators[from][msg.sender]) revert Unauthorized();
        return _move(from, to, amount);
    }

    function _move(address from, address to, euint64 amount) private returns (euint64 moved) {
        if (!FHE.isSenderAllowed(amount)) revert Unauthorized();
        euint64 fromBalance = FHE.isInitialized(_balances[from]) ? _balances[from] : FHE.asEuint64(0);
        ebool enough = FHE.ge(fromBalance, amount);
        moved = FHE.select(enough, amount, FHE.asEuint64(0));
        _set(from, FHE.sub(fromBalance, moved));
        euint64 toBalance = FHE.isInitialized(_balances[to]) ? _balances[to] : FHE.asEuint64(0);
        _set(to, FHE.add(toBalance, moved));
        FHE.allow(moved, from);
        FHE.allow(moved, to);
        FHE.allowTransient(moved, msg.sender);
    }

    function _set(address account, euint64 balance) private {
        _balances[account] = balance;
        FHE.allowThis(balance);
        FHE.allow(balance, account);
    }
}
