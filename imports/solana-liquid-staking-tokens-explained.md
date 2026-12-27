---
title: Solana Liquid Staking Tokens Explained: JitoSOL, mSOL and More
subtitle: Liquid staking tokens let you stake SOL and still hold something you can swap. How they work, why their price drifts above SOL, and what to check before swapping into one.
description: Solana liquid staking tokens explained: how JitoSOL, mSOL and other LSTs work, why they trade above SOL, how to swap in and out, and the risks to check first.
tags: solana liquid staking tokens, jitosol, msol, liquid staking solana, swap sol to lst
type: support
keyword: solana liquid staking tokens
destination: https://swap.io/learn/trading-new-low-liquidity-tokens-safely/
---

Staking SOL directly ties it up: the stake earns rewards, but you can't trade it, and getting it back takes until the end of an epoch. Solana liquid staking tokens remove that trade-off. You stake SOL through a stake pool and receive a token in return, such as JitoSOL, mSOL, bSOL or JupSOL, that represents your staked SOL and can be swapped like any other token.

This piece explains how they work and what to check before swapping into one. It is not a recommendation to stake or to hold any particular token.

## How Liquid Staking Tokens Work

A liquid staking protocol runs a stake pool. When you deposit SOL, the pool delegates it to a set of validators and mints you a liquid staking token (LST). The SOL stays staked and keeps earning rewards; the LST is your claim on it.

Most Solana LSTs don't increase in number as rewards come in. Instead, each token becomes worth more SOL over time. If 1 JitoSOL is redeemable for 1.10 SOL today, it will be redeemable for slightly more next epoch. That is why LSTs usually trade above 1 SOL, and why the gap widens slowly the longer a token has existed.

## The Main Solana LSTs

Several protocols issue LSTs on Solana, each with its own validator set and fee structure:

- **JitoSOL** from Jito, which also passes MEV rewards from its validators to holders.
- **mSOL** from Marinade, one of the oldest Solana stake pools.
- **JupSOL** from Jupiter, staked to Jupiter's validator.
- **bSOL** from BlazeStake.
- **INF** from Sanctum, which holds a basket of other LSTs.

Sanctum also issues infrastructure that lets smaller LSTs share liquidity, so many newer tokens can be swapped even when their own pools are small.

## Getting In and Out: Swap or Stake Pool

There are two ways to turn SOL into an LST and back.

**Through the stake pool.** You deposit SOL directly and receive the LST at the pool's current rate. Going the other way, a delayed unstake returns SOL at the end of the epoch, which takes roughly two to three days.

**Through a swap.** You swap SOL for the LST, or the LST back to SOL, at the market price. It is instant, but the price may sit slightly below the redemption rate, especially when many holders want to exit at once. Swap routes for LSTs often include stake pool deposits as well as trading pools, so an aggregator can sometimes match the pool rate.

For large amounts, compare the swap quote with the pool's redemption rate before choosing. The [guide to trading new and low-liquidity tokens more safely](https://swap.io/learn/trading-new-low-liquidity-tokens-safely/) explains how to judge whether a token's liquidity can handle your trade size.

## Risks to Check Before Swapping In

- **Smart contract risk.** The stake pool program holds your SOL. A bug could put funds at risk.
- **Liquidity.** Large, established LSTs have deep markets. Smaller ones can have thin pools, so exiting quickly may cost more than the quoted rate suggests.
- **Discount to redemption value.** During heavy selling an LST can trade below the SOL it represents. Waiting for a delayed unstake avoids that discount but takes days.
- **Validator performance.** Rewards depend on the validators the pool delegates to. Poor performance or penalties affect the token's value.
- **The exact token.** Copycat tokens use similar names and logos. Verify the mint address on the protocol's own site before swapping.

## Swapping SOL and LSTs

swap.io, a Solana swap aggregator, compares quotes from multiple routing providers for each swap, including routes that go through stake pools. The [SOL to JitoSOL swap screen](https://swap.io/s/SOL-JitoSOL) on swap.io shows the route, price impact and minimum received before you confirm.

## Key Takeaways

- A liquid staking token represents staked SOL and can be swapped like any other token.
- Most Solana LSTs grow in value against SOL as rewards accrue, so they trade above 1 SOL.
- You can enter or exit through the stake pool (exact rate, delayed exit) or a swap (instant, market price).
- Check liquidity, contract risk and the mint address before swapping in.
- Smaller LSTs can be harder to exit quickly than large ones.

## Frequently Asked Questions

**Why is JitoSOL worth more than 1 SOL?**
Staking rewards accrue inside the token, so each JitoSOL is redeemable for a growing amount of SOL over time.

**Is a liquid staking token the same as staking directly?**
Both earn staking rewards. With an LST you hold a tradable token instead of a locked stake account, but you add the stake pool's smart contract risk.

**How long does it take to get SOL back?**
A swap is instant. A delayed unstake through the stake pool returns SOL at the end of the epoch, roughly two to three days.

**Can a liquid staking token lose value against SOL?**
Its redemption value normally only rises, but its market price can dip below that value when liquidity is thin or many holders sell at once.
