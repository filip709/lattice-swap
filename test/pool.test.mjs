import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChain } from './chain.mjs';

const E18 = 10n ** 18n;
const id = (n) => '0x' + String(n).padStart(40, '0');
const [alice, bob, A, B, SKIM, POOL] = [id(1), id(2), id(100), id(101), id(102), id(200)];
const s = String;
const FAR = '9999999999999';
const file = (path) => new URL(path, import.meta.url);

function setup() {
  const chain = createChain();
  chain.deploy(A, file('../contracts/token.js'));
  chain.deploy(B, file('../contracts/token.js'));
  chain.deploy(SKIM, file('./skim-token.js'));
  chain.deploy(POOL, file('../contracts/pool.js'), { __ADMIN__: alice, __TEST__: A, __DEMO__: B });
  for (const who of [alice, bob]) chain.fund(who, 1000n * E18);
  for (const t of [A, B]) {
    chain.send(alice, t, 'init', ['Token', 'T', s(1_000_000n * E18)]);
    chain.send(alice, t, 'approve', [POOL, s(100_000n * E18)]);
  }
  chain.send(alice, POOL, 'addLiquidity', [A, s(1000n * E18), '0', FAR], 100n * E18);
  chain.send(alice, POOL, 'addLiquidity', [B, s(500n * E18), '0', FAR], 100n * E18);
  const pool = (t) => chain.view(bob, POOL, 'getPool', [t]);
  const tokens = (t, who) => BigInt(chain.view(bob, t, 'balanceOf', [who]));
  return { chain, pool, tokens };
}

// The contract's ASE and token balances always equal what the pools record.
function invariants({ chain, pool, tokens }) {
  assert.equal(chain.balance(POOL), BigInt(pool(A).reserveAse) + BigInt(pool(B).reserveAse));
  for (const t of [A, B]) assert.equal(tokens(t, POOL), BigInt(pool(t).reserveToken));
}

const buy = (chain, t, value, minOut = '0') => chain.send(bob, POOL, 'swapAseForToken', [t, minOut, FAR], value);

test('buying only moves that pool and never lowers k', () => {
  const env = setup();
  const { chain, pool, tokens } = env;
  const k = () => BigInt(pool(A).reserveAse) * BigInt(pool(A).reserveToken);
  const [before, other] = [k(), pool(B)];
  const out = buy(chain, A, E18);
  assert.equal(tokens(A, bob), BigInt(out));
  assert.ok(k() > before);
  assert.deepEqual(pool(B), other);
  invariants(env);
});

test('selling needs approval and pays ASE', () => {
  const env = setup();
  const { chain } = env;
  chain.send(bob, A, 'faucet');
  const amount = s(10n * E18);
  assert.throws(() => chain.send(bob, POOL, 'swapTokenForAse', [A, amount, '0', FAR]), /allowance/);
  chain.send(bob, A, 'approve', [POOL, amount]);
  const before = chain.balance(bob);
  const out = chain.send(bob, POOL, 'swapTokenForAse', [A, amount, '0', FAR]);
  assert.equal(chain.balance(bob) - before, BigInt(out));
  invariants(env);
});

test('token to token goes through ASE in one transaction', () => {
  const env = setup();
  const { chain, pool, tokens } = env;
  chain.send(bob, A, 'faucet');
  chain.send(bob, A, 'approve', [POOL, s(10n * E18)]);
  const before = chain.balance(POOL);
  const out = BigInt(chain.send(bob, POOL, 'swapTokenForToken', [A, B, s(10n * E18), '0', FAR]));
  assert.equal(tokens(B, bob), out);
  assert.equal(chain.balance(POOL), before);
  assert.ok(BigInt(pool(B).reserveAse) > 100n * E18);
  invariants(env);
  assert.throws(() => chain.send(bob, POOL, 'swapTokenForToken', [A, A, '1', '0', FAR]), /same token/);
});

test('limits, deadlines and stray ASE revert without moving funds', () => {
  const env = setup();
  const { chain } = env;
  const before = chain.balance(bob);
  assert.throws(() => buy(chain, A, E18, s(1000n * E18)), /price moved/);
  assert.throws(() => chain.send(bob, POOL, 'swapAseForToken', [A, '0', '1'], E18), /deadline/);
  assert.throws(() => chain.send(bob, POOL, 'swapTokenForAse', [A, '1', '0', FAR], 1n), /do not send/);
  assert.throws(() => buy(chain, id(999), E18), /no liquidity/);
  assert.equal(chain.balance(bob), before);
  invariants(env);
});

test('liquidity round trip', () => {
  const env = setup();
  const { chain, tokens } = env;
  chain.send(alice, A, 'transfer', [bob, s(1000n * E18)]);
  chain.send(bob, A, 'approve', [POOL, s(1000n * E18)]);
  const ase = chain.balance(bob);
  const shares = chain.send(bob, POOL, 'addLiquidity', [A, s(100n * E18), '0', FAR], 10n * E18);
  assert.equal(tokens(A, bob), 900n * E18);
  assert.throws(() => chain.send(bob, POOL, 'removeLiquidity', [B, shares, '0', '0', FAR]), /not enough/);
  chain.send(bob, POOL, 'removeLiquidity', [A, shares, '0', '0', FAR]);
  assert.ok(ase - chain.balance(bob) <= 1n);
  assert.ok(1000n * E18 - tokens(A, bob) <= 10n);
  invariants(env);
});

test('a fee-on-transfer token is refused', () => {
  const { chain } = setup();
  assert.throws(() => chain.send(alice, POOL, 'addLiquidity', [SKIM, '1000000', '0', FAR], E18), /fee-on-transfer/);
});
