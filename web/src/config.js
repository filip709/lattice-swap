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
export const TOKEN_SYMBOL = 'TEST';
