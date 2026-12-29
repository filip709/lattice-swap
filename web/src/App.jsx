import { useEffect, useState } from 'react';
import { ConnectButton, toAse1, ase1ToHex } from '@asentum/connect';
import { BRAND, POOL, TOKEN, LEADERBOARD } from './config';
import { ASE, useTokens } from './tokens';
import { formatAmount } from './amounts';
import { useDex } from './useDex';
import Swap from './Swap';
import Liquidity from './Liquidity';
import Grid from './Grid';
import Community from './Community';
import Leaderboard from './Leaderboard';
import OldPool from './OldPool';
import Toast from './Toast';

function Dex() {
  const { tokens, addToken, linkedToken, linkError } = useTokens();
  const [copied, setCopied] = useState('');
  // ?lattice=ase1… opens someone's grid, read only.
  const [viewing] = useState(() => ase1ToHex(new URLSearchParams(window.location.search).get('lattice') ?? ''));
  const [tab, setTab] = useState(() => (viewing ? 'My lattice' : new URLSearchParams(window.location.search).get('tab') === 'community' ? 'Community' : 'Swap'));
  const [pair, setPair] = useState([ASE.address, TOKEN]);
  const [poolToken, setPoolToken] = useState(TOKEN);
  const [crowdToken, setCrowdToken] = useState(TOKEN);
  const [input, setInput] = useState('');
  const [addError, setAddError] = useState('');
  const watched = tab === 'Swap' ? pair : tab === 'Liquidity' ? [poolToken] : [];
  const dex = useDex(watched);
  const { state, status, readError } = dex;
  // Tokens added by address do not count towards grids.
  const listed = tokens.filter((t) => !t.custom);
  const shown = watched.map((a) => tokens.find((t) => t.address === a)).filter(Boolean);

  useEffect(() => {
    if (!linkedToken) return;
    setPair([ASE.address, linkedToken.address]);
    setPoolToken(linkedToken.address);
    setCrowdToken(linkedToken.address);
  }, [linkedToken]);

  // The token a shared link should open with: the one being bought or pooled.
  const sharing = tokens.find((t) => t.address === (tab === 'Liquidity' ? poolToken : pair[1] !== ASE.address ? pair[1] : pair[0]));

  async function copyLink() {
    const link = `${window.location.origin}${window.location.pathname}?token=${toAse1(sharing.address)}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopied('Link copied');
    } catch {
      setCopied(link);
    }
    setTimeout(() => setCopied(''), 4000);
  }

  async function add(event) {
    event.preventDefault();
    try {
      const token = await addToken(input);
      setInput('');
      setAddError('');
      setPoolToken(token.address);
      setPair([ASE.address, token.address]);
    } catch (err) {
      setAddError(err.message);
    }
  }

  return (
    <>
      <section className="card">
        <nav>
          {['Swap', 'Liquidity', 'My lattice', 'Community', ...(LEADERBOARD ? ['Leaderboard'] : [])].map((name) => (
            <button key={name} className={name === tab ? 'tab on' : 'tab'} onClick={() => setTab(name)}>{name}</button>
          ))}
        </nav>
        {tab === 'Swap' && <Swap dex={dex} options={[ASE, ...tokens]} pair={pair} setPair={setPair} />}
        {tab === 'Liquidity' && (
          <>
            <Liquidity dex={dex} tokens={tokens} token={poolToken} setToken={setPoolToken} />
            <OldPool dex={dex} tokens={tokens} />
          </>
        )}
        {tab === 'My lattice' && <Grid dex={dex} viewing={viewing} />}
        {tab === 'Community' && <Community dex={dex} tokens={listed} token={crowdToken} setToken={setCrowdToken} />}
        {tab === 'Leaderboard' && <Leaderboard dex={dex} tokens={listed} />}
        {shown.some((t) => t.custom) && <p className="danger">You added this token by address. Anyone can create a token with any name, so check the address.</p>}
        {readError && <p className="danger">{readError}</p>}
      </section>
      <footer className="muted">
        {shown.map((t) => state.pools[t.address] && (
          <p key={t.address}>Pool: {formatAmount(state.pools[t.address].reserveAse, 4)} ASE and {formatAmount(state.pools[t.address].reserveToken, 2, t.decimals)} {t.symbol}</p>
        ))}
        {(tab === 'Swap' || tab === 'Liquidity') && sharing && <button className="chip" onClick={copyLink}>Copy {sharing.symbol} swap link</button>}
        {tokens.filter((t) => t.faucet).map((t) => (
          <button key={t.address} className="chip" disabled={status.busy} onClick={() => dex.run('Test tokens received', () => dex.send('Faucet', t.address, 'faucet'))}>
            Get 10 {t.symbol}
          </button>
        ))}
        <form className="row" onSubmit={add}>
          <input aria-label="Token address" placeholder="Add a token by address (ase1…)" value={input} onChange={(e) => setInput(e.target.value)} />
          <button className="chip" disabled={!input.trim()}>Add</button>
        </form>
        {(addError || linkError) && <p className="danger">{addError || linkError}</p>}
        {copied && <p>{copied}</p>}
      </footer>
      <Toast status={status} onClose={dex.dismiss} />
    </>
  );
}

// The logo: nine lattice points joined along one diagonal path.
function Mark() {
  return (
    <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
      <path d="M6 34L20 20L34 6M6 20L20 6M20 34L34 20" stroke="var(--accent2)" strokeWidth="2" fill="none" />
      {[6, 20, 34].flatMap((x) => [6, 20, 34].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="3" fill="var(--accent)" />))}
    </svg>
  );
}

export default function App() {
  return (
    <main>
      <header>
        <div className="brand">
          <Mark />
          <div>
            <h1>{BRAND.name}</h1>
            <span className="muted">{BRAND.tagline}</span>
          </div>
        </div>
        <ConnectButton bg={BRAND.colors.accent} color={BRAND.colors.onAccent} radius={999} />
      </header>
      {POOL && TOKEN ? <Dex /> : (
        <section className="card">
          <p>The contracts are not deployed yet. Run <code>npm run deploy</code>, or put the addresses in <code>web/src/deployment.json</code>.</p>
        </section>
      )}
    </main>
  );
}
