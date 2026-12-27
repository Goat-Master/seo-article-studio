---
title: Coin vs Token: What You're Actually Swapping on Solana
subtitle: People say "swap coins" and "swap tokens" as if they were the same thing. On Solana the difference explains why you need SOL for fees, why swaps can cost a small deposit, and how to spot a fake.
description: Coin vs token on Solana: how SOL differs from SPL tokens, why it matters when you swap coins and tokens, what token accounts cost, and how to identify the right token.
tags: coin vs token, swap coin, swap tokens, spl token, solana token accounts
type: support
keyword: coin vs token
destination: https://swap.io/learn/how-to-swap-tokens-on-solana/
---

Search for how to swap a coin and you'll get the same pages as for how to swap a token, because most people use the words interchangeably. The distinction is real, though. A coin is the native asset of a blockchain; a token is an asset created on top of one. On Solana that means one coin, SOL, and a very long list of tokens, and it affects what you pay and what you need to check when you swap.

## The Difference in One Minute

- **Coin:** the asset built into the blockchain itself. SOL on Solana, ETH on Ethereum, BTC on Bitcoin. It pays the network's fees.
- **Token:** an asset issued on an existing blockchain by a program. USDC, JUP, BONK and every memecoin on Solana are tokens, whatever their names say.

So a memecoin is, technically, a token. Exchanges and price sites often list everything as "coins", which is where much of the confusion starts.

## How This Works on Solana

SOL sits directly in your wallet's main account. Tokens don't. Each token you hold lives in its own separate token account, linked to your wallet and to that token's mint, which is the on-chain record that defines the token.

Most tokens are created with Solana's SPL Token program, and some use the newer Token-2022 program, which lets issuers add features such as transfer fees. Either way, the mint address is the token's real identity.

## Why It Matters When You Swap

**You need the coin to move the tokens.** Network fees are paid in SOL, so a wallet holding only USDC usually can't send a normal swap. Some apps offer gasless swaps that cover this for you.

**A first swap into a token can cost a small deposit.** If you've never held the token, your wallet needs a new token account, and creating one locks about 0.002 SOL as rent. You get it back when you close the empty account later.

**SOL gets wrapped along the way.** Pools trade tokens, and SOL isn't one, so swaps through most pools use wrapped SOL (WSOL), a token version of SOL held one to one. Swap apps normally wrap and unwrap it for you within the same transaction.

**Names and tickers prove nothing.** Anyone can create a token called USDC with the right logo. Only one mint is the real one, so check the address for anything unfamiliar.

**Decimals differ.** SOL has 9 decimal places and USDC has 6. Wallets and swap apps handle this, but it's why raw on-chain amounts in an explorer can look strange.

## How to Identify What You're Swapping

1. Find the token's mint address on the project's own website or documentation.
2. Compare it with the address on the swap screen, checking at least the first and last several characters.
3. Open it in a block explorer to see the token program, supply and authorities.
4. Check the liquidity and price impact for your trade size before you confirm.

The [guide on how to swap tokens on Solana](https://swap.io/learn/how-to-swap-tokens-on-solana/) walks through a full swap, from connecting a wallet to reading the numbers on the screen.

## Comparing Routes

swap.io, a Solana swap aggregator, compares quotes from multiple routing providers, Jupiter among them, and shows the route, price impact and minimum received before you confirm. You can see it on the [SOL to USDC swap screen](https://swap.io/s/SOL-USDC) on swap.io.

## Key Takeaways

- A coin is a blockchain's native asset; a token is issued on top of it.
- On Solana, SOL is the coin and nearly everything else is a token, memecoins included.
- Network fees are paid in SOL, so keep a little in your wallet.
- A first swap into a token can lock about 0.002 SOL as refundable rent.
- The mint address identifies a token; names, tickers and logos don't.

## Frequently Asked Questions

**Is USDC a coin or a token?**
A token. Despite the name, USDC is issued on Solana and other blockchains rather than being native to any of them.

**Is a memecoin a coin?**
Not technically. Memecoins on Solana are SPL tokens. "Coin" is just part of the common name.

**Why does my wallet show less SOL after swapping into a new token?**
Besides the network fee, creating the new token account locks a small amount of SOL as rent. Closing the account after you've emptied it returns that SOL.

**Can I swap a coin for a token directly?**
Yes. Swapping SOL for a token is a single transaction, and the app handles wrapping SOL as part of it.
