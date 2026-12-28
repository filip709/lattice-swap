import { useCallback, useEffect, useState } from 'react';
import { useAsentum, useWallet, ase1ToHex } from '@asentum/connect';
import { OLD_POOL } from './config';
import { deadline } from './amounts';

/** Lets a provider take everything back out of the previous pool. */
export default function OldPool({ dex, tokens }) {
  const client = useAsentum();
  const { address } = useWallet();
  const user = address ? (ase1ToHex(address) ?? address.toLowerCase()) : null;
  const [left, setLeft] = useState([]);

  const list = tokens.map((t) => t.address).join(',');
  const refresh = useCallback(async () => {
    if (!user || !OLD_POOL) return setLeft([]);
    const found = [];
    for (const token of list.split(',')) {
      try {
        const shares = String(await client.view(OLD_POOL, 'sharesOf', [token, user]));
        if (shares !== '0') found.push({ token, shares });
      } catch {
        // an unreadable pool is simply not offered
      }
    }
    setLeft(found);
  }, [client, user, list]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return left.map(({ token, shares }) => {
    const symbol = tokens.find((t) => t.address === token)?.symbol;
    return (
      <div className="position row" key={token}>
        <span>You still have {symbol} liquidity in the old pool.</span>
        <button className="chip" disabled={dex.status.busy} onClick={() => dex.run('Withdrawn from the old pool', async () => {
          // No minimums: you take your share of whatever the pool holds.
          await dex.send('Withdraw', OLD_POOL, 'removeLiquidity', [token, shares, '0', '0', deadline()]);
          await refresh();
        })}>Withdraw</button>
      </div>
    );
  });
}
