# Lattice

A small swap dapp for the Asentum testnet: one pool between native ASE and a
test token (`TEST`), constant product (x * y = k), 0.3% fee.

## Run it

    npm install
    npm test          # contract tests against an in-memory stand-in
    npm run deploy    # deploys token and pool to the testnet
    npm run dev       # opens the site locally

The first `npm run deploy` creates a deployer key in `.deployer.json` (ignored
by git), prints its address and stops. Send that address some test ASE from the
Asentum airdrop dashboard, then run it again. Afterwards connect your wallet on
the site, press "Get 1000 TEST", and add the first liquidity.

## Layout

- `contracts/`: the token and pool contracts
- `test/`: tests and the stand-in chain
- `scripts/deploy.mjs`: testnet deployment
- `web/`: the site. Name and colours are in `web/src/config.js`.

## Testnet deployment (chain 1423)

- Token: `0xe7c13f7bf961537d1f47311c6ae1d53172f0bd47`
- Pool: `0x2913b7501125eb6d65bf0960b08b8fea557dd54c`

The site already points at these (`web/src/deployment.json`), so `npm run dev`
works without deploying. Init, adding and removing liquidity, swaps in both
directions, the faucet and a refused swap were run against them.

## Limits

- Wallet signing from the site (browser extension or Telegram) has not been
  tested; the testnet run signed with `@asentum/sdk`.
- Anyone can call `init`, so check that the deploy script's `init` succeeded
  before using a pool.
- No audit. Do not use with real funds.
