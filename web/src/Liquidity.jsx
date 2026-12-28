import { useState } from 'react';
import { POOL, TOKEN_SYMBOL } from './config';
import { parseAmount, formatAmount, withSlippage, deadline } from './amounts';

const SLIPPAGE = 100; // 1%

export default function Liquidity({ dex }) {
  const { state, status, connected } = dex;
  const [aseText, setAseText] = useState('');
  const [tokenText, setTokenText] = useState('');
  const [percent, setPercent] = useState(100);
  const ase = parseAmount(aseText);
  const first = !state?.totalShares;
  // After the first deposit the pool price fixes the token side.
  const token = first ? parseAmount(tokenText) : ase ? (ase * state.reserveToken + state.reserveAse - 1n) / state.reserveAse : null;
  const short = ase && token && (ase > state?.ase || token > state?.token);

  const mine = state?.totalShares ? state.shares : 0n;
  const mineAse = mine ? (mine * state.reserveAse) / state.totalShares : 0n;
  const mineToken = mine ? (mine * state.reserveToken) / state.totalShares : 0n;

  function add() {
    dex.run('Liquidity added', async () => {
      const maxTokens = first ? token : (token * BigInt(10_000 + SLIPPAGE)) / 10_000n;
      const minShares = first ? 0n : withSlippage((ase * state.totalShares) / state.reserveAse, SLIPPAGE);
      await dex.ensureAllowance(maxTokens);
      await dex.send('Add liquidity', POOL, 'addLiquidity', [String(maxTokens), String(minShares), deadline()], ase);
      setAseText('');
      setTokenText('');
    });
  }

  function remove() {
    dex.run('Liquidity removed', async () => {
      const shares = (mine * BigInt(percent)) / 100n;
      const part = (v) => withSlippage((v * BigInt(percent)) / 100n, SLIPPAGE);
      await dex.send('Remove liquidity', POOL, 'removeLiquidity', [String(shares), String(part(mineAse)), String(part(mineToken)), deadline()]);
    });
  }

  return (
    <>
      <div className="field">
        <div className="row muted"><span>ASE</span><span>Balance {formatAmount(state?.ase ?? 0n, 4)}</span></div>
        <input aria-label="ASE to add" inputMode="decimal" placeholder="0.0" value={aseText} onChange={(e) => setAseText(e.target.value.replace(',', '.'))} />
      </div>
      <div className="field">
        <div className="row muted"><span>{TOKEN_SYMBOL}</span><span>Balance {formatAmount(state?.token ?? 0n, 4)}</span></div>
        <input aria-label={`${TOKEN_SYMBOL} to add`} inputMode="decimal" placeholder="0.0" readOnly={!first}
          value={first ? tokenText : token ? formatAmount(token) : ''} onChange={(e) => setTokenText(e.target.value.replace(',', '.'))} />
      </div>
      {first && <p className="muted">You are the first provider, so your two amounts set the starting price.</p>}
      <button className="primary" disabled={status.busy || (connected && (!ase || !token || short))} onClick={add}>
        {!connected ? 'Connect wallet' : short ? 'Not enough balance' : 'Add liquidity'}
      </button>

      {mine > 0n && (
        <div className="position">
          <div className="row"><span className="muted">Your position</span><span>{formatAmount(mineAse, 4)} ASE + {formatAmount(mineToken, 4)} {TOKEN_SYMBOL}</span></div>
          <div className="row">
            <span>{[25, 50, 100].map((p) => <button key={p} className={p === percent ? 'chip on' : 'chip'} onClick={() => setPercent(p)}>{p}%</button>)}</span>
            <button className="chip" disabled={status.busy} onClick={remove}>Remove</button>
          </div>
        </div>
      )}
    </>
  );
}
