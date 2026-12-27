---
title: USDC vs USDT on Solana: Differences That Matter for Swaps
subtitle: Two dollar stablecoins, both native on Solana, both used everywhere. Who issues them, how their liquidity differs, and what to check when you swap between them.
description: USDC vs USDT on Solana: who issues each stablecoin, how reserves and liquidity differ, why a swap between them isn't always exactly 1:1, and how to verify the real token.
tags: usdc vs usdt, usdc vs usdt solana, stablecoins solana, swap usdc to usdt, solana stablecoin
type: support
keyword: usdc vs usdt
destination: https://swap.io/learn/how-dex-aggregators-find-better-routes-on-solana/
---

Open almost any Solana swap app and the two most common quote tokens after SOL are USDC and USDT. Both aim to be worth one US dollar, both are native SPL tokens on Solana, and most of the time a swap between them returns close to one for one. The USDC vs USDT question still comes up, because the two differ in who stands behind them, how they report reserves and where their liquidity sits.

This piece compares them factually. It isn't advice on which one to hold.

## Who Issues Each One

**USDC** is issued by Circle, a US company. It is redeemable one for one for US dollars through Circle for eligible customers, and its reserves are held mainly in cash and short-dated US Treasury bills.

**USDT** is issued by Tether. It is the largest stablecoin by supply across all chains. Tether's reserves also lean heavily on US Treasury bills, alongside other assets.

Both issuers publish regular reserve reports on their own sites. Reading the latest one directly is better than relying on second-hand summaries.

## Both Can Freeze Tokens

Because both are issued by companies, both can freeze tokens at specific addresses, usually in response to law enforcement requests or hacks. This is a design feature of centrally issued stablecoins in general, not a quirk of Solana.

## Liquidity on Solana

On Solana, USDC is the more common quote currency. Most trading pairs on Raydium, Orca and Meteora are quoted against SOL or USDC, and many newer tokens launch with a USDC pair before a USDT one. USDT has deep liquidity too, especially for large swaps between the two stablecoins, but a thin token may only have meaningful liquidity against one of them.

That difference affects routing. If you swap USDT into a token that only trades against USDC, the route often passes through USDC on the way. The [guide on how DEX aggregators find better routes on Solana](https://swap.io/learn/how-dex-aggregators-find-better-routes-on-solana/) explains how those multi-step routes are built.

## Why a USDC to USDT Swap Isn't Always Exactly 1:1

Stable pools are designed to keep the price very close to one, but a few things move it:

- **Pool fees.** Stable pools charge small fees, so you receive slightly less than you send.
- **Imbalance.** If one side of a pool is heavily drained, the price shifts until arbitrage rebalances it.
- **Market stress.** Stablecoins can briefly trade away from one dollar. In March 2023, USDC fell below a dollar for a few days after some of its reserves were exposed to a failed US bank, then recovered.

For normal sizes, the gap between the two is usually tiny. For large swaps, compare the minimum received with what you send.

## Verify the Real Token

Fake stablecoins with the same name and logo are a common scam. Always check the mint address before swapping:

- USDC on Solana: `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`
- USDT on Solana: `Es9vMFrzaCERmJfrF4H2FYD4KCoNkY8NcDcbJyuCTEZ5`

Most wallets and swap apps mark the official tokens as verified, but a quick check of the address costs nothing.

## Swapping Between Stablecoins

swap.io, a Solana swap aggregator, compares quotes from multiple routing providers and routes to the highest quote it finds. The [USDC to USDT swap screen](https://swap.io/s/USDC-USDT) on swap.io shows the route, any fees and the minimum received before you confirm.

## Key Takeaways

- USDC is issued by Circle, USDT by Tether; both are native SPL tokens on Solana.
- Both issuers publish reserve reports and can freeze tokens at specific addresses.
- USDC is the more common quote currency for Solana trading pairs.
- Swaps between them are close to 1:1 but include pool fees and can shift under stress.
- Verify the mint address before swapping either one.

## Frequently Asked Questions

**Is USDC or USDT better on Solana?**
Neither is universally better. They differ in issuer, reserve reporting and where liquidity sits; which matters depends on what you do with them.

**Why did my USDC to USDT swap return slightly less?**
Stable pools charge a small fee, and the pool's balance can move the price a little away from exactly one.

**Can I send USDT from Ethereum to a Solana address?**
Not directly. USDT on Ethereum and USDT on Solana are separate tokens on separate networks. Use an exchange or a bridge that supports both.

**Do stablecoins earn anything just by holding them?**
No. Holding USDC or USDT in your wallet doesn't pay interest by itself.
