---
title: Why Did My Solana Swap Fail? 7 Causes and How to Fix Them
subtitle: A failed Solana swap almost always has one of seven causes, and most of them take seconds to fix once you know which one you hit.
description: Why did my Solana swap fail? The seven usual causes, from slippage limits and low SOL to expired blockhashes and congestion, and how to fix each one fast.
tags: solana swap failed, slippage tolerance exceeded, solana transaction failed, priority fee, swap tokens solana
type: support
keyword: why did my solana swap fail
destination: https://swap.io/learn/slippage-price-impact-minimum-received/
---

You hit Swap on Solana, approve in your wallet, and a red "transaction failed" banner appears. Why did my Solana swap fail is one of the most searched questions from new traders, and the answer is reassuring: your tokens are still where they were. A failed transaction changes nothing except the small network fee it burns. The useful question is which of seven causes you ran into, because each one has a different fix.

## 1. Why Did My Solana Swap Fail? Usually Slippage

Slippage is the most common reason a Solana swap fails. The price moved between the quote and execution by more than your slippage setting allowed, so the program cancelled the trade to protect you. That is the setting doing its job, not a bug.

Before you retry, look at two numbers on the quote: minimum received and price impact. On swap.io, a Solana swap aggregator, both sit under the quote before you sign, as they do on most swap screens. If minimum received is close to the quoted amount on a fast-moving token, the trade had very little room to move.

The fix is not to crank slippage to 10%. Retry first, since prices often settle within seconds. If it keeps failing on a volatile token, raise tolerance a little at a time and watch the minimum received figure as you do. The guide on [slippage, price impact and minimum received](https://swap.io/learn/slippage-price-impact-minimum-received/) explains how far is reasonable and what a wide setting exposes you to.

## 2. Not enough SOL left for fees and rent

Every transaction pays its fee in SOL, whatever tokens you are swapping. Receiving a token you have never held also needs a new token account, which locks a small [rent deposit](https://solana.com/docs/core/fees) of roughly 0.002 SOL. Swap your entire SOL balance into something else and the next transaction has nothing to pay with.

Keep a buffer of around 0.01 to 0.05 SOL in the wallet at all times.

## 3. The blockhash expired

A Solana transaction carries a recent blockhash and is only valid for a short window, roughly a minute. If you leave the wallet approval open while you check something else, the transaction can expire before it lands. Close it, get a fresh quote and sign again straight away.

## 4. The network is busy

During heavy activity, transactions compete for space in each block. A swap sent without a priority fee can sit unconfirmed until it expires. Most interfaces let you add a priority fee or pick a faster mode; a small one is usually enough to get through.

## 5. The route changed under you

Aggregators build a route across several pools. If one of those pools moves sharply, or its liquidity is pulled, the route that was valid when quoted can fail at execution. A fresh quote builds a new route. Splitting a large order into two smaller ones also reduces how much each pool has to absorb.

## 6. The token has restrictions

Some tokens carry rules that block or tax transfers: a freeze authority that can lock accounts, or a [Token-2022 transfer fee](https://spl.solana.com/token-2022/extensions) that changes what arrives. A swap that fails on one specific token while others go through is often a sign of this. The guide on [trading new and low-liquidity tokens safely](https://swap.io/learn/trading-new-low-liquidity-tokens-safely/) covers what to check before you try again.

## 7. The wallet or app is out of date

Old wallet versions sometimes cannot sign newer transaction formats. Update the wallet extension or app, reload the page and reconnect.

## Ready to Try Again?

Once you know which cause you hit, a retry usually works. Get a fresh quote, check minimum received and the route, and sign straight away. The [SOL to USDC swap screen](https://swap.io/s/SOL-USDC) on swap.io is a quick place to test with a small amount before you repeat a larger trade.

## Key Takeaways

- A failed Solana swap leaves your tokens untouched; only the small network fee is spent.
- Slippage limits are the most common cause, and retrying with a fresh quote often fixes it.
- Keep 0.01 to 0.05 SOL for fees and new token accounts.
- Sign quickly to avoid expired blockhashes, and add a small priority fee when the network is busy.
- Repeated failures on one token can mean transfer restrictions, so check the token before retrying.

## Frequently Asked Questions

**Did I lose my tokens when the swap failed?**
No. A failed transaction does not move tokens. You only pay the network fee, usually a fraction of a cent.

**Should I just raise slippage until it works?**
Not by much. A wide setting lets the trade fill at a much worse price. Retry first, then raise it in small steps while watching minimum received.

**Why does my swap fail only on one token?**
That token may have a freeze authority, a transfer fee or very thin liquidity. Check it before trying again.

**How much SOL should I keep in my wallet?**
Around 0.01 to 0.05 SOL covers fees for many swaps plus the rent deposit for a few new token accounts.
