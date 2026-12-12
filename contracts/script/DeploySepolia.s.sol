// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console} from "forge-std/Script.sol";
import {ReceiptBuyer} from "../src/ReceiptBuyer.sol";
import {TestToken, TestSwapVenue} from "../src/testnet/TestAssets.sol";

/// Base Sepolia deployment: test USD, two test share tokens, a test swap venue and ReceiptBuyer wired to them and to
/// Coinbase's real SpendPermissionManager (same address on Sepolia). Deployer is also owner and agent.
/// forge script script/DeploySepolia.s.sol --rpc-url $RPC --private-key $AGENT_PRIVATE_KEY --broadcast
contract DeploySepolia is Script {
    address constant PERMISSIONS = 0xf85210B21cC50302F477BA56686d2019dC9b67Ad;

    function run() external {
        vm.startBroadcast();
        address me = msg.sender;
        TestToken usd = new TestToken("Test USD (Sepolia)", "tUSD", 6, me);
        TestToken nvda = new TestToken("Test NVDA share token (Sepolia)", "tNVDA", 18, me);
        TestToken tsla = new TestToken("Test TSLA share token (Sepolia)", "tTSLA", 18, me);
        TestSwapVenue venue = new TestSwapVenue(address(usd), me);
        nvda.transferOwnership(address(venue));
        tsla.transferOwnership(address(venue));
        venue.setPrice(address(nvda), 180e6);
        venue.setPrice(address(tsla), 250e6);
        ReceiptBuyer buyer = new ReceiptBuyer(address(usd), PERMISSIONS, address(venue), me, me);
        address[] memory stocks = new address[](2);
        (stocks[0], stocks[1]) = (address(nvda), address(tsla));
        buyer.setListed(stocks, true);
        vm.stopBroadcast();

        console.log("TEST_USD=%s", address(usd));
        console.log("TEST_NVDA=%s", address(nvda));
        console.log("TEST_TSLA=%s", address(tsla));
        console.log("TEST_VENUE=%s", address(venue));
        console.log("RECEIPT_BUYER=%s", address(buyer));
    }
}
