import { useEffect, useState } from 'react';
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
  const [linkedToken, setLinkedToken] = useState(null);
  const tokens = [...TOKENS, ...added];
  if (linkedToken && !tokens.some((t) => t.address === linkedToken.address)) tokens.push(linkedToken);

  // Reads a token's symbol and decimals from the chain, without saving it.
  async function lookup(input) {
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
    return { address, symbol: symbol.slice(0, 12), decimals, custom: true };
  }

  async function addToken(input) {
    const token = await lookup(input);
    if (!tokens.some((t) => t.address === token.address)) {
      const next = [...added, token];
      localStorage.setItem(STORE, JSON.stringify(next));
      setAdded(next);
    }
    return token;
  }

  // A swap link (?token=ase1…) selects that token. One that is not on the list
  // is shown for this visit only, so a link cannot add to the saved list.
  const [linkError, setLinkError] = useState('');
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('token');
    if (!wanted) return;
    lookup(wanted).then(setLinkedToken, (err) => setLinkError('Swap link: ' + err.message));
  }, []);

  return { tokens, addToken, linkedToken, linkError };
}
