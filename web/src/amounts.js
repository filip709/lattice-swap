/** "1.5" -> 1500000000000000000n (18 decimals), or null when it is not a valid amount. */
export function parseAmount(text, decimals = 18) {
  const match = /^(\d*)(?:\.(\d*))?$/.exec(text.trim());
  if (!match || (!match[1] && !match[2]) || (match[2] || '').length > decimals) return null;
  return BigInt(match[1] || '0') * 10n ** BigInt(decimals) + BigInt((match[2] || '').padEnd(decimals, '0') || '0');
}

export function formatAmount(units, places = 6, decimals = 18) {
  const value = BigInt(units);
  const unit = 10n ** BigInt(decimals);
  const fraction = decimals ? (value % unit).toString().padStart(decimals, '0').slice(0, places).replace(/0+$/, '') : '';
  return `${value / unit}${fraction ? '.' + fraction : ''}`;
}

/** The same formula as the pool contract: constant product with a 0.3% fee. */
export function amountOut(amountIn, reserveIn, reserveOut) {
  const inWithFee = amountIn * 997n;
  return (inWithFee * reserveOut) / (reserveIn * 1000n + inWithFee);
}

/** Integer square root, the same as the pool contract uses for a first deposit. */
export function sqrt(n) {
  if (n < 2n) return n;
  let x = n;
  let y = (x + 1n) / 2n;
  while (y < x) {
    x = y;
    y = (x + n / x) / 2n;
  }
  return x;
}

export const withSlippage = (value, bps) => (value * BigInt(10_000 - bps)) / 10_000n;
export const deadline = (minutes = 10) => String(Date.now() + minutes * 60_000);
