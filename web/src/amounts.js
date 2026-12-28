const UNIT = 10n ** 18n;

/** "1.5" -> 1500000000000000000n, or null when it is not a valid amount. */
export function parseAmount(text) {
  const match = /^(\d*)(?:\.(\d{0,18}))?$/.exec(text.trim());
  if (!match || (!match[1] && !match[2])) return null;
  return BigInt(match[1] || '0') * UNIT + BigInt((match[2] || '').padEnd(18, '0'));
}

export function formatAmount(wei, places = 6) {
  const value = BigInt(wei);
  const fraction = (value % UNIT).toString().padStart(18, '0').slice(0, places).replace(/0+$/, '');
  return `${value / UNIT}${fraction ? '.' + fraction : ''}`;
}

export const withSlippage = (value, bps) => (value * BigInt(10_000 - bps)) / 10_000n;
export const deadline = (minutes = 10) => String(Date.now() + minutes * 60_000);
