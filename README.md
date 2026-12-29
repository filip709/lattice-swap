# Lattice

A small swap dapp for the Asentum testnet. One contract holds a constant-product
(x * y = k) pool between native ASE and each ARC-20 token, with a 0.3% fee.
Token-to-token swaps go through ASE in one transaction.

The site lists TEST, DEMO, PLAY, NOVA and BET, and other tokens can be added by
address. TEST and DEMO have a public faucet: 10 of each, once a day per wallet. A pool opens with the first deposit, which also sets its price.

## Run it

    npm install
    npm test          # contract tests against an in-memory stand-in
    npm run deploy    # deploys token and pool to the testnet
    npm run dev       # opens the site locally

The first `npm run deploy` creates a deployer key in `.deployer.json` (ignored
by git), prints its address and stops. Send that address some test ASE from the
Asentum airdrop dashboard, then run it again. Afterwards connect your wallet on
the site, press "Get 10 TEST", and add the first liquidity.

## Community grids

Each token has a grid with one dot for every wallet that has swapped it. At 10,
25, 50 and 100 wallets, everyone in the grid (also those who join later) can
claim that badge NFT for the token. One wallet is one dot, whatever it trades.
Nothing stops one person from using many wallets, so the badges are for status
only.

Only listed tokens count towards the Explorer and Provider nodes, the
token-to-token node and community grids: TEST, DEMO, PLAY, NOVA and BET. The
deployer can add a token with `list(token)` on the pool, and can do nothing
else. Swaps of other tokens still work.

After a new pool, the First steps nodes (except token to token) and the Regular
nodes a wallet had lit before still show and count. The rest, streaks, partial
counts and positions start again, and community grids start empty.

## Leaderboard

Optional. A wallet is listed only after it joins, under a team token it picks,
and can leave at any time. The site ranks listed wallets by lit nodes, then
badges. Trade size never counts. The list is its own contract
(`contracts/leaderboard.js`), so a new pool does not clear it. Joining takes a
0.01 ASE deposit, returned on leaving. The site reads the first 200 wallets that
joined, plus your own.

## Known limits

The TEST and DEMO faucet can still empty their pools, only slowly: it takes
hundreds of wallets. Do not put ASE you care about in them. The contracts have
not had an independent audit.

## Other exchanges

When one side of a swap is ASE, the site also asks AseDex and AuraSwap for a
price and uses whichever leaves the wallet with the most. The Lattice pool
forwards those swaps and passes everything on in the same transaction, so they
count on My lattice. The two exchange addresses are fixed in the contract.
Token-to-token swaps use Lattice pools only. Liquidity you add is always in
Lattice.

## Public site and swap links

Every push to `main` builds and publishes the site to GitHub Pages
(`.github/workflows/pages.yml`): https://filip709.github.io/lattice-swap/

Add `?token=<address>` to open the site with that token selected, or use the
"Copy swap link" button.

## Layout

- `contracts/`: the token and pool contracts
- `test/`: tests and the stand-in chain
- `scripts/deploy.mjs`: testnet deployment
- `web/`: the site. Name and colours are in `web/src/config.js`.

## My lattice and badges

The pool records what each wallet has done, and the "My lattice" tab draws it as
a 4x4 grid: first steps, different tokens traded (2 to 5), liquidity, and weeks
active. Finishing a row, or all 16 nodes, lets the wallet claim a badge NFT
(`contracts/badges.js`). One per wallet, and it cannot be moved. Nothing counts
amounts.

- Days and weeks are UTC; weeks start on Monday.
- A streak survives one missed week by spending a saved skip, which comes back
  every fourth week of the streak.
- "Keep N days" runs from the deposit that opened a position until it is emptied.
- Anyone can create a token and a pool, so the token goals can be gamed. The
  badges are for status only.
- Weekly quests are shown on the site and are not rewarded.

## Testnet deployment (chain 1423)

- TEST token: `0xe7c13f7bf961537d1f47311c6ae1d53172f0bd47`
- DEMO token: `0x3cedff85712e419ce95f580ebce0381c8cb4098a`
- Pool: `0x725b34820e7c34e9f90ac50b8de1bc9023f531a5`
- Badges: `0xab443f07146ec77fba42eff6aee91f157027063b`

The site already points at these (`web/src/deployment.json`). Liquidity, buying,
selling, a token-to-token swap and the grid were run against them. A successful
claim was run with the same badge code against a stand-in pool, because no
wallet can finish a row on day one. PLAY, NOVA and BET were run only in the
simulation.

## Limits

- Fee-on-transfer tokens are refused.
- Anyone can list a token with any name. Check addresses.
- No audit. Do not use with real funds.

## Public site and swap links

Every push to `main` builds and publishes the site to GitHub Pages
(`.github/workflows/pages.yml`): https://filip709.github.io/lattice-swap/

Add `?token=<address>` to open the site with that token selected, or use the
"Copy swap link" button.

## Layout

- `contracts/`: the token and pool contracts
- `test/`: tests and the stand-in chain
- `scripts/deploy.mjs`: testnet deployment
- `web/`: the site. Name and colours are in `web/src/config.js`.

## Testnet deployment (chain 1423)

- TEST token: `0xe7c13f7bf961537d1f47311c6ae1d53172f0bd47`
- Pool: `0x5066f3a589f836f73688887e93d844db018baeed`

The site already points at these (`web/src/deployment.json`), so `npm run dev`
works without deploying. Against this pool we ran adding and removing
liquidity, buying, selling and a token-to-token swap with TEST and a throwaway
token. PLAY, NOVA and BET were run only in the stand-in chain, using their
on-chain source.

## Limits

- Fee-on-transfer tokens are refused. BET's tax applies to its bound exchanges,
  which do not include this pool.
- Anyone can list a token with any name. Check addresses.
- No audit. Do not use with real funds.
