// Constant-product pool (x * y = k) between native ASE and one token.
// 0.3% of every swap stays in the pool for liquidity providers.
// Amounts are decimal strings in base units; deadlines are Unix milliseconds.
const FEE_NUM = 997n;
const FEE_DEN = 1000n;
const MINIMUM_SHARES = 1000n; // locked forever, so the pool can never be fully emptied

function uint(value) {
  assert(typeof value === 'string' && /^[0-9]{1,60}$/.test(value), 'bad amount');
  return BigInt(value);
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
function token() {
  const address = storage.get('token');
  assert(address, 'not initialized');
  return address;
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
function setReserves(ase, tokens) {
  storage.set('rAse', ase);
  storage.set('rToken', tokens);
}

({
  init(tokenAddress) {
    noValue();
    assert(!storage.has('token'), 'already initialized');
    assert(typeof tokenAddress === 'string' && /^0x[0-9a-fA-F]{40}$/.test(tokenAddress), 'bad address');
    storage.set('token', tokenAddress.toLowerCase());
  },

  // Send ASE as value. The matching token amount is pulled from the caller
  // (approve first) and may not exceed maxTokens.
  addLiquidity(maxTokens, minShares, deadline) {
    checkDeadline(deadline);
    const tokenAddress = token();
    const aseIn = msg.value;
    const max = uint(maxTokens);
    const rAse = read('rAse');
    const rToken = read('rToken');
    const total = read('total');
    assert(aseIn > 0n, 'send ASE');

    let tokenIn;
    let shares;
    if (total === 0n) {
      tokenIn = max;
      const root = sqrt(aseIn * tokenIn);
      assert(root > MINIMUM_SHARES, 'deposit too small');
      shares = root - MINIMUM_SHARES;
      storage.set('total', root);
    } else {
      tokenIn = (aseIn * rToken + rAse - 1n) / rAse; // round up, in the pool's favour
      assert(tokenIn <= max, 'price moved');
      const byAse = (aseIn * total) / rAse;
      const byToken = (tokenIn * total) / rToken;
      shares = byAse < byToken ? byAse : byToken;
      storage.set('total', total + shares);
    }
    assert(shares > 0n && shares >= uint(minShares), 'too few shares');
    storage.set('shares:' + msg.sender, read('shares:' + msg.sender) + shares);
    setReserves(rAse + aseIn, rToken + tokenIn);
    E(tokenAddress).transferFrom(msg.sender, msg.contractAddress, String(tokenIn));
    emit('AddLiquidity', { provider: msg.sender, ase: String(aseIn), tokens: String(tokenIn), shares: String(shares) });
    return String(shares);
  },

  removeLiquidity(shares, minAse, minTokens, deadline) {
    noValue();
    checkDeadline(deadline);
    const amount = uint(shares);
    const owned = read('shares:' + msg.sender);
    assert(amount > 0n && amount <= owned, 'not enough shares');
    const total = read('total');
    const rAse = read('rAse');
    const rToken = read('rToken');
    const aseOut = (amount * rAse) / total;
    const tokenOut = (amount * rToken) / total;
    assert(aseOut >= uint(minAse) && tokenOut >= uint(minTokens), 'price moved');
    storage.set('shares:' + msg.sender, owned - amount);
    storage.set('total', total - amount);
    setReserves(rAse - aseOut, rToken - tokenOut);
    E(token()).transfer(msg.sender, String(tokenOut));
    transfer(msg.sender, aseOut);
    emit('RemoveLiquidity', { provider: msg.sender, ase: String(aseOut), tokens: String(tokenOut), shares: String(amount) });
  },

  swapAseForToken(minOut, deadline) {
    checkDeadline(deadline);
    const tokenAddress = token();
    const rAse = read('rAse');
    const rToken = read('rToken');
    const out = amountOut(msg.value, rAse, rToken);
    assert(out > 0n && out >= uint(minOut), 'price moved');
    setReserves(rAse + msg.value, rToken - out);
    E(tokenAddress).transfer(msg.sender, String(out));
    emit('Swap', { trader: msg.sender, aseIn: String(msg.value), tokensOut: String(out) });
    return String(out);
  },

  swapTokenForAse(amountIn, minOut, deadline) {
    noValue();
    checkDeadline(deadline);
    const tokenAddress = token();
    const value = uint(amountIn);
    const rAse = read('rAse');
    const rToken = read('rToken');
    const out = amountOut(value, rToken, rAse);
    assert(out > 0n && out >= uint(minOut), 'price moved');
    setReserves(rAse - out, rToken + value);
    E(tokenAddress).transferFrom(msg.sender, msg.contractAddress, String(value));
    transfer(msg.sender, out);
    emit('Swap', { trader: msg.sender, tokensIn: String(value), aseOut: String(out) });
    return String(out);
  },

  quoteAseForToken(amountIn) {
    return String(amountOut(uint(amountIn), read('rAse'), read('rToken')));
  },
  quoteTokenForAse(amountIn) {
    return String(amountOut(uint(amountIn), read('rToken'), read('rAse')));
  },
  getPool() {
    return { token: storage.get('token') || null, reserveAse: String(read('rAse')), reserveToken: String(read('rToken')), totalShares: String(read('total')) };
  },
  sharesOf(owner) {
    return String(read('shares:' + String(owner).toLowerCase()));
  },
})
