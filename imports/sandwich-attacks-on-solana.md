---
title: Sandwich Attacks on Solana: How Slippage Limits Them
subtitle: A bot buys just before your swap and sells just after, and you get a worse price within your own slippage limit. How sandwiching works on Solana and the settings that reduce it.
description: Sandwich attacks on Solana explained: how bots profit from your swap, why your slippage setting caps the damage, and practical ways to reduce MEV losses when trading.
tags: sandwich attack solana, solana mev, mev protection solana, slippage, front running crypto
type: support
keyword: sandwich attack solana
destination: https://swap.io/learn/slippage-price-impact-minimum-received/
---

Your swap went through, nothing failed, yet you received noticeably less than the quote. On a busy or thin token, one possible reason is a sandwich attack: a bot traded on both sides of your swap and took the difference. Sandwich attacks on Solana work differently from Ethereum in the details, but the mechanics and the main defence are the same.

## How a Sandwich Attack Works

A sandwich has three transactions, landed in this order:

1. **The front-run.** A bot spots your pending swap and buys the same token just before it, pushing the price up.
2. **Your swap.** It executes at the higher price, as long as that price stays within your slippage limit.
3. **The back-run.** The bot sells right after you, at the price your purchase pushed up.

The bot's profit comes out of your output. You still receive at least your minimum received, but less than you would have without the bot in the way.

## Why It Happens on Solana

Solana doesn't have a public mempool in the way Ethereum does, but transactions still travel through RPC providers, relays and validators before they land in a block. Anyone who can see a pending transaction and influence ordering can try to place trades around it. Sandwiching on Solana has been widely documented, particularly on memecoins and other volatile tokens with thin liquidity.

## Your Slippage Setting Is the Ceiling

A sandwich can only push the price as far as your slippage tolerance allows. If you set 10% slippage on a thin token, a bot can extract up to almost that whole margin. If you set 1%, the most it can take is around 1%, and if it tries for more, your transaction fails instead of filling at a bad price.

That makes slippage both a protection and a trade-off. Too tight and normal price movement causes failed swaps; too loose and you invite sandwiching. The guide on [slippage, price impact and minimum received](https://swap.io/learn/slippage-price-impact-minimum-received/) explains how those three numbers relate, and how to read them before you confirm.

## Practical Ways to Reduce Sandwich Risk

- **Use the lowest slippage that still fills.** Raise it only when swaps actually fail, and in small steps.
- **Be careful with large trades in thin pools.** High price impact leaves more room to extract value. Splitting a large order can help.
- **Use apps that offer protected transaction submission.** Some apps and wallets route transactions through private or MEV-protected paths instead of broadcasting them widely. Check what your app does by default.
- **Avoid swapping into a pump.** The most volatile minutes after a token launches or trends attract the most bots.
- **Check minimum received, not just the estimate.** The minimum is the worst outcome you are agreeing to.

## How to Tell if You Were Sandwiched

Open your swap transaction in a Solana explorer and look at the transactions directly before and after it in the same block. If the same address bought the token immediately before you and sold it immediately after, you were likely sandwiched. Some explorers and analytics sites flag these patterns automatically.

## Comparing Routes Before You Swap

Better routing doesn't stop sandwiching on its own, but a route with lower price impact leaves less room for it. swap.io, a Solana swap aggregator, compares quotes from multiple routing providers and shows the route, price impact and minimum received before you confirm. You can see it on the [SOL to USDC swap screen](https://swap.io/s/SOL-USDC) on swap.io.

## Key Takeaways

- A sandwich attack places a buy before your swap and a sell after it, taking value from your output.
- It happens on Solana too, mostly on volatile and thinly traded tokens.
- Your slippage setting caps how much a sandwich can take.
- Use the lowest slippage that fills, watch price impact and consider protected submission.
- An explorer shows whether the same address traded on both sides of your swap.

## Frequently Asked Questions

**Can a sandwich attack take more than my slippage?**
No. If the price moves beyond your slippage limit, the swap fails instead of filling.

**Does setting very low slippage stop sandwich attacks completely?**
It limits them, but very low slippage also causes more failed swaps when the price moves normally. The aim is the lowest setting that still fills reliably.

**Are small swaps on major pairs at risk?**
Much less. Deep pools and low price impact leave little profit for a sandwich, so bots focus on larger trades in thinner markets.

**What is MEV?**
Maximal extractable value: profit made by reordering, inserting or excluding transactions in a block. Sandwiching is one form of it.
