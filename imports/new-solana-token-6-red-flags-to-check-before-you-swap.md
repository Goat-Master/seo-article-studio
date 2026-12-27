---
title: New Solana Token? 6 Red Flags to Check Before You Swap
subtitle: Six on-chain checks that take a few minutes and catch most fake, frozen and draining tokens before they reach your wallet.
description: Swapping into a new Solana token? Six red flags to check first: copied tickers, live mint and freeze authority, thin liquidity, holder concentration and fees.
tags: new solana token, solana token red flags, mint authority, freeze authority, low liquidity tokens
type: support
keyword: new solana token
destination: https://swap.io/learn/trading-new-low-liquidity-tokens-safely/
---

Thousands of tokens launch on Solana every day, and creating one costs almost nothing. That is great for experimentation and terrible for anyone who swaps first and checks later. Before you put money into a new Solana token, six things are worth looking at. None needs special tools: a block explorer such as [Solscan](https://solscan.io) and the swap screen itself show most of them.

## 1. The ticker is a copy

Anyone can name a token USDC, JUP or the meme of the week. The name and logo prove nothing. The mint address is the only identifier that counts, so compare it with the one on the project's official site or a verified listing before you swap. If a search returns several tokens with the same ticker, assume most of them are copies.

## 2. Mint authority is still active

A token's mint authority can create new supply at any time. If it has not been revoked, the creator can print tokens and sell them into the pool, pushing the price toward zero. Explorers show the mint authority on the token page; for most launched tokens you want to see it set to none.

## 3. Freeze authority is enabled

A freeze authority can lock any holder's token account, which means you could buy and then be unable to sell. Legitimate stablecoins keep one for compliance reasons, but a brand new meme token with an active freeze authority is a serious warning sign.

The pattern to watch for is a token whose chart only goes up while nobody seems to sell. That can mean sellers are being frozen. A tiny test buy followed by a tiny test sell tells you more than any chart.

## 4. Liquidity is thin or can be pulled

Check how much liquidity sits in the main pool and whether it is locked or burned. A pool with a few thousand dollars in it means a modest trade moves the price hard, and liquidity that is not locked can be pulled by its owner in one transaction. That move, often called a rug pull, leaves holders with tokens nobody can buy. The price impact figure on your quote is a quick proxy: if a small order shows several percent of impact, the pool is shallow. The guide on [slippage, price impact and minimum received](https://swap.io/learn/slippage-price-impact-minimum-received/) explains how to read that number.

## 5. A handful of wallets hold most of the supply

The holders tab on an explorer shows how supply is spread. When the top ten wallets, excluding the pool and known exchange addresses, hold most of the tokens, a few sellers can collapse the price. Watch for clusters of wallets funded from the same source, a common way to hide concentration.

## 6. Hidden transfer fees

Solana's [Token-2022 standard](https://spl.solana.com/token-2022/extensions) lets a token charge a fee on every transfer. Used openly it can be fine, but a high or changeable fee means you receive less than the quote suggests and pay again when you sell. If the amount you receive on a test swap is well below minimum received, look for a transfer fee extension.

## Before Your First Swap Into It

Run these checks, then start with a small test swap to confirm you can buy and sell. The full guide on [trading new and low-liquidity tokens safely](https://swap.io/learn/trading-new-low-liquidity-tokens-safely/) goes further, covering position sizing and slippage settings for thin pools. And if testing new tokens has left spam and empty accounts behind, the [Dust Sweeper](https://swap.io/dust-sweeper) from swap.io, a Solana swap aggregator, closes empty token accounts and returns the rent they hold.

## Key Takeaways

- Identify a new Solana token by its mint address, never by its ticker or logo.
- An active mint authority or freeze authority on a fresh token is a major warning sign.
- Thin liquidity shows up as high price impact on small orders, and liquidity that is not locked can vanish.
- Heavy holder concentration lets a few wallets crash the price.
- Token-2022 transfer fees can quietly cut what you receive, so test with a small swap first.

## Frequently Asked Questions

**How do I check a Solana token's mint authority?**
Open the token's page on a block explorer such as Solscan. The overview shows the mint authority and freeze authority; "none" means they have been revoked.

**Is a token with a freeze authority always a scam?**
No. Regulated stablecoins keep one. On a new meme or community token, though, it means the creator can stop you from selling.

**What is a safe amount of liquidity?**
There is no fixed number. Look at price impact for the size you plan to trade: if a small order moves the price by several percent, the pool is too thin for comfort.

**Why did I receive less than the quote?**
Price movement, price impact or a Token-2022 transfer fee. Compare what arrived with minimum received to see which.
