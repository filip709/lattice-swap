import { useCallback, useEffect, useRef, useState } from 'react';
import { useAsentum, useWallet, ase1ToHex } from '@asentum/connect';
import { POOL } from './config';

// Testnet blocks can be slow; the library's one-minute default gives up too early.
const WAIT_MS = 5 * 60_000;

const IDLE = { kind: '', title: '', text: '', hash: '', busy: false };

/** Reads the watched pools and balances, and sends transactions one step at a time. */
export function useDex(watched) {
  const client = useAsentum();
  const { address, connected, openConnect } = useWallet();
  const account = address ? (ase1ToHex(address) ?? address.toLowerCase()) : null;
  const [state, setState] = useState({ ase: 0n, pools: {}, balances: {}, shares: {} });
  const [status, setStatus] = useState(IDLE);
  const [readError, setReadError] = useState('');
  // The testnet server now and then fails a read that works on the next try.
  const misses = useRef(0);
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
      misses.current = 0;
      setReadError('');
    } catch (err) {
      // Keep the last numbers and try again; only a lasting problem is shown.
      misses.current += 1;
      if (misses.current >= 3) setReadError('The testnet is not answering properly, retrying: ' + err.message);
      else setTimeout(refresh, 2000);
    }
  }, [client, account, key]);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 10_000);
    return () => clearInterval(timer);
  }, [refresh]);

  async function send(label, to, method, args = [], value = 0n, options) {
    const waiting = (text, hash = '') => setStatus({ kind: 'wait', title: label, text, hash, busy: true });
    // What goes wrong keeps the name of the step and, once sent, its id.
    const failed = (title, message, hash = '') => Object.assign(new Error(message), { title, hash });
    waiting('Confirm in your wallet.');
    let hash;
    for (let attempt = 1; !hash; attempt++) {
      try {
        hash = await client.call(to, method, args, String(value), options);
      } catch (err) {
        // The wallet reads from the testnet before it sends. When such a read
        // fails nothing has gone out, so it is safe to ask again. A failed
        // POST is not repeated: the transaction may have arrived.
        const unanswered = /RPC GET \S+ failed: 50[234]/.test(err.message);
        if (!unanswered) throw failed(`${label} was not sent`, err.message);
        if (attempt === 3) throw failed(`${label} was not sent`, 'The testnet server is not answering. Nothing was sent, so try again in a minute.');
        waiting('The testnet server did not answer, trying again. Your wallet may ask you once more.');
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
    }
    waiting('Sent. Waiting for a block, which can take a few minutes.', hash);
    let receipt;
    try {
      receipt = await client.waitReceipt(hash, WAIT_MS);
    } catch {
      // Not a failure: the transaction is out and can still land.
      throw failed(`${label} is not confirmed yet`, 'It may still go through, so check your balance before you try again.', hash);
    }
    if (!receipt.success) throw failed(`${label} failed`, receipt.error || 'The transaction was reverted.', hash);
    return hash;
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
      // Keep the last transaction id on the success message.
      setStatus((last) => (done ? { kind: 'ok', title: done, text: '', hash: last.hash, busy: false } : IDLE));
    } catch (err) {
      setStatus({ kind: 'error', title: err.title ?? 'Something went wrong', text: err.message, hash: err.hash ?? '', busy: false });
    }
    await refresh();
  }

  // Hides the message. A running transaction stays busy and shows its next step.
  const dismiss = useCallback(() => setStatus((last) => ({ ...IDLE, busy: last.busy })), []);

  return { connected, state, status, readError, run, send, ensureAllowance, dismiss };
}
