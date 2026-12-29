import { useState } from 'react';
import { POOL } from './config';
import TokenSelect from './TokenSelect';
import { parseAmount, formatAmount, withSlippage, deadline, sqrt } from './amounts';

const SLIPPAGE = 100; // 1%

export default function Liquidity({ dex, tokens, token: selected, setToken }) {
  const { state, status, connected } = dex;
  const info = tokens.find((t) => t.address === selected);
  const pool = state.pools[selected];
  const balance = state.balances[selected] ?? 0n;
  const owned = state.shares[selected] ?? 0n;
  const [aseText, setAseText] = useState('');
  const [tokenText, setTokenText] = useState('');
  const [percent, setPercent] = useState(100);
  const ase = parseAmount(aseText);
  const first = !pool?.totalShares;
  // After the first deposit the pool price fixes the token side.
  const token = first ? parseAmount(tokenText, info.decimals) : ase ? (ase * pool.reserveToken + pool.reserveAse - 1n) / pool.reserveAse : null;
  const short = ase && token && (ase > state.ase || token > balance);

  const mine = pool?.totalShares ? owned : 0n;
  const mineAse = mine ? (mine * pool.reserveAse) / pool.totalShares : 0n;
  const mineToken = mine ? (mine * pool.reserveToken) / pool.totalShares : 0n;

  function add() {
    dex.run('Liquidity added', async () => {
      const maxTokens = first ? token : (token * BigInt(10_000 + SLIPPAGE)) / 10_000n;
      // A first deposit asks for exactly the shares an empty pool would give. If
      // someone else opens the pool first, at another price, it gets fewer and fails.
      const minShares = first ? sqrt(ase * token) - 1000n : withSlippage((ase * pool.totalShares) / pool.reserveAse, SLIPPAGE);
      await dex.ensureAllowance(selected, maxTokens);
      await dex.send('Add liquidity', POOL, 'addLiquidity', [selected, String(maxTokens), String(minShares), deadline()], ase);
      setAseText('');
      setTokenText('');
    });
  }

  function remove() {
    dex.run('Liquidity removed', async () => {
      const shares = (mine * BigInt(percent)) / 100n;
      const part = (v) => withSlippage((v * BigInt(percent)) / 100n, SLIPPAGE);
      await dex.send('Remove liquidity', POOL, 'removeLiquidity', [selected, String(shares), String(part(mineAse)), String(part(mineToken)), deadline()]);
    });
  }

  return (
    <>
      <div className="row pool-pick">
        <span className="muted">Pool</span>
        <span>ASE / <TokenSelect label="Pool token" value={selected} options={tokens} onChange={(a) => { setToken(a); setTokenText(''); setAseText(''); }} /></span>
      </div>
      <div className="field">
        <div className="row muted"><span>ASE</span><span>Balance {formatAmount(state.ase, 4)}</span></div>
        <input aria-label="ASE to add" inputMode="decimal" placeholder="0.0" value={aseText} onChange={(e) => setAseText(e.target.value.replace(',', '.'))} />
      </div>
      <div className="field">
        <div className="row muted"><span>{info.symbol}</span><span>Balance {formatAmount(balance, 4, info.decimals)}</span></div>
        <input aria-label={`${info.symbol} to add`} inputMode="decimal" placeholder="0.0" readOnly={!first}
          value={first ? tokenText : token ? formatAmount(token, 6, info.decimals) : ''} onChange={(e) => setTokenText(e.target.value.replace(',', '.'))} />
      </div>
      {pool && first && <p className="muted">This pool is empty. Your two amounts set the starting price, so match the current market price.</p>}
      <button className="primary" disabled={status.busy || (connected && (!pool || !ase || !token || short))} onClick={add}>
        {!connected ? 'Connect wallet' : !pool ? 'Loading pool…' : short ? 'Not enough balance' : 'Add liquidity'}
      </button>

      {mine > 0n && (
        <div className="position">
          <div className="row"><span className="muted">Your position</span><span>{formatAmount(mineAse, 4)} ASE + {formatAmount(mineToken, 4, info.decimals)} {info.symbol}</span></div>
          <div className="row">
            <span>{[25, 50, 100].map((p) => <button key={p} className={p === percent ? 'chip on' : 'chip'} onClick={() => setPercent(p)}>{p}%</button>)}</span>
            <button className="chip" disabled={status.busy} onClick={remove}>Remove</button>
          </div>
        </div>
      )}
    </>
  );
}
