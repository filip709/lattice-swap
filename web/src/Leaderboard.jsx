import { useCallback, useEffect, useState } from 'react';
import { useAsentum, useWallet, ase1ToHex, toAse1 } from '@asentum/connect';
import { POOL, PREVIOUS_POOL, BADGES, LEADERBOARD } from './config';

const SHOWN = 20;
// How many wallets are read at once, to go easy on the public RPC.
const BATCH = 5;
const short = (wallet) => {
  const name = toAse1(wallet);
  return `${name.slice(0, 8)}…${name.slice(-4)}`;
};

/** Wallets that chose to be listed, ranked by lit nodes and then badges. */
export default function Leaderboard({ dex, tokens }) {
  const client = useAsentum();
  const { address } = useWallet();
  const user = address ? (ase1ToHex(address) ?? address.toLowerCase()) : null;
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState('');

  const refresh = useCallback(async () => {
    try {
      const members = [];
      for (let total = 1; members.length < total; ) {
        const page = await client.view(LEADERBOARD, 'members', [String(members.length)]);
        total = page.total;
        if (!page.list.length) break;
        members.push(...page.list);
      }
      const score = async ({ wallet, team }) => {
        const [progress, before, badges] = await Promise.all([
          client.view(POOL, 'progress', [wallet]),
          PREVIOUS_POOL ? client.view(PREVIOUS_POOL, 'progress', [wallet]) : null,
          client.view(BADGES, 'badgesOf', [wallet]),
        ]);
        const nodes = progress.nodes.filter((lit, i) => lit || before?.nodes[i]).length;
        return { wallet, team, nodes, badges: badges.filter(Boolean).length };
      };
      // The connected wallet is scored too, so it sees its row before joining.
      const listed = members.some((m) => m.wallet === user);
      const all = listed || !user ? members : [...members, { wallet: user, team: '', hidden: true }];
      const rows = [];
      for (let i = 0; i < all.length; i += BATCH) {
        rows.push(...(await Promise.all(all.slice(i, i + BATCH).map(async (m) => ({ ...(await score(m)), hidden: m.hidden })))));
      }
      rows.sort((a, b) => b.nodes - a.nodes || b.badges - a.badges);
      setData({ user, listed, total: members.length, rows });
      setError('');
    } catch (err) {
      setError('Could not read the leaderboard: ' + err.message);
    }
  }, [client, user]);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 30_000);
    return () => clearInterval(timer);
  }, [refresh]);

  const current = data?.user === user ? data : null;
  const ranked = current?.rows.filter((r) => !r.hidden) ?? [];
  const mine = current?.rows.find((r) => r.wallet === user);
  const myRank = ranked.indexOf(mine) + 1;
  const top = ranked.slice(0, SHOWN);
  const rows = mine && !top.includes(mine) ? [...top, mine] : top;
  const team = picked || mine?.team || tokens[0].address;
  const symbol = (a) => tokens.find((t) => t.address === a)?.symbol ?? (a ? short(a) : '—');

  function join() {
    dex.run('You are on the leaderboard', async () => {
      await dex.send('Join leaderboard', LEADERBOARD, 'join', [team]);
      await refresh();
    });
  }

  function leave() {
    dex.run('You left the leaderboard', async () => {
      await dex.send('Leave leaderboard', LEADERBOARD, 'leave');
      await refresh();
    });
  }

  return (
    <>
      <div className="row">
        <b>Most nodes lit</b>
        <span className="muted">{current ? `${current.total} listed` : 'Loading…'}</span>
      </div>
      <table className="ranks">
        <thead>
          <tr><th scope="col">#</th><th scope="col">Wallet</th><th scope="col">Nodes</th><th scope="col">Badges</th><th scope="col">Team</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.wallet} className={r.wallet === user ? 'mine' : ''}>
              <td>{r.hidden ? '·' : ranked.indexOf(r) + 1}</td>
              <th scope="row">{r.wallet === user ? (r.hidden ? 'You (hidden)' : 'You') : <a href={`?lattice=${toAse1(r.wallet)}`}>{short(r.wallet)}</a>}</th>
              <td>{r.nodes}</td>
              <td>{r.badges}</td>
              <td>{symbol(r.team)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {current && !ranked.length && <p className="muted">Nobody is listed yet.</p>}
      <p className="muted small">Ranked by variety and return visits. The amount traded never counts.</p>
      {!user ? (
        <button className="primary" onClick={() => dex.run('', async () => {})}>Connect wallet to join</button>
      ) : (
        <>
          <label className="row">
            <span>Your team</span>
            <select value={team} onChange={(e) => setPicked(e.target.value)}>
              {tokens.map((t) => <option key={t.address} value={t.address}>{t.symbol}</option>)}
            </select>
          </label>
          <p className="muted small">
            {current?.listed ? `Others can see you on the board${myRank ? `, at number ${myRank}` : ''}.` : 'You are not on the board. Only you see your row. Joining is one wallet confirmation.'}
          </p>
          {current?.listed ? (
            <>
              {team !== mine?.team && <button className="primary" disabled={dex.status.busy} onClick={join}>Change team</button>}
              <button className="chip" disabled={dex.status.busy} onClick={leave}>Leave the leaderboard</button>
            </>
          ) : (
            <button className="primary" disabled={dex.status.busy || !current} onClick={join}>Show me on the leaderboard</button>
          )}
        </>
      )}
      {error && <p className="danger">{error}</p>}
    </>
  );
}
