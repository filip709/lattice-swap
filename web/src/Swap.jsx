import { useEffect, useState } from 'react';
import { POOL, TOKEN_SYMBOL } from './config';
import { parseAmount, formatAmount, withSlippage, deadline } from './amounts';

const GAS_RESERVE = 10n ** 16n; // kept back by "Max" so fees can still be paid

export default function Swap({ dex }) {
  const { state, client, status, connected } = dex;
  const [aseIn, setAseIn] = useState(true);
  const [text, setText] = useState('');
  const [slippage, setSlippage] = useState(50); // basis points
  const [quote, setQuote] = useState(null);
  const amount = parseAmount(text);
  const [from, to] = aseIn ? ['ASE', TOKEN_SYMBOL] : [TOKEN_SYMBOL, 'ASE'];
  const balance = state ? (aseIn ? state.ase : state.token) : 0n;

  useEffect(() => {
    let stale = false;
    setQuote(null);
    if (!amount || !state?.reserveAse) return;
    const timer = setTimeout(() => {
      client
        .view(POOL, aseIn ? 'quoteAseForToken' : 'quoteTokenForAse', [String(amount)])
        .then((out) => !stale && setQuote(BigInt(out)))
        .catch(() => !stale && setQuote(null));
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [client, text, aseIn, state?.reserveAse, state?.reserveToken]);

  // How far the quote is below the current price, fee excluded.
  let impact = null;
  if (quote !== null && amount) {
    const [rIn, rOut] = aseIn ? [state.reserveAse, state.reserveToken] : [state.reserveToken, state.reserveAse];
    const spot = (((amount * 997n) / 1000n) * rOut) / rIn;
    if (spot > 0n) impact = Number(((spot - quote) * 10_000n) / spot) / 100;
  }

  const minOut = quote === null ? null : withSlippage(quote, slippage);
  const short = connected && amount !== null && amount > balance;
  const empty = state && !state.reserveAse;
  const label = !connected ? 'Connect wallet' : empty ? 'No liquidity yet' : !amount ? 'Enter an amount' : short ? `Not enough ${from}` : quote === null ? 'Getting price…' : 'Swap';
  const disabled = status.busy || (connected && label !== 'Swap');

  function swap() {
    dex.run('Swap complete', async () => {
      if (aseIn) {
        await dex.send('Swap', POOL, 'swapAseForToken', [String(minOut), deadline()], amount);
      } else {
        await dex.ensureAllowance(amount);
        await dex.send('Swap', POOL, 'swapTokenForAse', [String(amount), String(minOut), deadline()]);
      }
      setText('');
    });
  }

  return (
    <>
      <div className="field">
        <div className="row muted">
          <span>You pay</span>
          <button className="link" onClick={() => setText(formatAmount(aseIn && balance > GAS_RESERVE ? balance - GAS_RESERVE : aseIn ? 0n : balance, 18))}>
            Balance {formatAmount(balance, 4)} · Max
          </button>
        </div>
        <div className="row">
          <input aria-label="Amount to pay" inputMode="decimal" placeholder="0.0" value={text} onChange={(e) => setText(e.target.value.replace(',', '.'))} />
          <b>{from}</b>
        </div>
      </div>

      <button className="flip" aria-label="Switch direction" onClick={() => { setAseIn(!aseIn); setText(''); }}>⇅</button>

      <div className="field">
        <div className="row muted"><span>You receive</span></div>
        <div className="row">
          <output>{quote === null ? '0.0' : formatAmount(quote)}</output>
          <b>{to}</b>
        </div>
      </div>

      <dl>
        <div className="row"><dt>Slippage</dt><dd>
          {[10, 50, 100].map((bps) => (
            <button key={bps} className={bps === slippage ? 'chip on' : 'chip'} onClick={() => setSlippage(bps)}>{bps / 100}%</button>
          ))}
        </dd></div>
        <div className="row"><dt>Minimum received</dt><dd>{minOut === null ? '–' : `${formatAmount(minOut)} ${to}`}</dd></div>
        <div className="row"><dt>Price impact</dt><dd className={impact > 5 ? 'danger' : ''}>{impact === null ? '–' : `${impact.toFixed(2)}%`}</dd></div>
        <div className="row"><dt>Pool fee</dt><dd>0.3%</dd></div>
      </dl>

      <button className="primary" disabled={disabled} onClick={connected ? swap : () => dex.run('', async () => {})}>{label}</button>
    </>
  );
}
