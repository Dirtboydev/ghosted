<p align="center"><img src="icon.svg" width="120" alt="A small white ghost"></p>

# Ghosted

Paste a Solana coin and see how many of its holders are ghosts: wallets with less than $1 of it.

**https://dirtboydev.github.io/ghosted/**

A coin page says "10,000 holders." That counts every wallet with anything in it, even a fraction of a cent. Ghosted reads all of them, prices every bag, and shows you how many are left once the ghosts are gone. No wallet connect, no sign-up, no server.

## What you get

- A plain verdict: mostly real, a few ghosts (25%+), haunted (50%+) or a ghost town (75%+)
- The share of holders that are ghosts, in one big number
- A crowd of 100 holders, each showing what its bag is worth, picked evenly from the smallest bag to the biggest
- Your own line for what counts as a ghost, from 10¢ to $1K
- Where your own bag ranks. Type a dollar amount, no wallet needed
- A list of the coins you've counted, side by side, saved on your device
- The middle holder's bag, market cap per real holder, what the top 10 wallets hold, and wallets holding the exact same amount
- A picture and a link for any coin

## How it works

1. `getProgramAccountsV2` on Helius lists every token account for the coin, 10,000 at a time. Only the 8-byte balance is downloaded.
2. DEX Screener gives the price. Only pools holding SOL or dollars are trusted, and the one with the most wins, so a fake pool can't set it.
3. The 20 biggest accounts are checked. If no person could sign for the owner (it's off the ed25519 curve), it's a pool, launch curve or locker, and it's left out.
4. The rest is sorted and counted in your browser. `count.js` is all of the maths, with no page or network code in it.

## What it can't tell you

- Who owns a wallet. One person can use fifty of them.
- Why a wallet is small. Some ghosts are real people whose bag died, or who got an airdrop.
- Anything about intent. Same-size bags can come from an airdrop, a bundle or a holder bot.
- Every last wallet of a giant coin. It stops after about 1,000,000 accounts and says so.
- A wallet with two accounts for the same coin counts twice. That's rare.

## Run it

```
python3 -m http.server     # then open localhost:8000
node --test                # the tests
```

`config.js` holds a Helius key that only works on the site above. To run your own copy, use your own free key and lock it to your domain.

Not financial advice.
