import { useCallback, useEffect, useState } from 'react';
import { useAsentum, useWallet, ase1ToHex, toAse1 } from '@asentum/connect';
import { POOL, BADGES, LEADERBOARD, LEADERBOARD_DEPOSIT } from './config';
import { readProgress } from './progress';

const SHOWN = 20;
// The most wallets read, so that a crowd of fake ones cannot stall the page.
// The first to join are read, so later spam does not push them off.
const READ = 200;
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
      let total = 1;
      while (members.length < Math.min(total, READ)) {
        const page = await client.view(LEADERBOARD, 'members', [String(members.length)]);
        total = page.total;
        if (!page.list.length) break;
        members.push(...page.list);
      }
      const score = async ({ wallet, team }) => {
        const [progress, badges] = await Promise.all([readProgress(client, POOL, wallet), client.view(BADGES, 'badgesOf', [wallet])]);
        const nodes = progress.nodes.filter(Boolean).length;
        return { wallet, team, nodes, badges: badges.filter(Boolean).length };
      };
      // The connected wallet is scored too, so it sees its row before joining.
      let own = members.find((m) => m.wallet === user);
      // Beyond the wallets read, the caller's own place on the list is unknown,
      // so look through the rest of it.
      for (let start = members.length; !own && user && start < total; start += 100) {
        own = (await client.view(LEADERBOARD, 'members', [String(start)])).list.find((m) => m.wallet === user);
        if (own) members.push(own);
      }
      const listed = Boolean(own);
      const all = listed || !user ? members : [...members, { wallet: user, team: '', hidden: true }];
      const rows = [];
      for (let i = 0; i < all.length; i += BATCH) {
        rows.push(...(await Promise.all(all.slice(i, i + BATCH).map(async (m) => ({ ...(await score(m)), hidden: m.hidden })))));
      }
      rows.sort((a, b) => b.nodes - a.nodes || b.badges - a.badges);
      setData({ user, listed, total, rows });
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
      await dex.send('Join leaderboard', LEADERBOARD, 'join', [team], current.listed ? 0n : LEADERBOARD_DEPOSIT);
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
            {current?.listed ? `Others can see you on the board${myRank ? `, at number ${myRank}` : ''}.` : 'You are not on the board. Only you see your row. Joining takes a 0.01 ASE deposit, which you get back when you leave.'}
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
