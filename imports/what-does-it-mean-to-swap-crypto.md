---
title: What Does It Mean to Swap Crypto? Swap vs Trade vs Exchange
subtitle: "Swap" gets used for almost any crypto trade, but a swap from your own wallet works differently from buying on an exchange. What actually happens when you swap one token for another, and what to check first.
description: What it means to swap crypto: how a token swap from your wallet differs from trading on an exchange, what happens on-chain, and what to check before you confirm.
tags: swap crypto, token swap, what is a crypto swap, swap vs trade, swap tokens
type: support
keyword: swap crypto
destination: https://swap.io/learn/dex-vs-aggregator-vs-bridge-vs-cex/
---

"Swap" has become the everyday word for trading one token for another, but it covers two very different things. On an exchange account, a swap is an internal trade against the exchange's order book or a market maker. From your own wallet, a swap is an on-chain transaction against liquidity pools, and nobody holds your funds at any point. Knowing which one you're doing tells you who you're trusting, what you pay and what can go wrong.

## Swap, Trade and Exchange: The Short Version

- **Trade** is the general term: giving up one asset to get another.
- **Exchange** usually means a company (Coinbase, Kraken, Binance) that holds your deposit and matches your order on its own books.
- **Swap**, in DeFi, means trading tokens directly from a self-custody wallet through on-chain liquidity, with no deposit and no account.

Exchanges also use "swap" or "convert" for instant trades inside their apps, which is where the confusion comes from. The difference that matters is custody: on an exchange the company holds the tokens until you withdraw; in a wallet swap they never leave your control except for the trade itself.

## What Happens When You Swap From a Wallet

1. You pick the token you have and the token you want.
2. The app asks liquidity pools, or a router that searches many pools, for a quote.
3. You see an estimated output, a minimum received and the price impact.
4. Your wallet asks you to sign one transaction.
5. The transaction lands on-chain: your tokens go into the pool and the other token comes out to your wallet in the same step. If the price moves past your slippage limit first, the whole transaction fails and you keep your original tokens, minus the network fee.

On Solana this usually settles in seconds and the network fee is a fraction of a cent, though priority fees rise when the network is busy.

## DEX vs Aggregator: Where the Quote Comes From

A decentralised exchange (DEX) runs its own pools. An aggregator doesn't hold liquidity: it compares routes across many DEXs and pools, and can split one swap across several of them. The [comparison of DEXs, aggregators, bridges and exchanges](https://swap.io/learn/dex-vs-aggregator-vs-bridge-vs-cex/) covers when each one fits, including moving tokens between chains.

## What You Pay When You Swap

- **Network fee:** the base Solana fee plus any priority fee.
- **Pool fees:** each pool on the route takes a small percentage, already reflected in the quote.
- **Price impact:** larger trades in thinner pools move the price against you.
- **App fees:** some interfaces add a fee on top; it should be shown before you sign.

## What to Check Before You Confirm

- **The token address,** not just the name or logo. Copies of popular tokens are common.
- **Minimum received,** the worst outcome you're agreeing to.
- **Price impact.** A few percent or more means the pool is thin for your trade size.
- **Slippage setting.** Wide settings make failed swaps rarer but leave room for sandwich bots.
- **What your wallet shows** in the signing prompt: the tokens and amounts should match the swap screen.

## Comparing Swap Routes

swap.io, a Solana swap aggregator, compares quotes from multiple routing providers, Jupiter among them, and shows the route, price impact and minimum received before you confirm. You can see it on the [SOL to USDC swap screen](https://swap.io/s/SOL-USDC) on swap.io.

## Key Takeaways

- "Swap" in DeFi means trading tokens from your own wallet through on-chain liquidity.
- Exchange "swaps" happen inside a custodial account; wallet swaps never hand over custody.
- A wallet swap is one transaction: it either completes within your limits or fails.
- Costs are the network fee, pool fees, price impact and any app fee.
- Check the token address, minimum received and price impact before signing.

## Frequently Asked Questions

**Is swapping crypto the same as selling it?**
In practice, swapping a token for a stablecoin such as USDC is selling it for a dollar-pegged token. Many tax authorities treat a swap as a disposal, so keep records.

**Do I need an account to swap crypto?**
Not for a wallet swap. You need a self-custody wallet holding the token and a little SOL for fees.

**Can a swap be reversed?**
No. Once the transaction lands it is final. You can swap back, but at the new price and with fees again.

**Why did I get less than the estimate?**
The estimate assumes the price at the moment of the quote. If it moved before your transaction landed, you get less, but never below your minimum received.
