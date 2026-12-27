---
title: What Is a Token Swap? How One Works on Solana
subtitle: You pick two tokens and press a button, and a few seconds later your balance has changed. Here is what happens in between, and why a swap either completes in full or doesn't happen at all.
description: What is a token swap? How a swap on Solana goes from quote to confirmed transaction, where the price comes from, why it can fail, and what to check before you sign.
tags: token swap, swap token, what is a token swap, swap crypto, solana swap
type: support
keyword: what is a token swap
destination: https://swap.io/learn/how-dex-aggregators-find-better-routes-on-solana/
---

A token swap is a trade of one token for another, carried out by programs on the blockchain rather than by a company in the middle. You send one token in and receive another back within the same transaction, and your tokens stay in your own wallet until the moment you sign. On Solana that usually takes a few seconds, but several things happen in that time, and each one explains a number you see on the swap screen.

## Step 1: The Quote

When you enter an amount, the app asks where that trade could be filled and at what price. Most tokens on Solana trade against liquidity pools, which hold two tokens and set a price from how much of each they contain. Others trade against market makers who post their own prices.

The quote is an estimate of what you'd receive if the trade ran right now. It can change every few seconds, because other people are trading against the same pools.

## Step 2: The Route

There isn't always one obvious place to fill a trade. Your swap might go straight through a single pool, pass through a middle token such as USDC, or split across several pools so that no single one moves too far against you.

Finding that path is the job of a DEX aggregator. The [guide to how aggregators find routes](https://swap.io/learn/how-dex-aggregators-find-better-routes-on-solana/) explains how those paths are chosen.

## Step 3: The Signature

The app builds a transaction and your wallet shows it to you. Signing approves that exact transaction. The app can't change it afterwards or take your seed phrase through it, although a malicious site can ask you to sign something harmful, so read what the wallet shows.

The transaction also carries your limit, called the minimum received. It comes from the quote and your slippage setting, and it's the least you've agreed to accept.

## Step 4: Execution

Validators process the transaction, and the swap programs move tokens through each step of the route. If the final amount would fall below your minimum received, the transaction fails instead of filling at the worse price.

## Why a Swap Is All or Nothing

A Solana transaction is atomic: every step succeeds, or the whole transaction is undone. A multi-pool route can't stop halfway and leave you holding a middle token you never wanted. You end up with the output token, or you keep what you started with.

A failed swap still costs the small network fee, because validators did the work of processing it. You may also have paid a priority fee if one was set.

## What You Pay

Three kinds of cost can apply to a token swap:

- **Network fees:** a small base fee in SOL, plus an optional priority fee to help the transaction land sooner.
- **Pool fees:** a percentage taken by each pool on the route, which is already reflected in your quote.
- **Price impact:** how much your own trade moves the price. It grows as the trade gets larger compared with the liquidity behind it.

Your first swap into a token can also lock about 0.002 SOL as rent for a new token account. You get that back when you close the empty account.

## What to Check Before You Sign

- **The output token's address,** not just its name and logo, because anyone can copy those.
- **The minimum received,** which is the number that protects you.
- **The price impact,** especially on smaller tokens.
- **The SOL left in your wallet,** so you can still pay fees afterwards.

## Seeing the Route Before You Swap

swap.io, a Solana swap aggregator, compares quotes from multiple routing providers, Jupiter among them, and shows the route, price impact and minimum received before you confirm. You can see it on the [SOL to USDC swap screen](https://swap.io/s/SOL-USDC) on swap.io.

## Key Takeaways

- A token swap exchanges one token for another through on-chain programs, in one transaction.
- The quote is an estimate, and the minimum received is your actual limit.
- Swaps are atomic, so a route can't stop halfway through.
- A failed swap still costs the network fee.
- Check the token's address, not its name.

## Frequently Asked Questions

**Is a token swap the same as a trade?**
It's a type of trade. "Swap" usually means one token exchanged directly for another on-chain, from your own wallet, rather than an order placed on an exchange.

**Do I need to create an account to swap tokens?**
On-chain swap apps generally work by connecting a wallet rather than creating an account, though you still need SOL for network fees in most cases.

**Why did I get a different amount from the quote?**
The price can move between the quote and execution. You can receive less than the quote, but not less than your minimum received.

**Can a token swap be reversed?**
No. Once it lands it's final. You can swap back, but that's a new trade with its own fees and price.
