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

/// The agent can do exactly one thing with a user's allowance: turn at most MAX_USDC of it, once per receipt, into a
/// listed tokenized stock delivered to that same user. Two ways to grant it:
/// a Base Account Spend Permission (buy), or a USDC approval plus a weekly limit from any wallet (buyFromAllowance).
contract ReceiptBuyer is Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint160 public constant MAX_USDC = 5e6;

    IERC20 public immutable USDC;
    ISpendPermissionManager public immutable PERMISSIONS;
    address public immutable ROUTER;

    address public agent;
    mapping(address stock => bool) public listed;
    mapping(address account => mapping(bytes32 receiptId => bool)) public used;
    /// What the agent may pull from an account's USDC approval in one week; only the account sets it.
    mapping(address account => uint256) public weeklyLimit;
    mapping(address account => mapping(uint256 week => uint256)) public spentInWeek;

    event Bought(
        address indexed account,
        address indexed stock,
        bytes32 indexed receiptId,
        uint256 usdcSpent,
        uint256 stockOut,
        string memo
    );

    event WeeklyLimitSet(address indexed account, uint256 amount);

    error OverWeeklyLimit();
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

    function setWeeklyLimit(uint256 amount) public {
        weeklyLimit[msg.sender] = amount;
        emit WeeklyLimitSet(msg.sender, amount);
    }

    /// Stops every pull from the caller's USDC approval.
    function revoke() external {
        setWeeklyLimit(0);
    }

    /// What is left of the account's limit in the current week (weeks turn over every 7 days from the Unix epoch).
    function spendable(address account) public view returns (uint256) {
        uint256 limit = weeklyLimit[account];
        uint256 spent = spentInWeek[account][block.timestamp / 7 days];
        return limit > spent ? limit - spent : 0;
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
        address account = permission.account;
        if (permission.spender != address(this) || permission.token != address(USDC)) revert BadPermission();
        _claim(account, usdcAmount, stock, minStockOut, receiptId);

        uint256 stockBefore = IERC20(stock).balanceOf(account);
        uint256 usdcBefore = USDC.balanceOf(address(this));
        if (signature.length != 0 && !PERMISSIONS.approveWithSignature(permission, signature)) revert BadPermission();
        PERMISSIONS.spend(permission, usdcAmount);
        stockOut = _swap(account, usdcAmount, stock, minStockOut, swapData, stockBefore);
        emit Bought(account, stock, receiptId, usdcAmount - _refund(account, usdcBefore), stockOut, memo);
    }

    /// The same buy for a wallet that approved USDC to this contract and set a weekly limit.
    function buyFromAllowance(
        address account,
        uint160 usdcAmount,
        address stock,
        uint256 minStockOut,
        bytes32 receiptId,
        string calldata memo,
        bytes calldata swapData
    ) external nonReentrant returns (uint256 stockOut) {
        _claim(account, usdcAmount, stock, minStockOut, receiptId);
        if (usdcAmount > spendable(account)) revert OverWeeklyLimit();
        spentInWeek[account][block.timestamp / 7 days] += usdcAmount;

        uint256 stockBefore = IERC20(stock).balanceOf(account);
        uint256 usdcBefore = USDC.balanceOf(address(this));
        USDC.safeTransferFrom(account, address(this), usdcAmount);
        stockOut = _swap(account, usdcAmount, stock, minStockOut, swapData, stockBefore);
        emit Bought(account, stock, receiptId, usdcAmount - _refund(account, usdcBefore), stockOut, memo);
    }

    /// The checks both paths share; marks the receipt id used.
    function _claim(address account, uint160 usdcAmount, address stock, uint256 minStockOut, bytes32 receiptId)
        private
    {
        if (msg.sender != agent) revert NotAgent();
        if (usdcAmount == 0 || usdcAmount > MAX_USDC || minStockOut == 0) revert BadAmount();
        if (!listed[stock]) revert NotListed();
        if (used[account][receiptId]) revert ReceiptUsed();
        used[account][receiptId] = true;
    }

    function _swap(
        address account,
        uint160 usdcAmount,
        address stock,
        uint256 minStockOut,
        bytes calldata swapData,
        uint256 stockBefore
    ) private returns (uint256 stockOut) {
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
    }

    function _refund(address account, uint256 usdcBefore) private returns (uint256 unspent) {
        unspent = USDC.balanceOf(address(this)) - usdcBefore;
        if (unspent != 0) USDC.safeTransfer(account, unspent);
    }
}
