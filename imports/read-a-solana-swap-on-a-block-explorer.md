---
title: How to Read a Solana Swap on a Block Explorer
subtitle: Every swap leaves a public record. Here is how to find yours on Solscan or Solana Explorer, and what each part of the page tells you about what actually happened.
description: How to look up a Solana swap on a block explorer: find the transaction signature, check its status and fee, read token balance changes, and understand why a swap failed.
tags: solana block explorer, solscan, solana transaction, swap history, solana swap
type: support
keyword: solana transaction explorer
destination: https://swap.io/learn/how-to-swap-tokens-on-solana/
---

Your wallet shows a short summary of each swap, but the full record lives on-chain, and anyone can read it with a block explorer. When a swap returns less than you expected, fails, or seems to vanish, the explorer page is where the real answer sits. It takes a minute to read once you know where to look.

## Finding Your Transaction

Every Solana transaction has a signature: a long string of letters and numbers that works as its ID. You can get it in a few ways:

- **From your wallet's activity tab.** Phantom, Solflare and Backpack let you open a past transaction and view it on an explorer.
- **From the swap app.** Most apps show a "view transaction" link after you confirm.
- **From your wallet address.** Paste your public address into an explorer's search bar to see every transaction it has signed, newest first.

Solscan, Solana Explorer (explorer.solana.com) and SolanaFM all read the same chain, so any of them works. They just lay the information out differently.

## The Overview: Status, Time and Fee

The top of the page answers three questions straight away.

**Status.** "Success" means the swap went through. "Failed" means nothing was swapped: Solana transactions are atomic, so a failed swap doesn't leave you halfway through a route.

**Timestamp and block.** When the transaction landed. If you're looking for a swap that "never arrived," a missing signature usually means it expired before landing rather than failing.

**Fee.** The network fee in SOL. This includes the base fee and any priority fee the app added to help the transaction land faster. A failed transaction still pays this fee, because validators processed it.

## Token Balance Changes

This section shows how much of each token left your wallet and how much arrived. Solscan shows it as a balance change table. Solana Explorer lists it under token balances.

It's the most useful part of the page for a swap, because it shows what you actually received, after every pool fee and any price movement. Compare it with the minimum received you saw before signing. The amount received can be lower than the quote, but a successful swap never returns less than your minimum.

You may also see a small SOL change on top of the fee. That's usually rent: about 0.002 SOL locked when the swap opened a new token account for a token you didn't hold before. You can reclaim it later by closing the empty account.

## Instructions: The Route Itself

A swap transaction is made of instructions, the individual steps the programs carried out. Explorers often label the programs by name, so you might see a routing program followed by pools on Raydium, Orca or Meteora.

Each pool step appears as an inner instruction, with a token transfer in and a token transfer out. Read them top to bottom and you can follow the route: SOL into one pool, USDC out, USDC into a second pool, your target token out. A route with several hops looks longer here, but it's still one transaction.

If you see "Wrapped SOL" or "WSOL" moving in the instructions, that's normal. Pools trade SOL in its wrapped SPL form, and the app usually unwraps it again within the same transaction.

## Reading a Failed Swap

When the status is Failed, scroll to the program logs. The last lines usually say which program stopped the transaction and why. Common patterns:

- **A slippage or minimum-output error.** The price moved past your limit before the transaction landed, so the swap stopped rather than filling at a worse price.
- **Insufficient funds.** The wallet didn't have enough of the input token, or enough SOL for fees and rent.
- **Compute limit exceeded.** The route needed more processing than the transaction requested. Retrying often works, sometimes with a simpler route.

The wording varies by program, and some errors show only as a code. The program name next to the error still tells you which step failed.

## What an Explorer Can't Tell You

An explorer shows what happened on-chain. It doesn't show what the app quoted you before you signed, and it can't reverse a transaction. A successful swap is final, even if it went to the wrong token. Treat explorer pages as read-only records, and never connect a wallet to a site that claims it can "recover" a swap from the explorer.

## Checking a Route Before You Sign

The explorer tells you what happened after the fact. swap.io, a Solana swap aggregator that compares quotes from multiple routing providers, Jupiter among them, shows the route, price impact and minimum received before you confirm. For a full walkthrough of the swap screen itself, see the [step-by-step guide to swapping tokens on Solana](https://swap.io/learn/how-to-swap-tokens-on-solana/).

## Key Takeaways

- The transaction signature is the ID you need to look up any swap.
- Status shows whether the swap happened. Failed swaps don't leave you mid-route.
- Token balance changes show what you actually received.
- Instructions show the route, pool by pool.
- Program logs explain why a swap failed.

## Frequently Asked Questions

**Is it safe to share my transaction signature?**
Yes. Transactions are public, and a signature only lets someone view a record that's already visible on-chain. Never share your seed phrase or private key.

**Why can't I find my swap on the explorer?**
If it never got a signature on-chain, it most likely expired before landing. Your tokens didn't move. Check your wallet balance and try the swap again.

**Why does the explorer show a different amount than my wallet?**
Wallets sometimes round or hide small amounts. The explorer shows exact on-chain values, including fees and rent.

**Can I see someone else's swaps?**
Yes, if you know their wallet address. Every Solana wallet's history is public, which is worth remembering when you share an address.
