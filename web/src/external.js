import { useEffect, useState } from 'react';
import { useAsentum } from '@asentum/connect';

// Other exchanges on the Asentum testnet. Both price with x*y=k, mark native ASE
// with the same placeholder address and expose poolForPair, quote and swapExactIn.
// The Lattice pool forwards swaps to them (and lists the same two addresses), so
// that they count on the grid. Prices are read from them directly.
export const NATIVE = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
export const EXCHANGES = [
  { name: 'AseDex', address: '0xc3833b73eb30242289e533b3e97c4b72b97e24e9' },
  { name: 'AuraSwap', address: '0x63f640a9b98b6f28e06cb5cc0fce5d72b6c0eabd' },
];

/**
 * Where a token trades against ASE elsewhere, and the token's own trade tax.
 * A token may charge tax on trades with these exchanges (BET does).
 */
export function useMarkets(token) {
  const client = useAsentum();
  const [found, setFound] = useState({ token: null, pools: [], buyTax: 0n, sellTax: 0n });

  useEffect(() => {
    if (!token) return;
    let stale = false;
    const tax = (method) => client.view(token, method, []).then((v) => BigInt(v), () => 0n);
    Promise.all([
      Promise.all(EXCHANGES.map((x) => client.view(x.address, 'poolForPair', [NATIVE, token]).then((id) => (id ? { ...x, id: String(id) } : null), () => null))),
      tax('buyTaxBps'),
      tax('sellTaxBps'),
    ]).then(([pools, buyTax, sellTax]) => {
      if (!stale) setFound({ token, pools: pools.filter(Boolean), buyTax, sellTax });
    });
    return () => {
      stale = true;
    };
  }, [client, token]);

  return found.token === token ? { ...found, loading: false } : { pools: [], buyTax: 0n, sellTax: 0n, loading: Boolean(token) };
}
