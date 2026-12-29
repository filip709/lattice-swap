// Constant-product pools (x * y = k) between native ASE and any ARC-20 token,
// all in one contract. A pool opens with the first deposit for a token.
// Token-to-token swaps go through ASE. Each hop keeps 0.3% for that pool's
// liquidity providers. Amounts are decimal strings in base units; deadlines are
// Unix milliseconds.
//
// The pool also records each wallet's progress for the personal grid. It counts
// what a wallet has done (kinds of swap, different tokens, days, weeks, time in
// a pool), never how much.
const FEE_NUM = 997n;
const FEE_DEN = 1000n;
const MINIMUM_SHARES = 1000n; // locked forever, so a pool can never be fully emptied

// Other exchanges this contract may forward a swap to, so that it counts on the
// wallet's grid. Fixed here: nobody can add one.
const NATIVE = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'; // their name for ASE
const EXCHANGES = [
  '0xc3833b73eb30242289e533b3e97c4b72b97e24e9', // AseDex
  '0x63f640a9b98b6f28e06cb5cc0fce5d72b6c0eabd', // AuraSwap
];

// Only listed tokens count towards Explorer, Provider, token-to-token and the
// community grids, so a token made to farm badges counts for nothing. The list
// starts with these and the admin can add to it. The admin can do nothing else:
// no funds, prices or records are within its reach.
const ADMIN = '__ADMIN__';
const LISTED = [
  '__TEST__',
  '__DEMO__',
  '0x2bda01c4e1d6d61652a1646734c9035fdd5d9783', // PLAY
  '0xbea7c12cba13eddd8e8ad77ff8f62fcf27736d20', // NOVA
  '0xb204604f7ce319891edde76feb662f6447135a57', // BET
];
const isListed = (token) => LISTED.includes(token) || storage.has('listed:' + token);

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

// The ASE pool of this token on one of the exchanges. Looked up here, so a
// caller cannot point a swap at some other pair.
function marketFor(exchange, token) {
  const x = addr(exchange);
  assert(EXCHANGES.includes(x), 'unknown exchange');
  assert(token !== NATIVE, 'bad address');
  const id = E(x).poolForPair(NATIVE, token);
  assert(id, 'no such market');
  return { x, id: String(id) };
}
function held(token) {
  return BigInt(E(token).balanceOf(msg.contractAddress));
}

