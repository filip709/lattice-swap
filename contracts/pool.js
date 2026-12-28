// Constant-product pools (x * y = k) between native ASE and any ARC-20 token,
// all in one contract. A pool opens with the first deposit for a token.
// Token-to-token swaps go through ASE. Each hop keeps 0.3% for that pool's
// liquidity providers. Amounts are decimal strings in base units; deadlines are
// Unix milliseconds.
const FEE_NUM = 997n;
const FEE_DEN = 1000n;
const MINIMUM_SHARES = 1000n; // locked forever, so a pool can never be fully emptied

function uint(value) {
  assert(typeof value === 'string' && /^[0-9]{1,60}$/.test(value), 'bad amount');
  return BigInt(value);
}
function addr(value) {
  assert(typeof value === 'string' && /^0x[0-9a-fA-F]{40}$/.test(value), 'bad address');
  return value.toLowerCase();
}
function read(key) {
  return BigInt(storage.get(key) || '0');
}
function noValue() {
  assert(msg.value === 0n, 'do not send ASE');
}
function checkDeadline(deadline) {
  assert(chain.blockTimestamp <= uint(deadline), 'deadline passed');
}
function sqrt(n) {
  if (n < 2n) return n;
  let x = n;
  let y = (x + 1n) / 2n;
  while (y < x) {
    x = y;
    y = (x + n / x) / 2n;
  }
  return x;
}
function amountOut(amountIn, reserveIn, reserveOut) {
  assert(amountIn > 0n, 'amount is zero');
  assert(reserveIn > 0n && reserveOut > 0n, 'no liquidity');
  const inWithFee = amountIn * FEE_NUM;
  return (inWithFee * reserveOut) / (reserveIn * FEE_DEN + inWithFee);
}
function reserves(token) {
  return { ase: read('rAse:' + token), tokens: read('rToken:' + token) };
}
function setReserves(token, ase, tokens) {
  storage.set('rAse:' + token, ase);
  storage.set('rToken:' + token, tokens);
}
// Takes tokens from the caller and checks that exactly that many arrived, so a
// token that skims a fee on transfer cannot corrupt the pool's accounting.
function pull(token, amount) {
  const before = BigInt(E(token).balanceOf(msg.contractAddress));
  assert(E(token).transferFrom(msg.sender, msg.contractAddress, String(amount)) !== false, 'token transfer failed');
  assert(BigInt(E(token).balanceOf(msg.contractAddress)) - before === amount, 'fee-on-transfer token');
}
function push(token, amount) {
  assert(E(token).transfer(msg.sender, String(amount)) !== false, 'token transfer failed');
}

({
  // Send ASE as value. The matching token amount is pulled from the caller
  // (approve first) and may not exceed maxTokens. The first deposit for a
  // token sets its price.
  addLiquidity(token, maxTokens, minShares, deadline) {
    checkDeadline(deadline);
    const t = addr(token);
    const aseIn = msg.value;
    const max = uint(maxTokens);
    const pool = reserves(t);
    const total = read('total:' + t);
    assert(aseIn > 0n, 'send ASE');

    let tokenIn;
    let shares;
    if (total === 0n) {
      tokenIn = max;
      const root = sqrt(aseIn * tokenIn);
      assert(root > MINIMUM_SHARES, 'deposit too small');
      shares = root - MINIMUM_SHARES;
      storage.set('total:' + t, root);
    } else {
      tokenIn = (aseIn * pool.tokens + pool.ase - 1n) / pool.ase; // round up, in the pool's favour
      assert(tokenIn <= max, 'price moved');
      const byAse = (aseIn * total) / pool.ase;
      const byToken = (tokenIn * total) / pool.tokens;
      shares = byAse < byToken ? byAse : byToken;
      storage.set('total:' + t, total + shares);
    }
    assert(shares > 0n && shares >= uint(minShares), 'too few shares');
    const key = 'shares:' + t + ':' + msg.sender;
    storage.set(key, read(key) + shares);
    setReserves(t, pool.ase + aseIn, pool.tokens + tokenIn);
    pull(t, tokenIn);
    emit('AddLiquidity', { token: t, provider: msg.sender, ase: String(aseIn), tokens: String(tokenIn), shares: String(shares) });
    return String(shares);
  },

  removeLiquidity(token, shares, minAse, minTokens, deadline) {
    noValue();
    checkDeadline(deadline);
    const t = addr(token);
    const amount = uint(shares);
    const key = 'shares:' + t + ':' + msg.sender;
    const owned = read(key);
    assert(amount > 0n && amount <= owned, 'not enough shares');
    const total = read('total:' + t);
    const pool = reserves(t);
    const aseOut = (amount * pool.ase) / total;
    const tokenOut = (amount * pool.tokens) / total;
    assert(aseOut >= uint(minAse) && tokenOut >= uint(minTokens), 'price moved');
    storage.set(key, owned - amount);
    storage.set('total:' + t, total - amount);
    setReserves(t, pool.ase - aseOut, pool.tokens - tokenOut);
    push(t, tokenOut);
    transfer(msg.sender, aseOut);
    emit('RemoveLiquidity', { token: t, provider: msg.sender, ase: String(aseOut), tokens: String(tokenOut), shares: String(amount) });
  },

  swapAseForToken(token, minOut, deadline) {
    checkDeadline(deadline);
    const t = addr(token);
    const pool = reserves(t);
    const out = amountOut(msg.value, pool.ase, pool.tokens);
    assert(out > 0n && out >= uint(minOut), 'price moved');
    setReserves(t, pool.ase + msg.value, pool.tokens - out);
    push(t, out);
    emit('Swap', { trader: msg.sender, tokenIn: 'ASE', tokenOut: t, amountIn: String(msg.value), amountOut: String(out) });
    return String(out);
  },

  swapTokenForAse(token, amountIn, minOut, deadline) {
    noValue();
    checkDeadline(deadline);
    const t = addr(token);
    const value = uint(amountIn);
    const pool = reserves(t);
    const out = amountOut(value, pool.tokens, pool.ase);
    assert(out > 0n && out >= uint(minOut), 'price moved');
    setReserves(t, pool.ase - out, pool.tokens + value);
    pull(t, value);
    transfer(msg.sender, out);
    emit('Swap', { trader: msg.sender, tokenIn: t, tokenOut: 'ASE', amountIn: String(value), amountOut: String(out) });
    return String(out);
  },

  swapTokenForToken(tokenIn, tokenOut, amountIn, minOut, deadline) {
    noValue();
    checkDeadline(deadline);
    const a = addr(tokenIn);
    const b = addr(tokenOut);
    assert(a !== b, 'same token');
    const value = uint(amountIn);
    const first = reserves(a);
    const second = reserves(b);
    const ase = amountOut(value, first.tokens, first.ase);
    const out = amountOut(ase, second.ase, second.tokens);
    assert(out > 0n && out >= uint(minOut), 'price moved');
    // The ASE only moves from one pool's books to the other's.
    setReserves(a, first.ase - ase, first.tokens + value);
    setReserves(b, second.ase + ase, second.tokens - out);
    pull(a, value);
    push(b, out);
    emit('Swap', { trader: msg.sender, tokenIn: a, tokenOut: b, amountIn: String(value), amountOut: String(out) });
    return String(out);
  },

  getPool(token) {
    const t = addr(token);
    const pool = reserves(t);
    return { reserveAse: String(pool.ase), reserveToken: String(pool.tokens), totalShares: String(read('total:' + t)) };
  },
  sharesOf(token, owner) {
    return String(read('shares:' + addr(token) + ':' + addr(owner)));
  },
})
