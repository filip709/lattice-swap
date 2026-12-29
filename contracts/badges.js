// Badge NFTs for the personal grid. A badge can be claimed once per wallet,
// only when the pool says the wallet lit the nodes, and can never be moved:
// there is no transfer or approve method.
// The pool address is written into the source when it is deployed.
const POOL = '__POOL__';
// Earlier pools, separated by commas, or nothing. Some nodes lit there still
// count. This contract puts them together because a read-only call cannot reach
// another contract.
const PREVIOUS = '__PREVIOUS__';
// The nodes that are carried over: the ones that do not depend on which token
// was used. Earlier pools counted any token, so the rest could be farmed there.
const CARRIED = [0, 1, 3, 12, 13, 14, 15];
const BADGES = [
  { name: 'First steps', nodes: [0, 1, 2, 3] },
  { name: 'Explorer', nodes: [4, 5, 6, 7] },
  { name: 'Provider', nodes: [8, 9, 10, 11] },
  { name: 'Regular', nodes: [12, 13, 14, 15] },
  { name: 'Full lattice', nodes: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] },
];
// Wallets in a token's grid at which everyone in it can claim a badge.
const GOALS = [10, 25, 50, 100];
const ZERO = '0x0000000000000000000000000000000000000000';

function addr(value) {
  assert(typeof value === 'string' && /^0x[0-9a-fA-F]{40}$/.test(value), 'bad address');
  return value.toLowerCase();
}
function kindOf(value) {
  assert(typeof value === 'string' && /^[0-4]$/.test(value), 'no such badge');
  return Number(value);
}
function goalOf(value) {
  assert(typeof value === 'string' && GOALS.includes(Number(value)), 'no such badge');
  return Number(value);
}
// Tokens name themselves, so the symbol is cut short and only ever used as text.
function symbolOf(address) {
  try {
    return String(E(address).symbol()).slice(0, 12);
  } catch {
    return String(E(address).info().symbol).slice(0, 12);
  }
}
// Records one badge of one series for the caller and returns its id.
function mintBadge(series, badge) {
  const owned = 'owned:' + msg.sender + ':' + series;
  assert(!storage.has(owned), 'already claimed');
  const id = Number(storage.get('supply') || '0') + 1;
  const number = Number(storage.get('count:' + series) || '0') + 1; // "First steps #14"
  storage.set('supply', id);
  storage.set('count:' + series, number);
  storage.set('token:' + id, JSON.stringify({ owner: msg.sender, number, ...badge }));
  storage.set(owned, id);
  storage.set('held:' + msg.sender, Number(storage.get('held:' + msg.sender) || '0') + 1);
  emit('Transfer', { from: ZERO, to: msg.sender, tokenId: String(id) });
  return String(id);
}
function numberOf(owner, series) {
  const id = storage.get('owned:' + owner + ':' + series);
  return id ? token(id).number : 0;
}
function token(id) {
  const saved = storage.get('token:' + String(id));
  assert(saved, 'no such badge');
  return JSON.parse(saved);
}

({
  claim(kind) {
    assert(msg.value === 0n, 'do not send ASE');
    const k = kindOf(kind);
    let nodes = E(POOL).progress(msg.sender).nodes;
    for (const pool of PREVIOUS.split(',').filter((p) => p.startsWith('0x'))) {
      const before = E(pool).progress(msg.sender).nodes;
      nodes = nodes.map((lit, i) => lit || (CARRIED.includes(i) && before[i]));
    }
    assert(BADGES[k].nodes.every((i) => nodes[i]), 'nodes are not all lit');
    return mintBadge(String(k), { kind: k, name: BADGES[k].name });
  },
  // For a wallet in a token's grid, once the grid has reached the goal.
  claimCommunity(tokenAddress, goal) {
    assert(msg.value === 0n, 'do not send ASE');
    const t = addr(tokenAddress);
    const g = goalOf(goal);
    const grid = E(POOL).community(t, msg.sender);
    assert(grid.place > 0, 'swap this token first');
    assert(grid.wallets >= g, 'the grid is not there yet');
    return mintBadge(t + ':' + g, { token: t, goal: g, name: symbolOf(t) + ' ' + g });
  },
  // Which of the five badges a wallet holds: its number, or 0.
  badgesOf(owner) {
    const who = addr(owner);
    return BADGES.map((_, k) => numberOf(who, String(k)));
  },
  // The same for one token's four community badges.
  communityBadgesOf(owner, tokenAddress) {
    const who = addr(owner);
    const t = addr(tokenAddress);
    return GOALS.map((g) => numberOf(who, t + ':' + g));
  },
  name() {
    return 'Lattice Badges';
  },
  symbol() {
    return 'LATTICE';
  },
  totalSupply() {
    return storage.get('supply') || '0';
  },
  ownerOf(id) {
    return token(id).owner;
  },
  balanceOf(owner) {
    return storage.get('held:' + addr(owner)) || '0';
  },
  tokenURI(id) {
    const { name, number } = token(id);
    const title = name + ' #' + number;
    const dots = [30, 50, 70, 90].map((x) => '<circle cx="' + x + '" cy="60" r="7" fill="#7cf2c9"/>').join('');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><path d="M60 6L107 33V87L60 114L13 87V33Z" fill="#171f2e" stroke="#8f9bff" stroke-width="2"/><path d="M30 60H90" stroke="#7cf2c9" stroke-width="4"/>' + dots + '</svg>';
    const json = { name: title, description: 'Earned on Lattice. It cannot be transferred.', image: 'data:image/svg+xml,' + encodeURIComponent(svg) };
    return 'data:application/json,' + encodeURIComponent(JSON.stringify(json));
  },
})
