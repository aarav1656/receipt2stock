// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test, console} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ReceiptBuyer, SpendPermission, ISpendPermissionManager} from "../src/ReceiptBuyer.sol";

interface IFactory {
    function createAccount(bytes[] calldata owners, uint256 nonce) external payable returns (address);
}

interface ISmartWallet {
    function replaySafeHash(bytes32 hash) external view returns (bytes32);
}

interface IManager {
    function getHash(SpendPermission calldata permission) external view returns (bytes32);
    function revoke(SpendPermission calldata permission) external;
}

/// Real Base mainnet state: real B20 stock tokens, USDC, Coinbase Smart Wallet, SpendPermissionManager and a live
/// KyberSwap route (FermiSwap or Aerodrome liquidity). Needs Foundry >= 1.9.0 for B20 precompiles.
contract ReceiptBuyerForkTest is Test {
    IERC20 constant USDC = IERC20(0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913);
    address constant PERMISSIONS = 0xf85210B21cC50302F477BA56686d2019dC9b67Ad;
    address constant ROUTER = 0x6131B5fae19EA4f9D964eAc0408E4408b66337b5;
    address constant FACTORY = 0xBA5ED110eFDBa3D005bfC882d75358ACBbB85842;
    address constant WHALE = 0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb; // Morpho Blue
    address constant SBUX = 0xb200000000000000000000C3dE197eAC6faA1e64;
    address constant MCD = 0xb200000000000000000000d2f4cf2f7DEBB244BB;

    struct SignatureWrapper {
        uint256 ownerIndex;
        bytes signatureData;
    }

    ReceiptBuyer buyer;
    address account;
    uint256 userKey;
    address agent = makeAddr("receipt-agent");
    SpendPermission permission;
    bytes signature;

    function setUp() public {
        vm.createSelectFork(vm.envOr("BASE_RPC_URL", string("https://mainnet.base.org")));
        buyer = new ReceiptBuyer(address(USDC), PERMISSIONS, ROUTER, address(this), agent);
        address[] memory stocks = new address[](2);
        (stocks[0], stocks[1]) = (SBUX, MCD);
        buyer.setListed(stocks, true);

        address user;
        (user, userKey) = makeAddrAndKey("receipt-user");
        bytes[] memory owners = new bytes[](2);
        (owners[0], owners[1]) = (abi.encode(user), abi.encode(PERMISSIONS));
        account = IFactory(FACTORY).createAccount(owners, uint256(keccak256("receipt2stock")));
        vm.prank(WHALE);
        USDC.transfer(account, 20e6);

        permission = SpendPermission({
            account: account,
            spender: address(buyer),
            token: address(USDC),
            allowance: 8e6,
            period: 7 days,
            start: uint48(block.timestamp - 1),
            end: type(uint48).max,
            salt: 1,
            extraData: ""
        });
        bytes32 digest = ISmartWallet(account).replaySafeHash(IManager(PERMISSIONS).getHash(permission));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(userKey, digest);
        signature = abi.encode(SignatureWrapper(0, abi.encodePacked(r, s, v)));
    }

    function _route(address stock, uint256 usdc) internal returns (bytes memory) {
        string[] memory cmd = new string[](6);
        cmd[0] = "node";
        cmd[1] = "../web/scripts/route.mjs";
        cmd[2] = vm.toString(stock);
        cmd[3] = vm.toString(usdc);
        cmd[4] = vm.toString(address(buyer));
        cmd[5] = vm.toString(account);
        return vm.ffi(cmd);
    }

    function _buy(address stock, uint160 usdc, bytes32 receiptId, uint256 minOut, bytes memory data)
        internal
        returns (uint256)
    {
        vm.prank(agent);
        return buyer.buy(permission, signature, usdc, stock, minOut, receiptId, "latte", data);
    }

    function _assertBuys(address stock) internal {
        uint256 uiBefore = _ui(stock);
        bytes memory data = _route(stock, 2e6);
        vm.skip(data.length == 0); // FermiSwap makers quote stocks such as SBUXc only part of the day
        uint256 out = _buy(stock, 2e6, keccak256("coffee receipt"), 1, data);
        assertEq(USDC.balanceOf(account), 18e6, "usdc spent from the user's wallet");
        assertEq(IERC20(stock).balanceOf(account), out, "stock lands in the user's wallet");
        assertGt(_ui(stock), uiBefore, "balanceOfUI increases");
        assertEq(USDC.balanceOf(address(buyer)), 0, "buyer keeps no usdc");
        assertEq(IERC20(stock).balanceOf(address(buyer)), 0, "buyer keeps no stock");
        console.log("balanceOfUI after $2", _ui(stock));
    }

    function _ui(address stock) internal view returns (uint256) {
        (bool ok, bytes memory ret) = stock.staticcall(abi.encodeWithSignature("balanceOfUI(address)", account));
        require(ok);
        return abi.decode(ret, (uint256));
    }

    function test_fork_coffee_receipt_buys_starbucks() public {
        _assertBuys(SBUX);
    }

    function test_fork_buys_mcdonalds() public {
        _assertBuys(MCD);
    }

    function test_fork_same_receipt_cannot_buy_twice() public {
        _assertBuys(MCD);
        bytes memory data = _route(MCD, 2e6);
        vm.expectRevert(ReceiptBuyer.ReceiptUsed.selector);
        _buy(MCD, 2e6, keccak256("coffee receipt"), 1, data);
    }

    function test_fork_only_agent() public {
        vm.expectRevert(ReceiptBuyer.NotAgent.selector);
        buyer.buy(permission, signature, 1e6, MCD, 1, bytes32(0), "", "");
    }

    function test_fork_cap_listing_and_spender_are_enforced() public {
        vm.expectRevert(ReceiptBuyer.BadAmount.selector);
        _buy(MCD, 5e6 + 1, bytes32(0), 1, "");
        vm.expectRevert(ReceiptBuyer.NotListed.selector);
        _buy(address(USDC), 1e6, bytes32(0), 1, "");
        permission.spender = agent;
        vm.expectRevert(ReceiptBuyer.BadPermission.selector);
        _buy(MCD, 1e6, bytes32(0), 1, "");
    }

    function test_fork_short_fill_reverts_and_keeps_usdc() public {
        bytes memory data = _route(MCD, 2e6);
        vm.expectRevert(ReceiptBuyer.TooLittleStock.selector);
        _buy(MCD, 2e6, bytes32(0), 1e18, data);
        assertEq(USDC.balanceOf(account), 20e6);
    }

    /// A route paying anyone but the user cannot satisfy the balance check.
    function test_fork_agent_cannot_redirect_the_stock() public {
        string[] memory cmd = new string[](6);
        cmd[0] = "node";
        cmd[1] = "../web/scripts/route.mjs";
        cmd[2] = vm.toString(MCD);
        cmd[3] = "2000000";
        cmd[4] = vm.toString(address(buyer));
        cmd[5] = vm.toString(agent);
        bytes memory data = vm.ffi(cmd);
        vm.expectRevert(ReceiptBuyer.TooLittleStock.selector);
        _buy(MCD, 2e6, bytes32(0), 1, data);
    }

    function test_fork_allowance_per_period_and_revoke() public {
        _buy(MCD, 5e6, keccak256("a"), 1, _route(MCD, 5e6));
        bytes memory data = _route(MCD, 5e6);
        vm.expectRevert(); // 10 USDC would exceed the 8 USDC weekly allowance
        _buy(MCD, 5e6, keccak256("b"), 1, data);
        vm.prank(account);
        IManager(PERMISSIONS).revoke(permission);
        data = _route(MCD, 1e6);
        vm.expectRevert(ReceiptBuyer.BadPermission.selector);
        _buy(MCD, 1e6, keccak256("c"), 1, data);
    }

    // ---- any wallet: USDC approval plus a weekly limit, no smart account ----

    function _eoa(uint256 approval, uint256 limit) internal returns (address eoa) {
        eoa = makeAddr("browser-wallet");
        vm.prank(WHALE);
        USDC.transfer(eoa, 20e6);
        vm.startPrank(eoa);
        USDC.approve(address(buyer), approval);
        if (limit != 0) buyer.setWeeklyLimit(limit);
        vm.stopPrank();
        account = eoa; // routes pay the stock to this wallet
    }

    function _pull(address eoa, address stock, uint160 usdc, bytes32 receiptId, bytes memory data) internal {
        vm.prank(agent);
        buyer.buyFromAllowance(eoa, usdc, stock, 1, receiptId, "latte", data);
    }

    function test_fork_eoa_receipt_buys_stock_into_the_wallet() public {
        address eoa = _eoa(20e6, 8e6);
        _pull(eoa, MCD, 2e6, keccak256("a"), _route(MCD, 2e6));
        assertEq(USDC.balanceOf(eoa), 18e6, "usdc pulled from the wallet");
        assertGt(IERC20(MCD).balanceOf(eoa), 0, "stock lands in the wallet");
        assertEq(USDC.balanceOf(address(buyer)), 0, "buyer keeps no usdc");
        assertEq(IERC20(MCD).balanceOf(address(buyer)), 0, "buyer keeps no stock");
        assertEq(buyer.spendable(eoa), 6e6);
    }

    function test_fork_eoa_pull_above_the_weekly_limit_reverts() public {
        address eoa = _eoa(20e6, 8e6);
        _pull(eoa, MCD, 5e6, keccak256("a"), _route(MCD, 5e6));
        bytes memory data = _route(MCD, 5e6);
        vm.expectRevert(ReceiptBuyer.OverWeeklyLimit.selector);
        _pull(eoa, MCD, 5e6, keccak256("b"), data);
        // raising or re-setting the limit does not forget what was spent this week
        vm.prank(eoa);
        buyer.setWeeklyLimit(8e6);
        assertEq(buyer.spendable(eoa), 3e6);
        vm.warp(block.timestamp + 7 days);
        assertEq(buyer.spendable(eoa), 8e6, "a new week starts empty");
    }

    function test_fork_eoa_approval_alone_or_revoked_cannot_be_pulled() public {
        address eoa = _eoa(type(uint256).max, 0);
        vm.expectRevert(ReceiptBuyer.OverWeeklyLimit.selector);
        _pull(eoa, MCD, 1e6, keccak256("a"), "");
        vm.startPrank(eoa);
        buyer.setWeeklyLimit(8e6);
        buyer.revoke();
        vm.stopPrank();
        vm.expectRevert(ReceiptBuyer.OverWeeklyLimit.selector);
        _pull(eoa, MCD, 1e6, keccak256("b"), "");
        assertEq(USDC.balanceOf(eoa), 20e6);
    }

    function test_fork_eoa_same_guards_as_the_permission_path() public {
        address eoa = _eoa(20e6, 20e6);
        vm.expectRevert(ReceiptBuyer.NotAgent.selector);
        buyer.buyFromAllowance(eoa, 1e6, MCD, 1, bytes32(0), "", "");
        vm.expectRevert(ReceiptBuyer.BadAmount.selector);
        _pull(eoa, MCD, 5e6 + 1, bytes32(0), "");
        vm.expectRevert(ReceiptBuyer.NotListed.selector);
        _pull(eoa, address(USDC), 1e6, bytes32(0), "");
        bytes memory data = _route(MCD, 2e6);
        _pull(eoa, MCD, 2e6, keccak256("a"), data);
        vm.expectRevert(ReceiptBuyer.ReceiptUsed.selector);
        _pull(eoa, MCD, 2e6, keccak256("a"), data);
    }

    function test_fork_eoa_agent_cannot_redirect_the_stock() public {
        address eoa = _eoa(20e6, 8e6);
        account = agent; // a route that pays the agent
        bytes memory data = _route(MCD, 2e6);
        vm.expectRevert(ReceiptBuyer.TooLittleStock.selector);
        _pull(eoa, MCD, 2e6, keccak256("a"), data);
        assertEq(USDC.balanceOf(eoa), 20e6);
    }
}