const DAY_MS = 86400000n;
function today() {
  return Number(chain.blockTimestamp / DAY_MS);
}
function weekOf(day) {
  return Math.floor((day + 3) / 7); // weeks start on Monday (UTC)
}
function load(user) {
  const saved = storage.get('stats:' + user);
  if (saved) return JSON.parse(saved);
  return {
    sold: false, routed: false, swapDays: 0, lastSwapDay: -1, tokens: [],
    pools: [], open: {}, bestMs: '0',
    weeks: 0, week: -1, streak: 0, skips: 0, weekTokens: [], weekRouted: false, weekLiquidity: false,
  };
}
function save(user, stats) {
  storage.set('stats:' + user, JSON.stringify(stats));
}
// Lists only need to be as long as the highest goal that counts them.
function remember(list, value, max) {
  if (list.length < max && !list.includes(value)) list.push(value);
}
// Counts the week. A streak survives one missed week by spending a saved skip,
// which is earned back every fourth week of the streak.
function active(stats) {
  const week = weekOf(today());
  if (week === stats.week) return;
  const gap = week - stats.week;
  if (stats.week >= 0 && (gap === 1 || (gap === 2 && stats.skips > 0))) {
    stats.streak += 1;
    if (gap === 2) stats.skips -= 1;
    else if (stats.streak % 4 === 0) stats.skips = 1;
  } else {
    stats.streak = 1;
    stats.skips = 1;
  }
  stats.weeks += 1;
  stats.week = week;
  stats.weekTokens = [];
  stats.weekRouted = false;
  stats.weekLiquidity = false;
}
// A token's community grid: every wallet that has swapped it, in order of joining.
function join(token) {
  const key = 'member:' + token + ':' + msg.sender;
  if (storage.has(key)) return;
  const place = read('members:' + token) + 1n;
  storage.set('members:' + token, place);
  storage.set(key, place);
}
function recordSwap(tokens, sold, routed) {
  const stats = load(msg.sender);
  active(stats);
  const day = today();
  if (day !== stats.lastSwapDay) {
    stats.swapDays += 1;
    stats.lastSwapDay = day;
  }
  if (sold) stats.sold = true;
  const counted = tokens.filter(isListed);
  if (routed && counted.length === tokens.length) {
    stats.routed = true;
    stats.weekRouted = true;
  }
  for (const t of counted) {
    remember(stats.tokens, t, 5);
    remember(stats.weekTokens, t, 2);
    join(t);
  }
  save(msg.sender, stats);
}
// "Held" runs from the deposit that opened a position until it is emptied.
function recordLiquidity(token, sharesLeft) {
  if (!isListed(token)) return;
  const stats = load(msg.sender);
  active(stats);
  stats.weekLiquidity = true;
  remember(stats.pools, token, 2);
  const since = stats.open[token];
  if (sharesLeft > 0n) {
    if (!since) stats.open[token] = String(chain.blockTimestamp);
  } else if (since) {
    const held = chain.blockTimestamp - BigInt(since);
    if (held > BigInt(stats.bestMs)) stats.bestMs = String(held);
    delete stats.open[token];
  }
  save(msg.sender, stats);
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
    recordLiquidity(t, read(key));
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
    recordLiquidity(t, owned - amount);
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
    recordSwap([t], false, false);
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
    recordSwap([t], true, false);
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
    recordSwap([a, b], false, true);
    emit('Swap', { trader: msg.sender, tokenIn: a, tokenOut: b, amountIn: String(value), amountOut: String(out) });
    return String(out);
  },

  // The same two swaps on another exchange. This contract trades for the caller
  // and passes everything on in the same transaction, so the pools here are
  // never touched. minOut is what the caller must end up receiving.
  swapOnExchangeAseForToken(exchange, token, minOut, deadline) {
    checkDeadline(deadline);
    const t = addr(token);
    assert(msg.value > 0n, 'send ASE');
    const market = marketFor(exchange, t);
    const before = held(t);
    E(market.x, { value: msg.value }).swapExactIn(market.id, NATIVE, String(msg.value), '0');
    const out = held(t) - before; // what arrived, after any tax the token takes
    assert(out > 0n && out >= uint(minOut), 'price moved');
    push(t, out);
    recordSwap([t], false, false);
    emit('Swap', { trader: msg.sender, exchange: market.x, tokenIn: 'ASE', tokenOut: t, amountIn: String(msg.value), amountOut: String(out) });
    return String(out);
  },

  // amountIn is sold. A token that taxes sales takes extra on top, so the caller
  // approves and names pullAmount; whatever is not used goes straight back.
  swapOnExchangeTokenForAse(exchange, token, amountIn, pullAmount, minOut, deadline) {
    noValue();
    checkDeadline(deadline);
    const t = addr(token);
    const value = uint(amountIn);
    const most = uint(pullAmount);
    assert(value > 0n && most >= value, 'bad amount');
    const market = marketFor(exchange, t);
    const before = held(t);
    pull(t, most);
    E(t).approve(market.x, String(value));
    const out = BigInt(E(market.x).swapExactIn(market.id, t, String(value), '0'));
    E(t).approve(market.x, '0');
    const left = held(t) - before;
    assert(left >= 0n, 'pull amount too small');
    if (left > 0n) push(t, left);
    assert(out > 0n && out >= uint(minOut), 'price moved');
    transfer(msg.sender, out);
    recordSwap([t], true, false);
    emit('Swap', { trader: msg.sender, exchange: market.x, tokenIn: t, tokenOut: 'ASE', amountIn: String(value), amountOut: String(out) });
    return String(out);
  },

  // Adds a token to those that count. There is no way to take one off.
  list(token) {
    noValue();
    assert(msg.sender === ADMIN.toLowerCase(), 'not the admin');
    storage.set('listed:' + addr(token), '1');
  },
  listed(token) {
    return isListed(addr(token));
  },

  // The 16 nodes of a wallet's grid, row by row, plus this week's quests.
  progress(owner) {
    const user = addr(owner);
    const stats = load(user);
    let held = BigInt(stats.bestMs);
    for (const since of Object.values(stats.open)) {
      const open = chain.blockTimestamp - BigInt(since);
      if (open > held) held = open;
    }
    const heldDays = Number(held / DAY_MS);
    const n = stats.tokens.length;
    const gap = weekOf(today()) - stats.week;
    const current = gap === 0;
    const alive = stats.week >= 0 && (gap <= 1 || (gap === 2 && stats.skips > 0));
    return {
      nodes: [
        stats.swapDays >= 1, stats.sold, stats.routed, stats.swapDays >= 2,
        n >= 2, n >= 3, n >= 4, n >= 5,
        stats.pools.length >= 1, heldDays >= 7, heldDays >= 30, stats.pools.length >= 2,
        stats.weeks >= 2, stats.weeks >= 4, stats.weeks >= 8, stats.weeks >= 12,
      ],
      streak: alive ? stats.streak : 0,
      skips: alive ? stats.skips : 0,
      quests: [
        current && stats.weekTokens.length >= 2,
        current && stats.weekRouted,
        (current && stats.weekLiquidity) || Object.keys(stats.open).length > 0,
      ],
    };
  },

  // How many wallets are in a token's grid, and this wallet's place in it (0 if
  // it has not swapped the token).
  community(token, owner) {
    const t = addr(token);
    return { wallets: Number(read('members:' + t)), place: Number(read('member:' + t + ':' + addr(owner))) };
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
