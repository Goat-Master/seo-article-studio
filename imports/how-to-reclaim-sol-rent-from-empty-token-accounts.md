---
title: How to Reclaim SOL Rent From Empty Token Accounts
subtitle: Every token you've ever touched on Solana left a small SOL deposit behind, and the 2026 rent cut just made some of it withdrawable even from accounts you still use.
description: Learn how to reclaim SOL rent from empty token accounts, clean out spam tokens safely, and what Solana's 2026 rent cut means for the SOL locked in your wallet.
tags: reclaim SOL rent, Solana token accounts, Solana wallet, SPL tokens, Solana rent
type: educational
keyword: reclaim SOL rent
---

If you've traded on Solana for more than a few weeks, your wallet is probably holding SOL you can't see. It sits inside token accounts, the small on-chain records Solana creates every time your wallet receives a new SPL token. Most of those accounts are now empty, and each one still holds a refundable deposit. Learning how to reclaim SOL rent is one of the few wallet chores that pays you back directly.

This guide covers where that SOL comes from, how closing accounts returns it, and what changed in September 2026 when Solana started cutting rent.

## What is rent on Solana?

Solana stores everything in accounts: your wallet, every token balance, every program. Each account takes up space on validators, so the network asks for a deposit sized to the data. Solana's [account docs](https://solana.com/docs/core/accounts) describe it as "a refundable minimum lamport balance proportional to its data size." People still call this deposit "rent," even though accounts that hold the minimum no longer pay anything over time. Think of it as a security deposit on an apartment. You get it back when you move out.

The formula is simple. Take the account size, add 128 bytes of overhead, and multiply by the rent rate. A standard SPL token account is 165 bytes. At the original rate of 6,960 lamports per byte, that works out to (165 + 128) × 6,960 = 2,039,280 lamports, or about 0.00204 SOL, as [Raydium's documentation](https://docs.raydium.io/solana-fundamentals/rent-and-reclaimable-rent) lays out.

That sounds tiny. It adds up fast.

## Why your wallet is full of empty token accounts

Every new token creates a new token account (usually an associated token account, or ATA). Swap into a memecoin, then sell it, and the account stays open with a zero balance and its deposit intact. Claim an airdrop, try a new LST, receive a random NFT, and the same thing happens.

Then there's spam. Scammers airdrop worthless tokens to thousands of wallets, and depending on who opened the account, some of them end up sitting in yours. Many come with names or metadata designed to lure you to a phishing site.

A quick worked example: an active trader who has touched 50 different tokens and sold out of all of them has 50 × 0.00204 = roughly 0.1 SOL parked in empty accounts. Heavy memecoin traders often have hundreds.

## How to reclaim SOL rent by closing empty accounts

Closing a token account sends its whole lamport balance back to you. Under the hood this is the SPL Token program's `CloseAccount` instruction. There's one hard rule: the account must hold zero tokens. If anything is left, even a fraction of a token, you have to sell, transfer or burn it first.

The process looks like this:

1. **Review what's in the wallet.** Look at every token account, including the ones with dust balances worth a few cents.
2. **Decide what to keep.** Anything you plan to buy again can stay open, though reopening later just costs a fresh deposit.
3. **Burn or sell the leftovers.** Dust and spam tokens need to reach a zero balance before the account can close.
4. **Close the empty accounts.** Batch them where possible, since closing dozens one by one gets tedious.
5. **Check your SOL balance.** The deposits land back in your main wallet as regular SOL.

You can do this by hand with the Solana CLI, but most people use a tool. Some wallets now have a built-in recovery feature, and [Binance.US documents one](https://support.binance.us/en/articles/15086781-how-to-recover-solana-account-rent-on-your-binance-us-web3-wallet) for its Web3 wallet. On swap.io, the Dust Sweeper is built for exactly this job: it closes empty token accounts, burns spam tokens and returns the SOL that was locked in rent, and the Portfolio view shows your tokens and positions in one place so you can see what's left afterwards. Whatever tool you pick, check that it's non-custodial and that you understand each transaction before you sign it.

### Be careful with spam tokens

Don't trade a spam token or visit any link in its name or metadata. Burning it is the safe route to a zero balance. Fake "claim your reward" sites built around spam airdrops are one of the most common ways Solana wallets get drained, and a cleanup tool that asks for broad approvals deserves the same suspicion.

## What the 2026 rent cut changes

Here's the new part. In 2026 Solana began rolling out [SIMD-0437](https://solana.com/upgrades/reduced-rent), a five-step plan to cut the rent rate by 90%, from 6,960 lamports per byte down to 696. The first step went live on mainnet on September 3, 2026, lowering the rate to 6,333 lamports per byte. Later steps are separate feature gates. The second was slated for mainnet in mid-September, and steps three to five are expected with Agave 4.4 around November 2026, though core developers can pause any of them if the data calls for it.

What matters for your wallet: accounts opened under the old rate keep their old deposit. Once the rate drops, they hold more SOL than the new minimum requires. According to Raydium's breakdown, a standard token account holds about 0.000184 SOL of excess after step one and about 0.00184 SOL after step five, when the minimum for a new token account falls to 203,928 lamports.

You can withdraw that excess **without closing the account**. The [Solana Foundation explains](https://solana.com/news/how-to-reclaim-excess-sol-after-rent-reduction) that a new Token program instruction, `WithdrawExcessLamports`, moves only the lamports above the rent-exempt minimum. The account stays open and your token balance doesn't change. A few details are worth knowing:

- It works for SPL Token and Token-2022 accounts, mints and multisigs. Frozen accounts qualify too.
- Wrapped SOL accounts use a different instruction, `UnwrapLamports`.
- Other account types, like concentrated liquidity positions and OpenBook open orders, only release rent when they're closed.
- The excess doesn't expire, and reclaiming early doesn't stop you reclaiming more after later steps.

This feature is new, and wallet support for it is still rolling out. Ask before you assume a given tool handles it.

## Closing vs. withdrawing excess: which one do you need?

They solve different problems, so the right answer is usually both.

- **Close** accounts for tokens you've fully exited. You get the entire deposit back, which is far more than the excess.
- **Withdraw excess** from accounts you still use, like your USDC or JUP account. You keep the account open and pocket the difference between the old and new minimum.

Close the dead accounts now. Withdrawing excess from your active accounts can wait for more rent-cut steps to land, since the excess grows with each one and never expires. Rent figures will keep moving during the rollout, so treat any number you read, including the ones here, as a snapshot. The live value comes from the cluster itself.

## Why it matters

Wallet hygiene sounds boring, but this is real SOL you already own. A clean wallet is also easier to audit: fewer accounts means fewer spam tokens tempting a misclick, and a clearer picture of what you actually hold. For anyone trading actively on Solana, a cleanup every month or two is a sensible habit, and the rent cut makes it worth doing again even if you swept your wallet last year.

If your wallet has been piling up dead accounts, you can [sweep empty token accounts and reclaim the SOL with swap.io's Dust Sweeper](https://swap.io) and see how much comes back.
