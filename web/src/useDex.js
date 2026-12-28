import { useCallback, useEffect, useState } from 'react';
import { useAsentum, useWallet, ase1ToHex } from '@asentum/connect';
import { POOL } from './config';

// Testnet blocks can be slow; the library's one-minute default gives up too early.
const WAIT_MS = 5 * 60_000;

/** Reads the watched pools and balances, and sends transactions one step at a time. */
export function useDex(watched) {
  const client = useAsentum();
  const { address, connected, openConnect } = useWallet();
  const account = address ? (ase1ToHex(address) ?? address.toLowerCase()) : null;
  const [state, setState] = useState({ ase: 0n, pools: {}, balances: {}, shares: {} });
  const [status, setStatus] = useState({ text: '', error: false, busy: false });
  const [readError, setReadError] = useState('');
  const key = watched.filter((t) => t !== 'ASE').join(',');

  const refresh = useCallback(async () => {
    try {
      const next = { ase: 0n, pools: {}, balances: {}, shares: {} };
      if (account) next.ase = BigInt(await client.balanceOf(account));
      await Promise.all(
        key.split(',').filter(Boolean).map(async (token) => {
          const pool = await client.view(POOL, 'getPool', [token]);
          next.pools[token] = { reserveAse: BigInt(pool.reserveAse), reserveToken: BigInt(pool.reserveToken), totalShares: BigInt(pool.totalShares) };
          if (!account) return;
          const [balance, shares] = await Promise.all([client.view(token, 'balanceOf', [account]), client.view(POOL, 'sharesOf', [token, account])]);
          next.balances[token] = BigInt(balance);
          next.shares[token] = BigInt(shares);
        }),
      );
      setState(next);
      setReadError('');
    } catch (err) {
      setReadError('Could not read the pool: ' + err.message);
    }
  }, [client, account, key]);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 10_000);
    return () => clearInterval(timer);
  }, [refresh]);

  async function send(label, to, method, args = [], value = 0n, options) {
    setStatus({ text: `${label}: confirm in your wallet`, error: false, busy: true });
    const hash = await client.call(to, method, args, String(value), options);
    setStatus({ text: `${label}: sent, waiting for a block. This can take a few minutes. (${hash})`, error: false, busy: true });
    let receipt;
    try {
      receipt = await client.waitReceipt(hash, WAIT_MS);
    } catch {
      // Not a failure: the transaction is out and can still land.
      throw new Error(`${label} is not confirmed yet. It may still go through, so check your balance before you try again. (${hash})`);
    }
    if (!receipt.success) throw new Error(receipt.error || `${label} was reverted`);
  }

  // Approves exactly what the next call needs, and only when it is short.
  async function ensureAllowance(token, amount, spender = POOL) {
    const allowed = BigInt(await client.view(token, 'allowance', [account, spender]));
    if (allowed < amount) await send('Approve token', token, 'approve', [spender, String(amount)]);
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

  return { connected, state, status, readError, run, send, ensureAllowance };
}
