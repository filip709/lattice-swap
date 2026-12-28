import { useEffect, useState } from 'react';
import { useAsentum } from '@asentum/connect';
import { NATIVE, useMarkets } from './external';
import { POOL } from './config';
import { ASE } from './tokens';
import TokenSelect from './TokenSelect';
import { parseAmount, formatAmount, amountOut, withSlippage, deadline } from './amounts';

const GAS_RESERVE = 10n ** 16n; // kept back by "Max" so fees can still be paid
// A forwarded swap does far more work than a Lattice one (AseDex also fills
// waiting limit orders), so ask the wallet for plenty of gas. It costs 1 wei each.
const FORWARD_GAS = { gasLimit: 2_000_000 };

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

  // With ASE on one side, other exchanges are compared with the Lattice pool.
  const client = useAsentum();
  const token = from === ASE ? to : to === ASE ? from : null;
  const markets = useMarkets(token?.address);
  const [outside, setOutside] = useState({ key: null, quotes: [] });
  const key = `${from.address}>${to.address}>${amount}>${markets.pools.length}`;

  useEffect(() => {
    if (!amount || !markets.pools.length) return;
    let stale = false;
    const tokenIn = from === ASE ? NATIVE : from.address;
    // Price impact: compare with a trade a thousandth of the size.
    const small = amount / 1000n;
    const price = (m, value) => client.view(m.address, 'quote', [m.id, tokenIn, String(value)]).then(BigInt);
    const one = async (m) => {
      const [gross, tiny] = await Promise.all([price(m, amount), small ? price(m, small) : 0n]);
      const spot = tiny * 1000n;
      return { ...m, gross, impact: spot > gross ? Number(((spot - gross) * 10_000n) / spot) / 100 : null };
    };
    const ask = () =>
      Promise.all(markets.pools.map((m) => one(m).catch(() => null))).then((quotes) => !stale && setOutside({ key, quotes: quotes.filter(Boolean) }));
    const first = setTimeout(ask, 300);
    const timer = setInterval(ask, 10_000);
    return () => {
      stale = true;
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [client, key]);

  const waiting = hops.some((h) => !h.pool) || markets.loading || Boolean(amount && markets.pools.length && outside.key !== key);

  // Every way to make this swap, with what actually reaches the wallet.
  const routes = [];
  if (amount && !waiting) {
    if (hops.every((h) => h.pool.reserveAse)) {
      let out = amount;
      let spot = amount; // what the current price would give with fees only
      for (const { pool, into } of hops) {
        const [rIn, rOut] = into === 'token' ? [pool.reserveToken, pool.reserveAse] : [pool.reserveAse, pool.reserveToken];
        out = amountOut(out, rIn, rOut);
        spot = (((spot * 997n) / 1000n) * rOut) / rIn;
      }
      routes.push({ name: 'Lattice', out, gross: out, tax: 0n, value: out, impact: spot > 0n ? Number(((spot - out) * 10_000n) / spot) / 100 : null });
    }
    const fresh = markets.pools.length && outside.key === key ? outside.quotes : [];
    for (const q of fresh) {
      if (from === ASE) {
        const out = (q.gross * (10_000n - markets.buyTax)) / 10_000n;
        routes.push({ ...q, out, tax: 0n, value: out, impact: q.impact });
      } else {
        // A sell tax is charged on top of what is sold, so compare per token spent.
        const tax = markets.sellTax ? (amount * markets.sellTax) / (10_000n - markets.sellTax) : 0n;
        routes.push({ ...q, out: q.gross, tax, value: (q.gross * amount) / (amount + tax), impact: q.impact });
      }
    }
  }
  const best = routes.filter((r) => r.out > 0n).sort((a, b) => (a.value > b.value ? -1 : a.value < b.value ? 1 : 0))[0] ?? null;
  const quote = best?.out ?? null;
  const impact = best?.impact ?? null;
  const external = best && best.name !== 'Lattice';

  const minOut = quote === null ? null : withSlippage(quote, slippage);
  const spend = amount === null ? null : amount + (best?.tax ?? 0n);
  const short = connected && spend !== null && spend > balance;
  const empty = !waiting && amount && !best;
  const label = !connected ? 'Connect wallet' : !amount ? 'Enter an amount' : waiting ? 'Getting price…' : empty ? 'No liquidity for this pair' : short ? `Not enough ${from.symbol}` : 'Swap';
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
      if (external) {
        // Lattice forwards these to the other exchange, so they count on the grid.
        const [exchange, end] = [best.address, args[1]];
        if (from === ASE) {
          await dex.send('Swap', POOL, 'swapOnExchangeAseForToken', [exchange, to.address, args[0], end], amount, FORWARD_GAS);
        } else {
          const pullAmount = amount + best.tax;
          await dex.ensureAllowance(from.address, pullAmount);
          await dex.send('Swap', POOL, 'swapOnExchangeTokenForAse', [exchange, from.address, String(amount), String(pullAmount), args[0], end], 0n, FORWARD_GAS);
        }
      } else if (from === ASE) {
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
        <div className="row"><dt>Exchange</dt><dd>{!best ? '–' : routes.length > 1 ? `${best.name}, best of ${routes.length}` : best.name}</dd></div>
        <div className="row"><dt>Route</dt><dd>{hops.length === 2 ? `${from.symbol} → ASE → ${to.symbol}` : 'Direct'}</dd></div>
        {best?.tax > 0n && <div className="row"><dt>{from.symbol} sell tax, extra</dt><dd>{formatAmount(best.tax, 4, from.decimals)} {from.symbol}</dd></div>}
      </dl>

      <button className="primary" disabled={disabled} onClick={connected ? swap : () => dex.run('', async () => {})}>{label}</button>
    </>
  );
}
