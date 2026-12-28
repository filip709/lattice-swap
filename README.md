# Lattice

A small swap dapp for the Asentum testnet. One contract holds a constant-product
(x * y = k) pool between native ASE and each ARC-20 token, with a 0.3% fee.
Token-to-token swaps go through ASE in one transaction.

The site lists TEST, PLAY, NOVA and BET, and other tokens can be added by
address. A pool opens with the first deposit, which also sets its price.

## Run it

    npm install
    npm test          # contract tests against an in-memory stand-in
    npm run deploy    # deploys token and pool to the testnet
    npm run dev       # opens the site locally

The first `npm run deploy` creates a deployer key in `.deployer.json` (ignored
by git), prints its address and stops. Send that address some test ASE from the
Asentum airdrop dashboard, then run it again. Afterwards connect your wallet on
the site, press "Get 1000 TEST", and add the first liquidity.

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
