// Test token for the swap: balances, approve/transferFrom and a public faucet.
// The faucet is small and once a day per wallet, so that emptying a pool with
// it takes hundreds of wallets. That slows the attack; it cannot rule it out.
// All amounts are decimal strings in base units (18 decimals).
const FAUCET_AMOUNT = 10n * 10n ** 18n;
const FAUCET_WAIT_MS = 86400000n;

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
function move(from, to, amount) {
  const balance = read('bal:' + from);
  assert(balance >= amount, 'insufficient balance');
  storage.set('bal:' + from, balance - amount);
  storage.set('bal:' + to, read('bal:' + to) + amount);
  emit('Transfer', { from, to, amount: String(amount) });
}
function mint(to, amount) {
  storage.set('supply', read('supply') + amount);
  storage.set('bal:' + to, read('bal:' + to) + amount);
  emit('Transfer', { from: null, to, amount: String(amount) });
}

({
  init(name, symbol, supply) {
    noValue();
    assert(!storage.has('symbol'), 'already initialized');
    storage.set('name', name);
    storage.set('symbol', symbol);
    mint(msg.sender, uint(supply));
  },
  faucet() {
    noValue();
    assert(storage.has('symbol'), 'not initialized');
    const last = storage.get('faucet:' + msg.sender);
    assert(!last || chain.blockTimestamp - BigInt(last) >= FAUCET_WAIT_MS, 'the faucet gives once a day, try again later');
    storage.set('faucet:' + msg.sender, chain.blockTimestamp);
    mint(msg.sender, FAUCET_AMOUNT);
  },
  transfer(to, amount) {
    noValue();
    move(msg.sender, addr(to), uint(amount));
  },
  approve(spender, amount) {
    noValue();
    storage.set('allow:' + msg.sender + ':' + addr(spender), uint(amount));
  },
  transferFrom(from, to, amount) {
    noValue();
    const owner = addr(from);
    const value = uint(amount);
    const key = 'allow:' + owner + ':' + msg.sender;
    const allowed = read(key);
    assert(allowed >= value, 'insufficient allowance');
    storage.set(key, allowed - value);
    move(owner, addr(to), value);
  },
  balanceOf(owner) {
    return String(read('bal:' + addr(owner)));
  },
  allowance(owner, spender) {
    return String(read('allow:' + addr(owner) + ':' + addr(spender)));
  },
  info() {
    return { name: storage.get('name'), symbol: storage.get('symbol'), supply: String(read('supply')) };
  },
})
