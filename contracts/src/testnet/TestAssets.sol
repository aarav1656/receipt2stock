// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// Base Sepolia test assets. Coinbase's tokenized stocks, USDC and the Aerodrome router do not exist on Sepolia, so
/// these stand in for them under their own names: "Test USD (Sepolia)" and "Test NVDA share token (Sepolia)".
/// They carry no value and are not the real assets.
contract TestToken is ERC20, Ownable {
    uint8 private immutable DECIMALS;

    constructor(string memory name_, string memory symbol_, uint8 decimals_, address owner_)
        ERC20(name_, symbol_)
        Ownable(owner_)
    {
        DECIMALS = decimals_;
    }

    function decimals() public view override returns (uint8) {
        return DECIMALS;
    }

    function mint(address to, uint256 amount) external onlyOwner {
        _mint(to, amount);
    }
}

/// The swap venue ReceiptBuyer routes through on Sepolia: pulls test USD from the caller and mints the listed test
/// share token to the recipient at a fixed price. Same call shape the buyer makes to a real router (one low level call
/// with the caller's approval), different liquidity.
contract TestSwapVenue is Ownable {
    using SafeERC20 for IERC20;

    IERC20 public immutable USD;
    /// test USD (6 decimals) per whole share token (18 decimals)
    mapping(address stock => uint256 usdPerShare) public price;

    event Swapped(address indexed payer, address indexed stock, address indexed recipient, uint256 usdIn, uint256 stockOut);

    error NoPrice();

    constructor(address usd, address owner_) Ownable(owner_) {
        USD = IERC20(usd);
    }

    function setPrice(address stock, uint256 usdPerShare) external onlyOwner {
        price[stock] = usdPerShare;
    }

    function swap(address stock, uint256 usdIn, address recipient) external returns (uint256 stockOut) {
        uint256 p = price[stock];
        if (p == 0) revert NoPrice();
        USD.safeTransferFrom(msg.sender, address(this), usdIn);
        stockOut = usdIn * 1e18 / p;
        TestToken(stock).mint(recipient, stockOut);
        emit Swapped(msg.sender, stock, recipient, usdIn, stockOut);
    }
}
