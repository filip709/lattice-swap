import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChain } from './chain.mjs';

const E18 = 10n ** 18n;
const DAY = 86_400_000n;
const id = (n) => '0x' + String(n).padStart(40, '0');
const [alice, bob, POOL, BADGES] = [id(1), id(2), id(200), id(300)];
const TOKENS = [100, 101, 102, 103, 104].map(id);
const s = String;
const FAR = '9999999999999';
const file = (path) => new URL(path, import.meta.url);
const [FIRST, TWO_DAYS, FIVE, ADD, KEEP7, KEEP30, TWO_POOLS, W2, W12] = [0, 3, 7, 8, 9, 10, 11, 12, 15];

function setup() {
  const chain = createChain();
  chain.deploy(POOL, file('../contracts/pool.js'), { __ADMIN__: alice });
  for (const t of TOKENS) chain.send(alice, POOL, 'list', [t]);
  chain.deploy(BADGES, file('../contracts/badges.js'), { __POOL__: POOL });
  for (const who of [alice, bob]) chain.fund(who, 1000n * E18);
  for (const t of TOKENS) {
    chain.deploy(t, file('../contracts/token.js'));
    chain.send(alice, t, 'init', ['Token', 'T', s(1_000_000n * E18)]);
    chain.send(alice, t, 'approve', [POOL, s(100_000n * E18)]);
    chain.send(bob, t, 'faucet');
    chain.send(bob, t, 'approve', [POOL, s(1000n * E18)]);
    chain.send(alice, POOL, 'addLiquidity', [t, s(1000n * E18), '0', FAR], 10n * E18);
  }
  const progress = (who = bob) => chain.view(who, POOL, 'progress', [who]);
  const buy = (t = 0) => chain.send(bob, POOL, 'swapAseForToken', [TOKENS[t], '0', FAR], E18 / 100n);
  const sell = () => chain.send(bob, POOL, 'swapTokenForAse', [TOKENS[0], s(E18), '0', FAR]);
  const route = () => chain.send(bob, POOL, 'swapTokenForToken', [TOKENS[0], TOKENS[1], s(E18), '0', FAR]);
  const deposit = (t = 0) => chain.send(bob, POOL, 'addLiquidity', [TOKENS[t], s(100n * E18), '0', FAR], E18 / 10n);
  const empty = (t = 0) => chain.send(bob, POOL, 'removeLiquidity', [TOKENS[t], chain.view(bob, POOL, 'sharesOf', [TOKENS[t], bob]), '0', '0', FAR]);
  const claim = (kind) => chain.send(bob, BADGES, 'claim', [s(kind)]);
  return { chain, progress, buy, sell, route, deposit, empty, claim };
}

test('a new wallet has nothing lit', () => {
  const { progress } = setup();
  assert.deepEqual(progress().nodes, Array(16).fill(false));
  assert.equal(progress().streak, 0);
});

test('first steps needs a buy, a sale, a routed swap and a second day', () => {
  const { chain, progress, buy, sell, route, claim } = setup();
  buy();
  sell();
  route();
  assert.ok(progress().nodes[FIRST]);
  assert.ok(!progress().nodes[TWO_DAYS]);
  assert.throws(() => claim(0), /not all lit/);
  chain.advance(DAY);
  buy();
  assert.equal(claim(0), '1');
  assert.throws(() => claim(0), /already claimed/);
  assert.deepEqual(chain.view(bob, BADGES, 'badgesOf', [bob]), [1, 0, 0, 0, 0]);
  assert.equal(chain.view(bob, BADGES, 'ownerOf', ['1']), bob);
  assert.match(chain.view(bob, BADGES, 'balanceOf', [bob]), /^1$/);
});

test('badges have no way to move', () => {
  const { chain } = setup();
  for (const method of ['transfer', 'transferFrom', 'approve']) {
    assert.throws(() => chain.send(bob, BADGES, method, [alice, '1']), /no method/);
  }
});

test('five different tokens light the explorer row, repeats do not', () => {
  const { progress, buy, claim } = setup();
  buy(0);
  buy(0);
  assert.ok(!progress().nodes[4]);
  [1, 2, 3].forEach(buy);
  assert.ok(!progress().nodes[FIVE]);
  buy(4);
  assert.ok(progress().nodes[FIVE]);
  claim(1);
});

test('time in a pool counts while open and stays after leaving', () => {
  const { chain, progress, deposit, empty, claim } = setup();
  deposit(0);
  assert.ok(progress().nodes[ADD]);
  chain.advance(6n * DAY);
  assert.ok(!progress().nodes[KEEP7]);
  empty(0);
  deposit(0); // leaving restarts the clock
  chain.advance(2n * DAY);
  assert.ok(!progress().nodes[KEEP7]);
  chain.advance(28n * DAY);
  assert.ok(progress().nodes[KEEP30]);
  empty(0);
  assert.ok(progress().nodes[KEEP30]);
  assert.ok(!progress().nodes[TWO_POOLS]);
  deposit(1);
  claim(2);
});

test('weeks add up and the streak survives one missed week', () => {
  const { chain, progress, buy } = setup();
  const week = (n = 1n) => chain.advance(n * 7n * DAY);
  buy();
  week();
  buy();
  assert.equal(progress().streak, 2);
  assert.ok(progress().nodes[W2]);
  week(2n);
  assert.equal(progress().streak, 2);
  buy();
  assert.deepEqual([progress().streak, progress().skips], [3, 0]);
  week(2n);
  assert.equal(progress().streak, 0);
  buy();
  assert.equal(progress().streak, 1);
  for (let i = 0; i < 8; i++) {
    week();
    buy();
  }
  assert.ok(progress().nodes[W12]);
});

test('quests reset each week', () => {
  const { chain, progress, buy, route } = setup();
  buy(0);
  route();
  assert.deepEqual(progress().quests, [true, true, false]);
  chain.advance(7n * DAY);
  assert.deepEqual(progress().quests, [false, false, false]);
});
