---
title: Solana Priority Fees Explained: When to Raise Them
subtitle: Every Solana transaction pays a tiny base fee. During busy periods, an optional priority fee helps a swap get included sooner. Here is how it works and when it's worth adjusting.
description: What Solana priority fees are, how they differ from the base fee, how they're calculated from compute units, and when raising them helps a swap land during congestion.
tags: solana priority fee, solana gas fee, solana transaction fee, compute units, solana congestion
type: support
keyword: solana priority fee
destination: https://swap.io/learn/how-to-swap-tokens-on-solana/
---

Solana fees are usually so small that people never look at them. Then the network gets busy, a swap keeps failing or expiring, and a setting called "priority fee" suddenly matters. Here's what it is and how to use it without paying more than you need.

## Two Parts of a Solana Fee

**The base fee** is fixed: 5,000 lamports (0.000005 SOL) per signature. A typical swap has one signature, so the base fee is a fraction of a cent.

**The priority fee** is optional. It's an extra amount you offer so the validator producing the next block has a reason to include your transaction ahead of others. When the network is quiet, it barely matters. When many transactions compete for the same accounts, such as a popular token's pools, it can decide whether yours lands.

## How the Priority Fee Is Calculated

A transaction declares how much computation it may use, measured in **compute units**, and a **price per compute unit**, set in micro-lamports.

Priority fee = compute unit limit × price per compute unit

A swap through several pools uses more compute units than a simple transfer, so the same price per unit costs more on a complex route. Most wallets and swap apps set both numbers automatically, based on recent network conditions.

## When Raising It Helps

- **Your swap keeps expiring** with "blockhash not found" during a busy period.
- **You're trading a token that's suddenly popular,** so many transactions touch the same pools.
- **Timing matters,** for example when you need the swap to land before conditions change.

## When It Doesn't Help

- **Slippage failures.** If the swap fails because the price moved past your minimum received, a higher priority fee won't fix that. Review your slippage setting instead.
- **Not enough SOL.** If the wallet can't cover fees and token account rent, the swap fails regardless.
- **A quiet network.** Paying extra when blocks aren't full mostly just costs more.

Raising the fee improves your chances. It doesn't guarantee inclusion.

## Practical Settings

- Leave the app's **automatic** priority setting on for normal swaps.
- If swaps fail during congestion, step up one level, such as "fast" or "turbo," rather than jumping to the maximum.
- Check the fee shown in your wallet prompt before approving.
- Keep a small SOL buffer, since priority fees are paid in SOL.

swap.io, a Solana swap aggregator, compares quotes from multiple routing providers, Jupiter among them, and shows the route and minimum received before you confirm. The [guide to swapping tokens on Solana](https://swap.io/learn/how-to-swap-tokens-on-solana/) walks through the full swap screen.

## Key Takeaways

- The base fee is fixed and tiny. The priority fee is optional and variable.
- Priority fee = compute units × price per unit.
- Raise it when transactions expire during congestion, not for slippage failures.
- Higher fees improve your chances but never guarantee inclusion.

## Frequently Asked Questions

**Do failed Solana transactions still pay fees?**
Yes. A transaction that is processed but fails still pays its base fee and priority fee. One that expires before being processed pays nothing.

**Who receives the priority fee?**
The validator that includes the transaction in a block.

**Is a priority fee the same as a Jito tip?**
No. A Jito tip is a separate payment used by some apps to route transactions through Jito's block engine. Both aim to improve inclusion, through different mechanisms.

**Why is my priority fee higher on some swaps?**
Routes through more pools use more compute units, and busier periods raise the price per unit that apps set automatically.
