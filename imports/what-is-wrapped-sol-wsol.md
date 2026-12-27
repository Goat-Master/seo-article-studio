---
title: What Is Wrapped SOL (WSOL)? Why It Shows Up in Your Wallet
subtitle: SOL and WSOL are the same asset in two formats. Why Solana programs need the wrapped version, why a WSOL balance can get stuck in your wallet, and how to unwrap it.
description: What is wrapped SOL (WSOL) on Solana? Why swaps wrap SOL into a token, why a leftover WSOL balance appears in your wallet, and how to unwrap it back to SOL.
tags: wrapped sol, wsol, what is wsol, unwrap sol, solana token accounts
type: support
keyword: wrapped sol
destination: https://swap.io/learn/how-to-swap-tokens-on-solana/
---

You swap some SOL, open your wallet afterwards and find a token called WSOL or "Wrapped SOL" sitting next to your normal SOL balance. Nothing has gone wrong. Wrapped SOL is SOL in a different format, and Solana apps use it all the time behind the scenes. This piece explains what it is, why it appears and how to turn it back into plain SOL.

## What Wrapped SOL Is

On Solana, every token except SOL follows the SPL token standard. USDC, BONK, JUP and thousands of others are SPL tokens, held in token accounts and moved by the token program. SOL itself is different: it is the network's native currency, held directly in your wallet address and used to pay fees.

That difference is awkward for DeFi programs. A liquidity pool wants both sides of a pair to behave the same way, so it can treat SOL/USDC exactly like any other token pair. Wrapped SOL solves this. It is an SPL token with the mint address `So11111111111111111111111111111111111111112`, and each WSOL is backed one to one by real SOL held in its token account. Wrapping deposits SOL into that account; unwrapping closes the account and returns the SOL.

There is no exchange rate and no price risk between the two. One WSOL is always one SOL.

## Why Swaps Wrap SOL

When you swap SOL for another token, the app usually does three things inside one transaction:

1. Creates a temporary WSOL token account and deposits your SOL into it.
2. Runs the swap through the pools in the route, which only deal in SPL tokens.
3. Closes the WSOL account, so any SOL left over comes back to your main balance.

Swaps into SOL work the same way in reverse: the pools pay out WSOL, and the app unwraps it before the transaction ends. Most of the time you never see any of this. The [step-by-step guide to swapping tokens on Solana](https://swap.io/learn/how-to-swap-tokens-on-solana/) walks through what you do see on screen, from connecting a wallet to confirming the transaction.

## Why a WSOL Balance Can Get Stuck

A visible WSOL balance usually means the unwrap step didn't happen. Common reasons:

- **The app left the account open on purpose.** Some apps and wallets keep a WSOL account open to save a step on your next trade.
- **A swap or transaction failed partway.** If a multi-step flow was split across transactions and one failed, the wrapped SOL can be left behind.
- **You received WSOL directly.** Some protocols, airdrops and withdrawals pay out WSOL instead of SOL.
- **A limit or recurring order paid out in WSOL.** Order programs often settle in the SPL version.

The balance is still yours and still worth the same amount of SOL. It just isn't available to pay network fees until it is unwrapped.

## How to Unwrap WSOL

Unwrapping closes the WSOL token account and moves the SOL back into your main balance. You also get back the small rent deposit that kept the account open.

- **In your wallet.** Phantom, Solflare and Backpack generally show an unwrap option when you open the WSOL token. One approval and the balance returns as SOL.
- **With a swap.** Swapping WSOL to SOL in a swap app does the same job; the app recognises the pair and unwraps instead of routing through a pool.
- **With a token account cleaner.** Tools that close empty or unused token accounts can also close WSOL accounts and return the SOL.

Before signing anything, check that the token's mint address matches the official one above. Scam tokens sometimes copy the WSOL name and logo.

## Wrapped SOL and Swap Quotes

You will sometimes see "WSOL" or "wSOL" in route details on a swap screen. That is normal and doesn't change your output: the route lists the token the pools actually trade, and the app handles wrapping for you. swap.io, a Solana swap aggregator, compares quotes from multiple routing providers and shows the route and minimum received for your trade. You can see how that looks on the [SOL to USDC swap screen](https://swap.io/s/SOL-USDC) on swap.io.

## Key Takeaways

- Wrapped SOL (WSOL) is SOL in SPL token format, backed one to one.
- DeFi programs use WSOL so SOL pairs behave like any other token pair.
- Swaps normally wrap and unwrap inside one transaction, so you never see it.
- A leftover WSOL balance usually means the unwrap step was skipped or failed.
- Unwrap it in your wallet or with a swap to get plain SOL back, plus the account's rent.

## Frequently Asked Questions

**Is wrapped SOL worth the same as SOL?**
Yes. Each WSOL is backed by one SOL in its token account, and unwrapping returns exactly that amount.

**Can I pay network fees with WSOL?**
No. Fees are paid in native SOL, so unwrap the balance first if you need it for fees.

**Is WSOL the same as the SOL on other chains?**
No. Wrapped SOL on Solana is a local SPL token. Bridged versions of SOL on Ethereum or other chains are separate tokens with their own risks.

**Does unwrapping cost anything?**
It costs a normal network fee, and closing the account returns its small rent deposit, so you usually end up with slightly more SOL than the visible balance.
