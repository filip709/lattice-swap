// Badge NFTs for the personal grid. A badge can be claimed once per wallet,
// only when the pool says the wallet lit the nodes, and can never be moved:
// there is no transfer or approve method.
// The pool address is written into the source when it is deployed.
const POOL = '__POOL__';
const BADGES = [
  { name: 'First steps', nodes: [0, 1, 2, 3] },
  { name: 'Explorer', nodes: [4, 5, 6, 7] },
  { name: 'Provider', nodes: [8, 9, 10, 11] },
  { name: 'Regular', nodes: [12, 13, 14, 15] },
  { name: 'Full lattice', nodes: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] },
];
const ZERO = '0x0000000000000000000000000000000000000000';

function addr(value) {
  assert(typeof value === 'string' && /^0x[0-9a-fA-F]{40}$/.test(value), 'bad address');
  return value.toLowerCase();
}
function kindOf(value) {
  assert(typeof value === 'string' && /^[0-4]$/.test(value), 'no such badge');
  return Number(value);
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
    const owned = 'owned:' + msg.sender + ':' + k;
    assert(!storage.has(owned), 'already claimed');
    const nodes = E(POOL).progress(msg.sender).nodes;
    assert(BADGES[k].nodes.every((i) => nodes[i]), 'nodes are not all lit');
    const id = Number(storage.get('supply') || '0') + 1;
    const number = Number(storage.get('count:' + k) || '0') + 1; // "First steps #14"
    storage.set('supply', id);
    storage.set('count:' + k, number);
    storage.set('token:' + id, JSON.stringify({ owner: msg.sender, kind: k, number }));
    storage.set(owned, id);
    emit('Transfer', { from: ZERO, to: msg.sender, tokenId: String(id) });
    return String(id);
  },
  // Which of the five badges a wallet holds: its number, or 0.
  badgesOf(owner) {
    const who = addr(owner);
    return BADGES.map((_, k) => {
      const id = storage.get('owned:' + who + ':' + k);
      return id ? token(id).number : 0;
    });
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
    const who = addr(owner);
    return String(BADGES.filter((_, k) => storage.has('owned:' + who + ':' + k)).length);
  },
  tokenURI(id) {
    const { kind, number } = token(id);
    const title = BADGES[kind].name + ' #' + number;
    const dots = [30, 50, 70, 90].map((x) => '<circle cx="' + x + '" cy="60" r="7" fill="#7cf2c9"/>').join('');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><path d="M60 6L107 33V87L60 114L13 87V33Z" fill="#171f2e" stroke="#8f9bff" stroke-width="2"/><path d="M30 60H90" stroke="#7cf2c9" stroke-width="4"/>' + dots + '</svg>';
    const json = { name: title, description: 'Earned on Lattice. It cannot be transferred.', image: 'data:image/svg+xml,' + encodeURIComponent(svg) };
    return 'data:application/json,' + encodeURIComponent(JSON.stringify(json));
  },
})
