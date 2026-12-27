---
title: What Is a Liquidity Pool? How Pools Price Your Solana Swaps
subtitle: Most swaps on Solana never meet a buyer or seller. They trade against a pool of two tokens. Here is how a pool sets the price, why pool size matters, and what it means for the quote you see.
description: What is a liquidity pool? How Solana pools on Raydium, Orca and Meteora price a swap, why pool depth drives price impact, and what to check about a token's liquidity.
tags: liquidity pool, what is a liquidity pool, solana liquidity pool, amm, price impact
type: support
keyword: what is a liquidity pool
destination: https://swap.io/learn/how-dex-aggregators-find-better-routes-on-solana/
---

When you swap on Solana, there usually isn't someone on the other side choosing to trade with you. Your tokens go into a liquidity pool, and the pool sends the other token back, at a price set by a formula. Pools are why you can swap almost any token at any hour, and they're also why a quote can look very different from one token to the next.

## A Pool Is Two Tokens and a Formula

A liquidity pool is a program holding reserves of two tokens, such as SOL and USDC. Anyone can trade against it: put one token in, take the other out. The program that runs it is called an automated market maker, or AMM.

The simplest design keeps the two reserves in balance using a constant product: the amount of one token multiplied by the amount of the other stays the same after every trade. When you add SOL and remove USDC, the pool now holds more SOL and less USDC, so SOL becomes slightly cheaper in that pool and USDC slightly more expensive. The price comes from the ratio of what the pool holds, not from an order book.

## Where the Tokens Come From

The reserves are supplied by liquidity providers. They deposit both tokens and earn a share of the fee charged on every swap. That fee, often a fraction of a percent, is already built into the quote you see.

Providers take on their own risks, including impermanent loss: when prices move, the pool rebalances their deposit, and they can end up with less value than if they had simply held the two tokens. That's their trade-off, not something a swapper pays directly.

## Why Pool Size Matters to You

The bigger the reserves compared with your trade, the less your trade moves the price. That movement is price impact.

Swap $100 of SOL into a pool holding millions, and the ratio barely changes. Swap the same amount into a pool holding a few thousand dollars, and you push the price noticeably against yourself before the trade finishes. Same token pair, very different result, purely because of depth.

This is why a new or small token can show a large price impact on a modest trade, and why the minimum received matters most on thin pools.

## Not All Pools Work the Same Way

Solana has several pool designs, and the same pair can exist in many pools at once.

- **Constant-product pools** spread liquidity across every possible price. Simple, but much of the liquidity sits at prices far from where trading happens.
- **Concentrated liquidity pools,** such as Orca Whirlpools and Raydium's CLMM pools, let providers place liquidity in a chosen price range. Near the current price, the pool can behave like a much deeper one.
- **Dynamic liquidity pools,** such as Meteora's DLMM, divide liquidity into price bins and can adjust fees with market activity.

Some routes also trade against market makers who quote their own prices instead of using a pool formula.

## Why a Swap Uses More Than One Pool

Because liquidity is split across many pools and designs, a single pool is rarely the whole picture. Routing software checks several pools and can split your trade between them, or pass it through a middle token, so no single pool takes the full impact. The [guide to how aggregators find routes](https://swap.io/learn/how-dex-aggregators-find-better-routes-on-solana/) explains how those paths are chosen.

## What to Check About a Token's Liquidity

- **Price impact on the swap screen.** It's the quickest read on how deep the pools behind your trade are.
- **The minimum received,** which caps how far the price can move against you.
- **Where liquidity sits.** A token with one small pool behaves very differently from one traded across many deep pools.
- **Whether liquidity can disappear.** On new tokens, providers can withdraw from a pool, leaving very little to trade against.

swap.io, a Solana swap aggregator, compares quotes from multiple routing providers, Jupiter among them, and shows the route and price impact before you confirm.

## Key Takeaways

- A liquidity pool holds two tokens and prices trades from the ratio between them.
- Liquidity providers supply the reserves and earn swap fees.
- Deeper pools mean lower price impact for the same trade.
- Solana has several pool designs, and the same pair often trades in many pools.
- Price impact and minimum received are the two numbers that show pool depth on the swap screen.

## Frequently Asked Questions

**Is a liquidity pool the same as a DEX?**
Not quite. A DEX is the venue, and pools are what many DEXs use to fill trades. Raydium, Orca and Meteora each run their own pools.

**Who sets the price in a liquidity pool?**
The formula does, based on the pool's reserves. Arbitrage traders keep pool prices close to the wider market by trading whenever a pool drifts.

**Can a liquidity pool run out of tokens?**
A constant-product pool can't be fully drained by trading, because the price rises sharply as a reserve shrinks. Providers can withdraw their liquidity, though, which can leave a pool very thin.

**Do I need to provide liquidity to swap?**
No. Swapping only trades against the pool. Providing liquidity is a separate activity with its own risks.
