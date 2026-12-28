import { useState } from 'react';
import { ConnectButton } from '@asentum/connect';
import { BRAND, POOL, TOKEN, TOKEN_SYMBOL } from './config';
import { formatAmount } from './amounts';
import { useDex } from './useDex';
import Swap from './Swap';
import Liquidity from './Liquidity';

function Dex() {
  const dex = useDex();
  const [tab, setTab] = useState('Swap');
  const { state, status, readError } = dex;
  return (
    <>
      <section className="card">
        <nav>
          {['Swap', 'Liquidity'].map((name) => (
            <button key={name} className={name === tab ? 'tab on' : 'tab'} onClick={() => setTab(name)}>{name}</button>
          ))}
        </nav>
        {tab === 'Swap' ? <Swap dex={dex} /> : <Liquidity dex={dex} />}
        <p role="status" className={status.error || readError ? 'danger' : 'muted'}>{status.text || readError}</p>
      </section>
      <footer className="muted">
        {state && <p>Pool: {formatAmount(state.reserveAse, 2)} ASE and {formatAmount(state.reserveToken, 2)} {TOKEN_SYMBOL}</p>}
        <button className="chip" disabled={status.busy} onClick={() => dex.run('Test tokens received', () => dex.send('Faucet', TOKEN, 'faucet'))}>
          Get 1000 {TOKEN_SYMBOL}
        </button>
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
