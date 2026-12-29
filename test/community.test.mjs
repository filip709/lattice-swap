import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChain } from './chain.mjs';

const E18 = 10n ** 18n;
const id = (n) => '0x' + String(n).padStart(40, '0');
const [alice, TOKEN, OLD, POOL, BADGES] = [id(1), id(100), id(200), id(201), id(300)];
const wallet = (n) => id(1000 + n);
const s = String;
const FAR = '9999999999999';
const file = (path) => new URL(path, import.meta.url);

function setup() {
  const chain = createChain();
  chain.deploy(TOKEN, file('../contracts/token.js'));
  chain.deploy(OLD, file('../contracts/pool.js'), { __TEST__: TOKEN });
  chain.deploy(POOL, file('../contracts/pool.js'), { __TEST__: TOKEN });
  chain.deploy(BADGES, file('../contracts/badges.js'), { __POOL__: POOL, __PREVIOUS__: OLD });
  chain.fund(alice, 1000n * E18);
  chain.send(alice, TOKEN, 'init', ['Token', 'PLAY', s(1_000_000n * E18)]);
  chain.send(alice, TOKEN, 'approve', [POOL, s(100_000n * E18)]);
  chain.send(alice, TOKEN, 'approve', [OLD, s(100_000n * E18)]);
  for (const pool of [OLD, POOL]) chain.send(alice, pool, 'addLiquidity', [TOKEN, s(1000n * E18), '0', FAR], 100n * E18);
  const buy = (who, pool = POOL) => {
    chain.fund(who, E18);
    chain.send(who, pool, 'swapAseForToken', [TOKEN, '0', FAR], E18 / 100n);
  };
  const grid = (who) => chain.view(who, POOL, 'community', [TOKEN, who]);
  const claim = (who, goal) => chain.send(who, BADGES, 'claimCommunity', [TOKEN, s(goal)]);
  return { chain, buy, grid, claim };
}

test('each wallet joins a token grid once, in order', () => {
  const { buy, grid } = setup();
  buy(wallet(1));
  buy(wallet(1));
  buy(wallet(2));
  assert.deepEqual(grid(wallet(1)), { wallets: 2, place: 1 });
  assert.deepEqual(grid(wallet(2)), { wallets: 2, place: 2 });
  assert.deepEqual(grid(wallet(3)), { wallets: 2, place: 0 });
});

test('everyone in a grid can claim once it reaches the goal', () => {
  const { chain, buy, claim } = setup();
  for (let n = 1; n <= 9; n++) buy(wallet(n));
  assert.throws(() => claim(wallet(1), 10), /not there yet/);
  buy(wallet(10));
  claim(wallet(1), 10);
  assert.throws(() => claim(wallet(1), 10), /already claimed/);
  assert.throws(() => claim(wallet(11), 10), /swap this token first/);
  assert.throws(() => claim(wallet(1), 11), /no such badge/);
  claim(wallet(10), 10);
  assert.deepEqual(chain.view(wallet(10), BADGES, 'communityBadgesOf', [wallet(10), TOKEN]), [2, 0, 0, 0]);
  assert.equal(chain.view(wallet(1), BADGES, 'balanceOf', [wallet(1)]), '1');
  assert.match(decodeURIComponent(chain.view(wallet(1), BADGES, 'tokenURI', ['1'])), /"name":"PLAY 10 #1"/);
});

test('earlier pools carry over only the nodes that could not be farmed', () => {
  const { chain } = setup();
  const who = wallet(1);
  const stub = (...lit) => ({ __NODES__: JSON.stringify(Array.from({ length: 16 }, (_, i) => lit.includes(i))) });
  const [older, old, now, badges] = [id(400), id(401), id(402), id(403)];
  chain.deploy(older, file('./stub-pool.js'), stub(0, 1));
  chain.deploy(old, file('./stub-pool.js'), stub(3, 4, 5, 6, 7));
  chain.deploy(now, file('./stub-pool.js'), stub(2));
  chain.deploy(badges, file('../contracts/badges.js'), { __POOL__: now, __PREVIOUS__: old + ',' + older });
  // First steps: two nodes from the oldest pool, one from the next, one from this one.
  chain.send(who, badges, 'claim', ['0']);
  // Explorer was lit in an earlier pool, where any token counted.
  assert.throws(() => chain.send(who, badges, 'claim', ['1']), /not all lit/);
});
