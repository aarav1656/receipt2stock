// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

struct SpendPermission {
    address account;
    address spender;
    address token;
    uint160 allowance;
    uint48 period;
    uint48 start;
    uint48 end;
    uint256 salt;
    bytes extraData;
}

interface ISpendPermissionManager {
    function approveWithSignature(SpendPermission calldata permission, bytes calldata signature) external returns (bool);
    function spend(SpendPermission calldata permission, uint160 value) external;
}

/// The spender of a Base Account Spend Permission. The agent can do exactly one thing with a user's allowance:
/// turn at most MAX_USDC of it, once per receipt, into a listed tokenized stock delivered to that same user.
contract ReceiptBuyer is Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint160 public constant MAX_USDC = 5e6;

    IERC20 public immutable USDC;
    ISpendPermissionManager public immutable PERMISSIONS;
    address public immutable ROUTER;

    address public agent;
    mapping(address stock => bool) public listed;
    mapping(address account => mapping(bytes32 receiptId => bool)) public used;

    event Bought(
        address indexed account,
        address indexed stock,
        bytes32 indexed receiptId,
        uint256 usdcSpent,
        uint256 stockOut,
        string memo
    );

    error NotAgent();
    error BadPermission();
    error BadAmount();
    error NotListed();
    error ReceiptUsed();
    error TooLittleStock();

    constructor(address usdc, address permissions, address router, address owner_, address agent_) Ownable(owner_) {
        USDC = IERC20(usdc);
        PERMISSIONS = ISpendPermissionManager(permissions);
        ROUTER = router;
        agent = agent_;
    }

    function setAgent(address agent_) external onlyOwner {
        agent = agent_;
    }

    function setListed(address[] calldata stocks, bool on) external onlyOwner {
        for (uint256 i; i < stocks.length; ++i) {
            listed[stocks[i]] = on;
        }
    }

    /// signature is the user's EIP-712 spend permission; empty once the permission is approved onchain.
    function buy(
        SpendPermission calldata permission,
        bytes calldata signature,
        uint160 usdcAmount,
        address stock,
        uint256 minStockOut,
        bytes32 receiptId,
        string calldata memo,
        bytes calldata swapData
    ) external nonReentrant returns (uint256 stockOut) {
        if (msg.sender != agent) revert NotAgent();
        address account = permission.account;
        if (permission.spender != address(this) || permission.token != address(USDC)) revert BadPermission();
        if (usdcAmount == 0 || usdcAmount > MAX_USDC || minStockOut == 0) revert BadAmount();
        if (!listed[stock]) revert NotListed();
        if (used[account][receiptId]) revert ReceiptUsed();
        used[account][receiptId] = true;

        uint256 stockBefore = IERC20(stock).balanceOf(account);
        uint256 usdcBefore = USDC.balanceOf(address(this));
        if (signature.length != 0 && !PERMISSIONS.approveWithSignature(permission, signature)) revert BadPermission();
        PERMISSIONS.spend(permission, usdcAmount);

        USDC.forceApprove(ROUTER, usdcAmount);
        (bool ok, bytes memory ret) = ROUTER.call(swapData);
        if (!ok) {
            assembly ("memory-safe") {
                revert(add(ret, 32), mload(ret))
            }
        }
        USDC.forceApprove(ROUTER, 0);

        stockOut = IERC20(stock).balanceOf(account) - stockBefore;
        if (stockOut < minStockOut) revert TooLittleStock();

        uint256 unspent = USDC.balanceOf(address(this)) - usdcBefore;
        if (unspent != 0) USDC.safeTransfer(account, unspent);
        emit Bought(account, stock, receiptId, usdcAmount - unspent, stockOut, memo);
    }
}
