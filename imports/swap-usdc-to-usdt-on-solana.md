---
title: How to Swap USDC to USDT on Solana (and Back)
subtitle: Both stablecoins aim to track the US dollar, but a swap between them is still a real trade with fees, a quote and a minimum received. Here is how to do it on Solana and what to check.
description: How to swap USDC to USDT, or USDT to USDC, on Solana: what you pay, why the rate isn't always exactly 1:1, how to spot the real tokens, and the checks before you confirm.
tags: usdc to usdt, usdt to usdc, swap usdc to usdt solana, stablecoin swap, solana stablecoins
type: support
keyword: swap usdc to usdt
destination: https://swap.io/learn/how-to-swap-tokens-on-solana/
---

USDC and USDT are the two largest dollar stablecoins, and both exist natively on Solana. People switch between them for simple reasons: an exchange accepts only one, a payment needs the other, or they want to split stablecoin holdings between two issuers. On Solana, the switch is a regular token swap that settles in seconds.

## What You Need

- A Solana wallet holding the stablecoin you're swapping from.
- A small amount of **SOL** for network fees. Even a stablecoin-to-stablecoin swap pays its fee in SOL.
- If you've never held the token you're swapping into, about 0.002 SOL may be locked as rent for its token account. It can be reclaimed later if you close the account.

## Step by Step

1. **Connect your wallet** to a swap app, after checking the site's address in your browser bar.
2. **Select USDC as the input** and USDT as the output, or the other way round.
3. **Enter the amount.** The app shows a quote: how much of the other stablecoin you should receive.
4. **Check the slippage setting.** Stablecoin pairs usually move very little, so a low tolerance is common. Too low and the swap may fail if the pool moves; too high and you accept a worse minimum.
5. **Read the minimum received** in the app and again in your wallet prompt.
6. **Approve the transaction.** The tokens arrive in the same wallet once it confirms.

## Why the Rate Isn't Always Exactly 1:1

Both coins target one dollar, but the swap happens in liquidity pools, and a few things move the result slightly:

- **Pool fees.** Each pool on the route charges a small fee, usually built into the quote.
- **Pool balance.** If a pool holds more of one stablecoin than the other, the rate tilts a little toward the scarcer one.
- **Trade size.** Larger amounts move the pool more. That's price impact, and the quote shows it.
- **Small peg differences.** Each coin can trade a fraction of a cent away from a dollar at any moment.

For typical amounts, the difference is small, but read the quote rather than assuming a perfect 1:1.

## Make Sure It's the Real Token

Anyone can create a token called "USDT" or "USDC" with the right logo. Before swapping:

- Use the token list in a reputable app, and check that the token shows as verified.
- Compare the token's address with the one published by the issuer, Circle for USDC or Tether for USDT.
- Be wary of stablecoins that appear in your wallet unexpectedly. Many are spam.

## Where an Aggregator Helps

The USDC/USDT pair sits in pools on several Solana DEXs. A swap aggregator searches across them and can split a larger trade between pools to reduce price impact. swap.io, a Solana meta-aggregator, compares quotes from multiple routing providers, Jupiter among them, and shows the route and minimum received before you confirm.

The [step-by-step guide to swapping tokens on Solana](https://swap.io/learn/how-to-swap-tokens-on-solana/) explains every field on the swap screen.

## Key Takeaways

- A USDC/USDT swap on Solana is a normal token swap that pays its network fee in SOL.
- Pool fees, pool balance and trade size mean the rate isn't always exactly 1:1.
- Keep slippage low but not so low that the swap fails.
- Check token addresses, because fake stablecoins copy names and logos.

## Frequently Asked Questions

**Can I swap USDC to USDT without SOL?**
Your wallet needs SOL for the network fee. Some apps offer gasless options, but most swaps require a small SOL balance.

**Is USDC to USDT a taxable event?**
In many countries, swapping one crypto asset for another can count as a disposal. Rules differ, so check with a tax professional where you live.

**Why did my stablecoin swap return slightly less than I entered?**
Pool fees and price impact are taken from the output. The quote shows the expected amount before you confirm.

**Can I send USDC from Solana to an exchange that only lists USDT?**
No. Swap to USDT first, then send it, and make sure the exchange supports deposits on the Solana network.
