import { useState } from 'react';
import { ConnectButton } from '@asentum/connect';
import { BRAND, POOL, TOKEN } from './config';
import { ASE, useTokens } from './tokens';
import { formatAmount } from './amounts';
import { useDex } from './useDex';
import Swap from './Swap';
import Liquidity from './Liquidity';

function Dex() {
  const { tokens, addToken } = useTokens();
  const [tab, setTab] = useState('Swap');
  const [pair, setPair] = useState([ASE.address, TOKEN]);
  const [poolToken, setPoolToken] = useState(TOKEN);
  const [input, setInput] = useState('');
  const [addError, setAddError] = useState('');
  const watched = tab === 'Swap' ? pair : [poolToken];
  const dex = useDex(watched);
  const { state, status, readError } = dex;
  const shown = watched.map((a) => tokens.find((t) => t.address === a)).filter(Boolean);
  const faucet = tokens.find((t) => t.faucet);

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
          {['Swap', 'Liquidity'].map((name) => (
            <button key={name} className={name === tab ? 'tab on' : 'tab'} onClick={() => setTab(name)}>{name}</button>
          ))}
        </nav>
        {tab === 'Swap'
          ? <Swap dex={dex} options={[ASE, ...tokens]} pair={pair} setPair={setPair} />
          : <Liquidity dex={dex} tokens={tokens} token={poolToken} setToken={setPoolToken} />}
        {shown.some((t) => t.custom) && <p className="danger">You added this token by address. Anyone can create a token with any name, so check the address.</p>}
        <p role="status" className={status.error || readError ? 'danger' : 'muted'}>{status.text || readError}</p>
      </section>
      <footer className="muted">
        {shown.map((t) => state.pools[t.address] && (
          <p key={t.address}>Pool: {formatAmount(state.pools[t.address].reserveAse, 4)} ASE and {formatAmount(state.pools[t.address].reserveToken, 2, t.decimals)} {t.symbol}</p>
        ))}
        {faucet && (
          <button className="chip" disabled={status.busy} onClick={() => dex.run('Test tokens received', () => dex.send('Faucet', faucet.address, 'faucet'))}>
            Get 1000 {faucet.symbol}
          </button>
        )}
        <form className="row" onSubmit={add}>
          <input aria-label="Token address" placeholder="Add a token by address (ase1…)" value={input} onChange={(e) => setInput(e.target.value)} />
          <button className="chip" disabled={!input.trim()}>Add</button>
        </form>
        {addError && <p className="danger">{addError}</p>}
      </footer>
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
