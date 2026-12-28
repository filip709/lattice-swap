import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChain } from './chain.mjs';

const E18 = 10n ** 18n;
const id = (n) => '0x' + String(n).padStart(40, '0');
const [alice, bob, TOKEN, POOL] = [id(1), id(2), id(100), id(200)];
const s = String;
const FAR = '9999999999999';
const contract = (f) => new URL('../contracts/' + f, import.meta.url);

function setup({ liquidity = true } = {}) {
  const chain = createChain();
  chain.deploy(TOKEN, contract('token.js'));
  chain.deploy(POOL, contract('pool.js'));
  chain.fund(alice, 1000n * E18);
  chain.fund(bob, 1000n * E18);
  chain.send(alice, TOKEN, 'init', ['Test Token', 'TEST', s(1_000_000n * E18)]);
  chain.send(alice, POOL, 'init', [TOKEN]);
  if (liquidity) {
    chain.send(alice, TOKEN, 'approve', [POOL, s(1000n * E18)]);
    chain.send(alice, POOL, 'addLiquidity', [s(1000n * E18), '0', FAR], 100n * E18);
  }
  const pool = () => chain.send(bob, POOL, 'getPool');
  const tokens = (who) => BigInt(chain.send(bob, TOKEN, 'balanceOf', [who]));
  return { chain, pool, tokens };
}

function invariants({ chain, pool, tokens }) {
  assert.equal(chain.balance(POOL), BigInt(pool().reserveAse));
  assert.equal(tokens(POOL), BigInt(pool().reserveToken));
}

test('init works once', () => {
  const { chain } = setup();
  assert.throws(() => chain.send(bob, POOL, 'init', [TOKEN]), /already/);
  assert.throws(() => chain.send(bob, TOKEN, 'init', ['x', 'x', '1']), /already/);
});

test('ASE for token matches the quote and keeps k from shrinking', () => {
  const env = setup();
  const { chain, pool, tokens } = env;
  const k = () => BigInt(pool().reserveAse) * BigInt(pool().reserveToken);
  const before = k();
  const quote = chain.send(bob, POOL, 'quoteAseForToken', [s(E18)]);
  chain.send(bob, POOL, 'swapAseForToken', [quote, FAR], E18);
  assert.equal(tokens(bob), BigInt(quote));
  assert.ok(k() > before);
  invariants(env);
});

test('token for ASE needs approval and pays out', () => {
  const env = setup();
  const { chain } = env;
  chain.send(bob, TOKEN, 'faucet');
  const amount = s(10n * E18);
  assert.throws(() => chain.send(bob, POOL, 'swapTokenForAse', [amount, '0', FAR]), /allowance/);
  chain.send(bob, TOKEN, 'approve', [POOL, amount]);
  const before = chain.balance(bob);
  const quote = BigInt(chain.send(bob, POOL, 'quoteTokenForAse', [amount]));
  chain.send(bob, POOL, 'swapTokenForAse', [amount, s(quote), FAR]);
  assert.equal(chain.balance(bob) - before, quote);
  invariants(env);
});

test('slippage limit and deadline revert without moving funds', () => {
  const env = setup();
  const { chain } = env;
  const quote = BigInt(chain.send(bob, POOL, 'quoteAseForToken', [s(E18)]));
  const before = chain.balance(bob);
  assert.throws(() => chain.send(bob, POOL, 'swapAseForToken', [s(quote + 1n), FAR], E18), /price moved/);
  assert.throws(() => chain.send(bob, POOL, 'swapAseForToken', ['0', '1'], E18), /deadline/);
  assert.equal(chain.balance(bob), before);
  invariants(env);
});

test('ASE sent to a non-payable method is refused', () => {
  const { chain } = setup();
  assert.throws(() => chain.send(bob, POOL, 'swapTokenForAse', ['1', '0', FAR], 1n), /do not send/);
  assert.throws(() => chain.send(bob, TOKEN, 'faucet', [], 1n), /do not send/);
});

test('liquidity round trip', () => {
  const env = setup();
  const { chain, pool, tokens } = env;
  chain.send(bob, TOKEN, 'faucet');
  chain.send(bob, TOKEN, 'approve', [POOL, s(1000n * E18)]);
  const aseBefore = chain.balance(bob);
  const shares = chain.send(bob, POOL, 'addLiquidity', [s(100n * E18), '0', FAR], 10n * E18);
  assert.equal(tokens(bob), 900n * E18);
  chain.send(bob, POOL, 'removeLiquidity', [shares, '0', '0', FAR]);
  assert.ok(aseBefore - chain.balance(bob) <= 1n);
  assert.ok(1000n * E18 - tokens(bob) <= 10n);
  assert.throws(() => chain.send(bob, POOL, 'removeLiquidity', ['1', '0', '0', FAR]), /not enough/);
  assert.ok(BigInt(pool().totalShares) > 0n);
  invariants(env);
});

test('the first depositor cannot empty the pool', () => {
  const { chain, pool } = setup();
  const mine = chain.send(alice, POOL, 'sharesOf', [alice]);
  chain.send(alice, POOL, 'removeLiquidity', [mine, '0', '0', FAR]);
  assert.equal(pool().totalShares, '1000');
});

test('empty pool has no quote', () => {
  const { chain } = setup({ liquidity: false });
  assert.throws(() => chain.send(bob, POOL, 'quoteAseForToken', ['1']), /no liquidity/);
});
