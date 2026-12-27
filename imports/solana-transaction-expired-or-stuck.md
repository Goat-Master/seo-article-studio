---
title: Solana Transaction Expired or Stuck? What "Blockhash Not Found" Means
subtitle: Your wallet spins, then says the transaction expired. Nothing was swapped and, in most cases, nothing was charged. Here is why it happens and how to retry safely.
description: Why a Solana transaction expires or shows "blockhash not found", whether you paid a fee, how to check if a swap landed, and how to retry without swapping twice.
tags: solana transaction expired, blockhash not found, solana transaction stuck, solana swap pending, priority fee
type: support
keyword: solana transaction expired
destination: https://swap.io/learn/slippage-price-impact-minimum-received/
---

You confirm a swap, your wallet shows it as pending, and a minute later you get "transaction expired," "blockhash not found" or "block height exceeded." It looks like something broke, but this is one of the most common outcomes on Solana, and it's usually harmless. Knowing why it happens tells you exactly what to do next.

## Every Transaction Has a Deadline

When an app builds your transaction, it stamps it with a recent blockhash: a reference to a very recent block. That stamp works as an expiry date. A Solana transaction is only valid for about 150 blocks after that blockhash, which is roughly a minute to a minute and a half.

If the transaction hasn't been included in a block by then, validators reject it. That's what "blockhash not found" and "block height exceeded" mean: the deadline passed before the transaction landed.

The deadline exists for a good reason. It stops an old, signed transaction from being replayed hours later at a completely different price.

## Why a Transaction Doesn't Land in Time

- **The network is busy.** When many transactions compete for the same blocks, validators choose which to include first.
- **No priority fee, or a low one.** A priority fee is an optional extra payment that makes your transaction more attractive to include. During busy periods, transactions without one can wait until they expire.
- **The transaction was dropped on the way.** Transactions travel through RPC servers to the validator producing the next block. Some get lost along the way, and the app has to resend them before the deadline.
- **You took a long time to sign.** The clock starts when the app builds the transaction, not when you click approve. Leave the wallet popup open for a minute and the transaction may already be close to expiring when you sign.

## Did You Pay Anything?

An expired transaction never made it into a block, so nothing on-chain changed: no tokens moved, and no network fee was charged.

This is different from a failed transaction. A failed swap did land in a block, ran, and stopped, often because the price moved past your slippage limit. Validators did the work, so a failed transaction still pays the small network fee. An expired one doesn't.

## Check Before You Retry

The risky moment isn't the expiry itself. It's retrying when you're not sure what happened. Sometimes a wallet says "expired" or keeps spinning even though the transaction actually landed, and swapping again would leave you with two trades.

Before retrying:

1. **Check your token balances.** If the output token arrived, the swap went through.
2. **Look up your wallet on a block explorer** such as Solscan or Solana Explorer. A swap that landed appears in your transaction history with a signature and a status of Success or Failed.
3. **Only retry once you've confirmed nothing landed.** The retry builds a new transaction with a fresh blockhash and a fresh quote.

## How to Make a Swap Land More Reliably

- **Sign promptly** once the wallet shows the transaction.
- **Use the app's priority fee setting** during busy periods. Many swap apps set it automatically. A higher priority fee costs a little more but lands faster.
- **Check the new quote on a retry.** Prices move in a minute, so the second attempt may quote a different amount.
- **Keep some SOL in your wallet** for network and priority fees, so the transaction isn't rejected for insufficient funds.

## Expired vs Failed vs Slippage

These three errors look similar but mean different things:

- **Expired:** never landed, no fee, nothing changed.
- **Failed:** landed but stopped partway, network fee paid, no tokens swapped.
- **Slippage exceeded:** a type of failure where the price moved past your limit before execution.

If your swaps keep failing rather than expiring, the cause is usually your slippage setting. The [guide to slippage, price impact and minimum received](https://swap.io/learn/slippage-price-impact-minimum-received/) explains how that limit works.

swap.io, a Solana swap aggregator, compares quotes from multiple routing providers, Jupiter among them, and shows the minimum received before you confirm.

## Key Takeaways

- A Solana transaction is valid for roughly a minute after it's built.
- "Blockhash not found" means it expired before landing.
- Expired transactions don't move tokens or charge fees.
- Failed transactions did land and still pay the network fee.
- Check your balance or a block explorer before retrying, so you don't swap twice.

## Frequently Asked Questions

**Can an expired transaction go through later?**
No. Once the blockhash is too old, validators reject the transaction permanently. A retry is always a new transaction.

**Why does my wallet still show "pending"?**
Some wallets keep showing a pending state until they confirm the outcome. If more than a couple of minutes have passed, check a block explorer for the real status.

**Does a higher priority fee guarantee my swap lands?**
No, but it improves the odds during busy periods. It doesn't protect against price changes, which is what your slippage setting is for.

**Is my wallet at risk when a transaction expires?**
No. An expired transaction is just discarded. Your tokens and keys aren't affected.
