import { useState } from 'react';
import { POOL } from './config';
import { ASE } from './tokens';
import TokenSelect from './TokenSelect';
import { parseAmount, formatAmount, amountOut, withSlippage, deadline } from './amounts';

const GAS_RESERVE = 10n ** 16n; // kept back by "Max" so fees can still be paid

export default function Swap({ dex, options, pair, setPair }) {
  const { state, status, connected } = dex;
  const [text, setText] = useState('');
  const [slippage, setSlippage] = useState(50); // basis points
  const [from, to] = pair.map((address) => options.find((t) => t.address === address));
  const amount = parseAmount(text, from.decimals);
  const balance = from === ASE ? state.ase : (state.balances[from.address] ?? 0n);

  // One hop against ASE, or two hops (token -> ASE -> token).
  const hops = [];
  if (from !== ASE) hops.push({ pool: state.pools[from.address], into: 'token' });
  if (to !== ASE) hops.push({ pool: state.pools[to.address], into: 'ase' });
  const loading = hops.some((h) => !h.pool);
  const empty = !loading && hops.some((h) => !h.pool.reserveAse);

  let quote = null;
  let spot = null; // what the current price would give with fees only
  if (amount && !loading && !empty) {
    quote = spot = amount;
    for (const { pool, into } of hops) {
      const [rIn, rOut] = into === 'token' ? [pool.reserveToken, pool.reserveAse] : [pool.reserveAse, pool.reserveToken];
      quote = amountOut(quote, rIn, rOut);
      spot = (((spot * 997n) / 1000n) * rOut) / rIn;
    }
  }
  const impact = quote !== null && spot > 0n ? Number(((spot - quote) * 10_000n) / spot) / 100 : null;
  const minOut = quote === null ? null : withSlippage(quote, slippage);
  const short = connected && amount !== null && amount > balance;
  const label = !connected ? 'Connect wallet' : loading ? 'Loading pool…' : empty ? 'No liquidity yet' : !amount ? 'Enter an amount' : short ? `Not enough ${from.symbol}` : !quote ? 'Amount too small' : 'Swap';
  const disabled = status.busy || (connected && label !== 'Swap');

  // Picking the token that is on the other side swaps the two around.
  const pick = (side) => (address) => {
    const next = [...pair];
    if (address === next[1 - side]) next[1 - side] = next[side];
    next[side] = address;
    setPair(next);
    setText('');
  };

  function swap() {
    dex.run('Swap complete', async () => {
      const args = [String(minOut), deadline()];
      if (from === ASE) {
        await dex.send('Swap', POOL, 'swapAseForToken', [to.address, ...args], amount);
      } else {
        await dex.ensureAllowance(from.address, amount);
        if (to === ASE) await dex.send('Swap', POOL, 'swapTokenForAse', [from.address, String(amount), ...args]);
        else await dex.send('Swap', POOL, 'swapTokenForToken', [from.address, to.address, String(amount), ...args]);
      }
      setText('');
    });
  }

  const max = from === ASE ? (balance > GAS_RESERVE ? balance - GAS_RESERVE : 0n) : balance;

  return (
    <>
      <div className="field">
        <div className="row muted">
          <span>You pay</span>
          <button className="link" onClick={() => setText(formatAmount(max, from.decimals, from.decimals))}>
            Balance {formatAmount(balance, 4, from.decimals)} · Max
          </button>
        </div>
        <div className="row">
          <input aria-label="Amount to pay" inputMode="decimal" placeholder="0.0" value={text} onChange={(e) => setText(e.target.value.replace(',', '.'))} />
          <TokenSelect label="Token to pay" value={from.address} options={options} onChange={pick(0)} />
        </div>
      </div>

      <button className="flip" aria-label="Switch direction" onClick={() => { setPair([pair[1], pair[0]]); setText(''); }}>⇅</button>

      <div className="field">
        <div className="row muted"><span>You receive</span></div>
        <div className="row">
          <output>{quote === null ? '0.0' : formatAmount(quote, 6, to.decimals)}</output>
          <TokenSelect label="Token to receive" value={to.address} options={options} onChange={pick(1)} />
        </div>
      </div>

      <dl>
        <div className="row"><dt>Slippage</dt><dd>
          {[10, 50, 100].map((bps) => (
            <button key={bps} className={bps === slippage ? 'chip on' : 'chip'} onClick={() => setSlippage(bps)}>{bps / 100}%</button>
          ))}
        </dd></div>
        <div className="row"><dt>Minimum received</dt><dd>{minOut === null ? '–' : `${formatAmount(minOut, 6, to.decimals)} ${to.symbol}`}</dd></div>
        <div className="row"><dt>Price impact</dt><dd className={impact > 5 ? 'danger' : ''}>{impact === null ? '–' : `${impact.toFixed(2)}%`}</dd></div>
        <div className="row"><dt>Route</dt><dd>{hops.length === 2 ? `${from.symbol} → ASE → ${to.symbol}` : 'Direct'}</dd></div>
        <div className="row"><dt>Pool fee</dt><dd>{hops.length === 2 ? '0.3% twice' : '0.3%'}</dd></div>
      </dl>

      <button className="primary" disabled={disabled} onClick={connected ? swap : () => dex.run('', async () => {})}>{label}</button>
    </>
  );
}
