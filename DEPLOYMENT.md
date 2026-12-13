# Sliver deployments

This file is the canonical list of deployed contract addresses for Sliver. Every new deployment is added here.

## Base mainnet (chain id 8453)

Addresses are recorded here at deploy.

## Base Sepolia (chain id 84532)

The product contract is source verified on Sourcify. Coinbase tokenized stocks are not on Sepolia, so it runs against Sepolia test tokens with the same interfaces.

| Contract | Address | Explorer | Kind |
|---|---|---|---|
| ReceiptBuyer | 0x039f99dDf84AE51C18d320180ff45E0412A1A3Bf | [view](https://sepolia.basescan.org/address/0x039f99dDf84AE51C18d320180ff45E0412A1A3Bf) | product contract, Sourcify exact_match |
| Test USD (Sepolia), tUSD, 6 dec | 0x17905d0D652158970d262E5f9Bc1bB5f72Eb27Ec | [view](https://sepolia.basescan.org/address/0x17905d0D652158970d262E5f9Bc1bB5f72Eb27Ec) | test asset |
| Test NVDA share token (Sepolia), tNVDA | 0xb7d2cb5f8BA6E88111b4Df0C28b535ad8b161635 | [view](https://sepolia.basescan.org/address/0xb7d2cb5f8BA6E88111b4Df0C28b535ad8b161635) | test asset |
| Test TSLA share token (Sepolia), tTSLA | 0xdF14Ca42FBFb79b5bdd9E3E85BC4327A33BfFE20 | [view](https://sepolia.basescan.org/address/0xdF14Ca42FBFb79b5bdd9E3E85BC4327A33BfFE20) | test asset |
| TestSwapVenue (fixed price: 180 tUSD per tNVDA, 250 tUSD per tTSLA) | 0x85Ea62c5e5cCb7e5DD36c3AadCFE87E9178503c8 | [view](https://sepolia.basescan.org/address/0x85Ea62c5e5cCb7e5DD36c3AadCFE87E9178503c8) | test asset, plays the router |
| Coinbase SpendPermissionManager | 0xf85210B21cC50302F477BA56686d2019dC9b67Ad | [view](https://sepolia.basescan.org/address/0xf85210B21cC50302F477BA56686d2019dC9b67Ad) | real, same address as mainnet; the allowance path does not call it |
