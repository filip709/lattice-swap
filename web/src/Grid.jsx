import { useCallback, useEffect, useState } from 'react';
import { useAsentum, useWallet, ase1ToHex, toAse1 } from '@asentum/connect';
import { POOL, PREVIOUS_POOL, BADGES } from './config';

const NODES = [
  ['First swap', 'Swap any amount once.'],
  ['Sell for ASE', 'Swap a token back into ASE.'],
  ['Token to token', 'Swap one token straight into another.'],
  ['Two days', 'Swap on two different days.'],
  ['2 tokens', 'Trade two different tokens.'],
  ['3 tokens', 'Trade three different tokens.'],
  ['4 tokens', 'Trade four different tokens.'],
  ['5 tokens', 'Trade five different tokens.'],
  ['Add liquidity', 'Put ASE and a token into a pool.'],
  ['Keep 7 days', 'Leave liquidity in for 7 days.'],
  ['Keep 30 days', 'Leave liquidity in for 30 days.'],
  ['2 pools', 'Provide to two different pools.'],
  ['2 weeks', 'Be active in 2 different weeks.'],
  ['4 weeks', 'Be active in 4 different weeks.'],
  ['8 weeks', 'Be active in 8 different weeks.'],
  ['12 weeks', 'Be active in 12 different weeks.'],
];
const ROWS = ['First steps', 'Explorer', 'Provider', 'Regular', 'Full lattice'];
const QUESTS = ['Swap two different tokens', 'Make a token to token swap', 'Add or keep liquidity'];
const rowNodes = (lit, kind) => (kind === 4 ? lit : lit.slice(kind * 4, kind * 4 + 4));

const x = (column) => 45 + column * 90;
const y = (row) => 36 + row * 80;

function Board({ lit, picked, onPick }) {
  return (
    <div className="board">
      <svg viewBox="0 0 360 326" aria-hidden="true">
        {[0, 1, 2, 3].flatMap((r) => [
          ...[0, 1, 2].map((c) => <path key={`h${r}${c}`} className={lit[r * 4 + c] && lit[r * 4 + c + 1] ? 'on' : ''} d={`M${x(c)} ${y(r)}H${x(c + 1)}`} />),
          ...(r < 3 ? [0, 1, 2, 3].map((c) => <path key={`v${r}${c}`} className="cross" d={`M${x(c)} ${y(r)}V${y(r + 1)}`} />) : []),
        ])}
      </svg>
      {NODES.map(([name], i) => (
        <button key={name} className={`node${lit[i] ? ' on' : ''}${picked === i ? ' picked' : ''}`} aria-label={`${name}, ${lit[i] ? 'done' : 'not done'}`}
          style={{ left: `${(x(i % 4) / 360) * 100}%`, top: `${(y(Math.floor(i / 4)) / 326) * 100}%` }} onClick={() => onPick(i)}>
          <i />
          <span>{name}</span>
        </button>
      ))}
    </div>
  );
}

/** A wallet's grid. With `viewing` set it shows someone else's, read only. */
export default function Grid({ dex, viewing }) {
  const client = useAsentum();
  const { address, connected } = useWallet();
  const own = address ? (ase1ToHex(address) ?? address.toLowerCase()) : null;
  const user = viewing ?? own;
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState(0);
  const [copied, setCopied] = useState('');

  const refresh = useCallback(async () => {
    if (!user) return setData(null);
    try {
      const [progress, badges, before] = await Promise.all([
        client.view(POOL, 'progress', [user]),
        client.view(BADGES, 'badgesOf', [user]),
        PREVIOUS_POOL ? client.view(PREVIOUS_POOL, 'progress', [user]) : null,
      ]);
      const nodes = progress.nodes.map((lit, i) => lit || Boolean(before?.nodes[i]));
      setData({ user, ...progress, nodes, badges });
      setError('');
    } catch (err) {
      setError('Could not read the lattice: ' + err.message);
    }
  }, [client, user]);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 10_000);
    return () => clearInterval(timer);
  }, [refresh]);

  if (!user) return <button className="primary" onClick={() => dex.run('', async () => {})}>Connect wallet to see your lattice</button>;

  const current = data?.user === user ? data : null;
  const lit = current?.nodes ?? Array(16).fill(false);
  const ready = ROWS.map((_, k) => current && !current.badges[k] && rowNodes(lit, k).every(Boolean));

  function claim(kind) {
    dex.run(`${ROWS[kind]} badge is now in your wallet`, async () => {
      await dex.send('Claim badge', BADGES, 'claim', [String(kind)]);
      await refresh();
    });
  }

  async function share() {
    const link = `${window.location.origin}${window.location.pathname}?lattice=${toAse1(user)}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopied('Link copied');
    } catch {
      setCopied(link);
    }
  }

  return (
    <>
      <div className="row">
        <b>{viewing ? `${toAse1(viewing).slice(0, 10)}…'s lattice` : 'Your lattice'}</b>
        <span className="muted">{current ? `${lit.filter(Boolean).length} of 16 lit` : 'Loading…'}</span>
      </div>
      <Board lit={lit} picked={picked} onPick={setPicked} />
      <div className="field"><b>{NODES[picked][0]}</b> <span className="muted">{NODES[picked][1]}</span></div>

      <b>Badges</b>
      <div className="badges">
        {ROWS.map((name, k) => {
          const number = current?.badges[k];
          const count = rowNodes(lit, k).filter(Boolean).length;
          return (
            <div key={name} className={number || ready[k] ? 'badge on' : 'badge'}>
              <b>{name}</b>
              <span>{number ? `#${number}` : ready[k] ? 'Claim' : `${count} of ${k === 4 ? 16 : 4}`}</span>
            </div>
          );
        })}
      </div>
      {!viewing && connected && ready.map((is, k) => is && (
        <button key={k} className="primary" disabled={dex.status.busy} onClick={() => claim(k)}>Claim {ROWS[k]} badge</button>
      ))}
      <p className="muted small">A badge is an NFT that stays in your wallet and cannot be sent. You pay only the network fee, at most about 0.000000000002 ASE with default gas.</p>

      {!viewing && (
        <>
          <div className="row">
            <b>This week</b>
            <span className="muted">{current?.streak ?? 0} week streak · {current?.skips ?? 0} skip saved</span>
          </div>
          {QUESTS.map((quest, i) => (
            <div className="row" key={quest}>
              <span>{quest}</span>
              <span className={current?.quests[i] ? 'done' : 'muted'}>{current?.quests[i] ? 'Done' : 'To do'}</span>
            </div>
          ))}
        </>
      )}
      <div className="row actions">
        {viewing ? <a href={window.location.pathname}>Open your own</a> : <button className="chip" onClick={share}>Share my lattice</button>}
        <span className="muted">{copied}</span>
      </div>
      {error && <p className="danger">{error}</p>}
    </>
  );
}
