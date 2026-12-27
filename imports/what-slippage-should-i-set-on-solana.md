---
title: What Slippage Should I Set on Solana? A Practical Guide
subtitle: Typical slippage starting points for stablecoins, major pairs, mid-caps and new tokens, and how to tell when your setting is too tight or too loose.
description: What slippage should I set on Solana? Typical starting points for stablecoins, majors, mid-caps and new tokens, plus the signs your setting is too tight or loose.
tags: what slippage should i set on solana, slippage tolerance solana, minimum received, price impact, solana swap settings
type: support
keyword: what slippage should i set on solana
destination: https://swap.io/learn/slippage-price-impact-minimum-received/
---

Every swap screen on Solana has a slippage setting, and most people either never touch it or set it high once and forget it. Both habits cost money in different ways. What slippage should I set on Solana is a fair question, and the honest answer is that it depends on what you are trading. A setting that suits SOL to USDC is far too loose for a stablecoin swap and far too tight for a token launched this morning.

Slippage tolerance is the most the price can move against you between the quote and execution before the trade cancels itself. Set it too tight and swaps fail. Set it too loose and you accept a worse fill than you needed to, and you give sandwich bots more room to work.

## What Slippage Should I Set on Solana for Each Token Type?

The ranges below are common starting points, not rules. Liquidity changes from hour to hour, so treat them as a first setting to adjust from.

- **Stablecoin to stablecoin** (USDC to USDT): around 0.1%. These pools are deep and prices barely move.
- **Major pairs** (SOL to USDC, SOL to JUP): around 0.5%. Enough room for normal movement without being generous.
- **Established mid-caps**: 0.5% to 1%, depending on how deep the main pool is.
- **New or thin tokens**: often 2% to 5%, and sometimes more on the first hours of a launch. This is where a small test trade matters most.

If a swap fails with a slippage error, raise the setting one step and retry with a fresh quote rather than jumping straight to a high number.

## Auto Slippage

Many interfaces now offer an automatic setting that estimates a tolerance from current volatility and pool depth. It is a sensible default for most trades, especially if you swap many different tokens. Check the minimum received figure it produces anyway: auto settings can widen a lot on volatile tokens.

## How to Tell Your Setting Is Wrong

**Too tight**: swaps fail repeatedly even though you have enough SOL for fees, mostly on fast-moving tokens.

**Too loose**: your fills land close to minimum received rather than the quoted amount, trade after trade. On busy tokens, a wide tolerance is exactly what sandwich bots look for.

The number that ties this together is minimum received. It is the worst case your slippage setting allows, shown in tokens rather than a percentage. The guide on [slippage, price impact and minimum received](https://swap.io/learn/slippage-price-impact-minimum-received/) explains how it is calculated and why price impact is a separate number you should check first.

## Slippage Is Not Price Impact

A high slippage setting does not fix a shallow pool. Price impact is the cost your own order causes by moving the pool's price, and it is already in the quote before slippage applies. If price impact is several percent, the better fix is a smaller order or a different route, not more tolerance. For new tokens, the guide on [trading new and low-liquidity tokens safely](https://swap.io/learn/trading-new-low-liquidity-tokens-safely/) covers how to size trades in thin pools.

## Try It on a Major Pair First

swap.io, a Solana swap aggregator, shows minimum received next to the quote, so you can watch how it moves as you change the setting. Open the [SOL to USDC swap screen](https://swap.io/s/SOL-USDC), try 0.1%, 0.5% and 1%, and compare the minimum received before you trade anything thinner on swap.io or elsewhere.

## Key Takeaways

- The right slippage depends on the token: tight for stablecoins and majors, wider for new or thin tokens.
- Around 0.1% for stablecoin pairs and 0.5% for major pairs are common starting points.
- Raise slippage one step at a time after a failure, with a fresh quote each time.
- Minimum received shows what your setting really allows; check it before every swap.
- High price impact needs a smaller order or a better route, not more slippage.

## Frequently Asked Questions

**Is 1% slippage too high on Solana?**
For stablecoin and major pairs it is more than you usually need. For mid-caps it is often reasonable, and for new tokens it can be too tight.

**Why did my swap fail even with high slippage?**
Slippage is only one cause. Low SOL for fees, an expired transaction or token transfer restrictions can also make a swap fail.

**Does auto slippage protect me from sandwich attacks?**
It keeps tolerance closer to what the market needs, which helps, but it can widen on volatile tokens. Check minimum received.

**Should I change slippage for every trade?**
For different kinds of tokens, yes. Swapping the same major pair repeatedly, one setting is usually fine.
