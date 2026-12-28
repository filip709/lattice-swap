import { useCallback, useEffect, useState } from 'react';
import { useAsentum, useWallet, ase1ToHex } from '@asentum/connect';
import { POOL, TOKEN } from './config';

/** Reads pool and account state, and sends transactions one step at a time. */
export function useDex() {
  const client = useAsentum();
  const { address, connected, openConnect } = useWallet();
  const account = address ? (ase1ToHex(address) ?? address.toLowerCase()) : null;
  const [state, setState] = useState(null);
  const [status, setStatus] = useState({ text: '', error: false, busy: false });
  const [readError, setReadError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const pool = await client.view(POOL, 'getPool', []);
      const next = { reserveAse: BigInt(pool.reserveAse), reserveToken: BigInt(pool.reserveToken), totalShares: BigInt(pool.totalShares), ase: 0n, token: 0n, shares: 0n };
      if (account) {
        const [ase, token, shares] = await Promise.all([
          client.balanceOf(account),
          client.view(TOKEN, 'balanceOf', [account]),
          client.view(POOL, 'sharesOf', [account]),
        ]);
        Object.assign(next, { ase: BigInt(ase), token: BigInt(token), shares: BigInt(shares) });
      }
      setState(next);
      setReadError('');
    } catch (err) {
      setReadError('Could not read the pool: ' + err.message);
    }
  }, [client, account]);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 10_000);
    return () => clearInterval(timer);
  }, [refresh]);

  async function send(label, to, method, args = [], value = 0n) {
    setStatus({ text: `${label}: confirm in your wallet`, error: false, busy: true });
    const hash = await client.call(to, method, args, String(value));
    setStatus({ text: `${label}: waiting for the block`, error: false, busy: true });
    const receipt = await client.waitReceipt(hash);
    if (!receipt.success) throw new Error(receipt.error || `${label} was reverted`);
  }

  // Approves exactly what the next call needs, and only when it is short.
  async function ensureAllowance(amount) {
    const allowed = BigInt(await client.view(TOKEN, 'allowance', [account, POOL]));
    if (allowed < amount) await send('Approve token', TOKEN, 'approve', [POOL, String(amount)]);
  }

  async function run(done, steps) {
    if (!connected) return openConnect();
    try {
      await steps();
      setStatus({ text: done, error: false, busy: false });
    } catch (err) {
      setStatus({ text: err.message, error: true, busy: false });
    }
    await refresh();
  }

  return { client, connected, state, status, readError, run, send, ensureAllowance };
}
