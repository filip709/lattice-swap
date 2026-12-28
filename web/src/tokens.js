import { useState } from 'react';
import { useAsentum, ase1ToHex } from '@asentum/connect';
import { TOKENS } from './config';

export const ASE = { address: 'ASE', symbol: 'ASE', decimals: 18 };
const STORE = 'lattice.tokens';

const saved = () => {
  try {
    return JSON.parse(localStorage.getItem(STORE)) || [];
  } catch {
    return [];
  }
};

/** The default tokens plus any the user added by address (kept in this browser). */
export function useTokens() {
  const client = useAsentum();
  const [added, setAdded] = useState(saved);
  const tokens = [...TOKENS, ...added];

  async function addToken(input) {
    const text = input.trim().toLowerCase();
    const address = /^0x[0-9a-f]{40}$/.test(text) ? text : ase1ToHex(text);
    if (!address) throw new Error('That is not a valid address.');
    const known = tokens.find((t) => t.address === address);
    if (known) return known;
    let symbol, decimals;
    try {
      symbol = String(await client.view(address, 'symbol', []));
      decimals = Number(await client.view(address, 'decimals', []));
    } catch {
      throw new Error('Could not read a token at that address.');
    }
    if (!symbol || !Number.isInteger(decimals) || decimals < 0 || decimals > 36) throw new Error('That contract does not look like a token.');
    const token = { address, symbol: symbol.slice(0, 12), decimals, custom: true };
    const next = [...added, token];
    localStorage.setItem(STORE, JSON.stringify(next));
    setAdded(next);
    return token;
  }

  return { tokens, addToken };
}
