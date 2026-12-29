import deployment from './deployment.json';

// Name and colours live here so a rebrand is a one-file change.
export const BRAND = {
  name: 'Lattice',
  tagline: 'Swap on the Asentum testnet',
  colors: { bg: '#080b12', card: '#10151f', field: '#171f2e', line: '#26324a', text: '#eef2fb', muted: '#8c98b3', accent: '#7cf2c9', accent2: '#8f9bff', onAccent: '#05221a', danger: '#ff8f85' },
};
export const RPC = 'https://testnet.asentum.com';
export const TOKEN = deployment.token;
export const POOL = deployment.pool;
// Some nodes lit in earlier pools still show and count.
export const PREVIOUS_POOLS = deployment.previousPools ?? [];
export const BADGES = deployment.badges;
export const LEADERBOARD = deployment.leaderboard;
// The same deposit as contracts/leaderboard.js.
export const LEADERBOARD_DEPOSIT = 10n ** 16n;
// Earlier pools. Liquidity left there can still be withdrawn.
export const OLD_POOLS = deployment.oldPools ?? [];

// The default token list. Anything else is added by address on the site.
export const TOKENS = [
  { address: deployment.token, symbol: 'TEST', decimals: 18, faucet: true },
  { address: deployment.demo, symbol: 'DEMO', decimals: 18, faucet: true },
  { address: '0x2bda01c4e1d6d61652a1646734c9035fdd5d9783', symbol: 'PLAY', decimals: 18 },
  { address: '0xbea7c12cba13eddd8e8ad77ff8f62fcf27736d20', symbol: 'NOVA', decimals: 18 },
  { address: '0xb204604f7ce319891edde76feb662f6447135a57', symbol: 'BET', decimals: 18 },
];
