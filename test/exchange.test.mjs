import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChain } from './chain.mjs';

const E18 = 10n ** 18n;
const id = (n) => '0x' + String(n).padStart(40, '0');
const [alice, bob, TOKEN, POOL] = [id(1), id(2), id(100), id(200)];
const DEX = '0xc3833b73eb30242289e533b3e97c4b72b97e24e9';
const s = String;
const FAR = '9999999999999';
const file = (path) => new URL(path, import.meta.url);

function setup() {
  const chain = createChain();
  chain.deploy(TOKEN, file('./taxed-token.js'));
  chain.deploy(DEX, file('./fake-exchange.js'));
  chain.deploy(POOL, file('../contracts/pool.js'), { __TEST__: TOKEN });
  chain.fund(alice, 100n * E18);
  chain.fund(bob, 100n * E18);
  chain.fund(DEX, 100n * E18);
  chain.send(alice, TOKEN, 'init', [DEX, s(10_000n * E18)]);
  chain.send(alice, TOKEN, 'transfer', [DEX, s(1000n * E18)]);
  chain.send(alice, DEX, 'init', [TOKEN]);
  // The Lattice pool for the same token holds funds that must not move.
  chain.send(alice, TOKEN, 'approve', [POOL, s(100n * E18)]);
  chain.send(alice, POOL, 'addLiquidity', [TOKEN, s(100n * E18), '0', FAR], 10n * E18);
  const tokens = (who) => BigInt(chain.view(bob, TOKEN, 'balanceOf', [who]));
  const untouched = () => {
    assert.equal(chain.balance(POOL), 10n * E18);
    assert.equal(tokens(POOL), 100n * E18);
  };
  const buy = (minOut = '0') => chain.send(bob, POOL, 'swapOnExchangeAseForToken', [DEX, TOKEN, minOut, FAR], E18);
  const lit = () => chain.view(bob, POOL, 'progress', [bob]).nodes;
  return { chain, tokens, untouched, buy, lit };
}

test('buying passes on what arrived after tax, and counts', () => {
  const { tokens, untouched, buy, lit } = setup();
  const out = BigInt(buy());
  assert.equal(out, (2n * E18 * 96n) / 100n);
  assert.equal(tokens(bob), out);
  assert.ok(lit()[0] && !lit()[1]);
  untouched();
});

test('selling pulls the tax on top, returns what is unused, and counts', () => {
  const { chain, tokens, untouched, buy, lit } = setup();
  buy();
  const amount = E18;
  const tax = (amount * 400n) / 9600n;
  const pullAmount = amount + tax + 1000n;
  chain.send(bob, TOKEN, 'approve', [POOL, s(pullAmount)]);
  const [ase, held] = [chain.balance(bob), tokens(bob)];
  chain.send(bob, POOL, 'swapOnExchangeTokenForAse', [DEX, TOKEN, s(amount), s(pullAmount), '0', FAR]);
  assert.equal(chain.balance(bob) - ase, amount / 2n);
  assert.equal(held - tokens(bob), amount + tax);
  assert.ok(lit()[1]);
  untouched();
});

test('a sale cannot dip into the pool to pay the tax', () => {
  const { chain, buy, untouched } = setup();
  buy();
  chain.send(bob, TOKEN, 'approve', [POOL, s(E18)]);
  assert.throws(() => chain.send(bob, POOL, 'swapOnExchangeTokenForAse', [DEX, TOKEN, s(E18), s(E18), '0', FAR]), /pull amount too small/);
  untouched();
});

test('only the listed exchanges, only their ASE market, and the limit holds', () => {
  const { chain, buy, untouched } = setup();
  assert.throws(() => chain.send(bob, POOL, 'swapOnExchangeAseForToken', [id(999), TOKEN, '0', FAR], E18), /unknown exchange/);
  assert.throws(() => chain.send(bob, POOL, 'swapOnExchangeAseForToken', [DEX, id(101), '0', FAR], E18), /no such market/);
  assert.throws(() => buy(s(2n * E18)), /price moved/);
  assert.equal(chain.balance(bob), 100n * E18);
  untouched();
});
