import { useCallback, useEffect, useState } from 'react';
import { useAsentum, useWallet, ase1ToHex, toAse1 } from '@asentum/connect';
import { POOL, BADGES } from './config';

const GOALS = [10, 25, 50, 100];

// 100 places in a rounded shape, filled from the middle outwards.
const ROWS = [[8, 75], [10, 45], [10, 45], [12, 15], [12, 15], [12, 15], [12, 15], [10, 45], [8, 75], [6, 105]];
const DOTS = ROWS.flatMap(([count, left], row) => Array.from({ length: count }, (_, i) => ({ x: left + i * 30, y: 15 + row * 27 }))).sort(
  (a, b) => Math.hypot(a.x - 180, a.y - 136) - Math.hypot(b.x - 180, b.y - 136),
);

/** Everyone who has swapped a token, one dot each, and the badges the group unlocks. */
export default function Community({ dex, tokens, token: selected, setToken }) {
  const client = useAsentum();
  const { address } = useWallet();
  const user = address ? (ase1ToHex(address) ?? address.toLowerCase()) : null;
  const info = tokens.find((t) => t.address === selected) ?? tokens[0];
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');

  const refresh = useCallback(async () => {
    try {
      const who = user ?? '0x0000000000000000000000000000000000000000';
      const [grid, badges] = await Promise.all([
        client.view(POOL, 'community', [info.address, who]),
        user ? client.view(BADGES, 'communityBadgesOf', [user, info.address]) : [0, 0, 0, 0],
      ]);
      setData({ key: info.address + who, ...grid, badges });
      setError('');
    } catch (err) {
      setError('Could not read the grid: ' + err.message);
    }
  }, [client, user, info.address]);

  useEffect(() => {
    setCopied('');
    refresh();
    const timer = setInterval(refresh, 10_000);
    return () => clearInterval(timer);
  }, [refresh]);

  const current = data?.key === info.address + (user ?? '0x0000000000000000000000000000000000000000') ? data : null;
  const wallets = current?.wallets ?? 0;
  const next = GOALS.find((goal) => wallets < goal);

  function claim(goal) {
    dex.run(`${info.symbol} ${goal} badge is now in your wallet`, async () => {
      await dex.send('Claim badge', BADGES, 'claimCommunity', [info.address, String(goal)]);
      await refresh();
    });
  }

  async function invite() {
    const link = `${window.location.origin}${window.location.pathname}?tab=community&token=${toAse1(info.address)}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopied('Link copied');
    } catch {
      setCopied(link);
    }
  }

  return (
    <>
      <div className="picker">
        {tokens.map((t) => (
          <button key={t.address} className={t.address === info.address ? 'chip on' : 'chip'} onClick={() => setToken(t.address)}>{t.symbol}</button>
        ))}
      </div>
      <div className="row">
        <b>{info.symbol} lattice</b>
        <span className="muted">{current ? `${wallets} of 100 wallets` : 'Loading…'}</span>
      </div>
      <svg className="crowd" viewBox="0 0 360 270" role="img" aria-label={`${wallets} of 100 places filled`}>
        {DOTS.map((dot, i) => {
          const mine = current?.place === i + 1;
          return <circle key={i} cx={dot.x} cy={dot.y} r={mine ? 9 : 6} className={mine ? 'mine' : i < wallets ? 'on' : ''} />;
        })}
      </svg>
      <p className="muted small">
        Each dot is one wallet that swapped {info.symbol}. {current?.place > 0 ? (current.place > 100 ? `You joined as number ${current.place}.` : 'The blue one is you.') : 'Swap it to join.'}
      </p>
      <div className="badges">
        {GOALS.map((goal, i) => {
          const number = current?.badges[i];
          return (
            <div key={goal} className={wallets >= goal ? 'badge on' : 'badge'}>
              <b>{goal}</b>
              <span>{number ? `Yours #${number}` : wallets >= goal ? 'Reached' : 'wallets'}</span>
            </div>
          );
        })}
      </div>
      {current && next && <p>{next - wallets} more wallets to the next shape. Everyone in the grid can then claim the {info.symbol} {next} badge.</p>}
      {current?.place > 0 && GOALS.map((goal, i) => wallets >= goal && !current.badges[i] && (
        <button key={goal} className="primary" disabled={dex.status.busy} onClick={() => claim(goal)}>Claim {info.symbol} {goal} badge</button>
      ))}
      <div className="row actions">
        <button className="chip" onClick={invite}>Copy {info.symbol} invite link</button>
        <span className="muted">{copied}</span>
      </div>
      {error && <p className="danger">{error}</p>}
    </>
  );
}
