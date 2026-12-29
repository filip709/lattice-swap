import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChain } from './chain.mjs';

const id = (n) => '0x' + String(n).padStart(40, '0');
const [BOARD, PLAY, NOVA] = [id(500), id(600), id(601)];
const DEPOSIT = 10n ** 16n;

function setup() {
  const chain = createChain();
  chain.deploy(BOARD, new URL('../contracts/leaderboard.js', import.meta.url));
  for (let n = 1; n <= 101; n++) chain.fund(id(n), DEPOSIT);
  const join = (n, team) => chain.send(id(n), BOARD, 'join', [team], chain.view(id(n), BOARD, 'members', ['0']).list.some((m) => m.wallet === id(n)) ? 0n : DEPOSIT);
  const list = (start = '0') => chain.view(id(1), BOARD, 'members', [start]);
  return { chain, list, join };
}

test('a wallet is listed once and can change its team', () => {
  const { chain, list, join } = setup();
  join(1, PLAY);
  join(2, PLAY);
  join(1, NOVA);
  assert.deepEqual(list(), { total: 2, list: [{ wallet: id(1), team: NOVA }, { wallet: id(2), team: PLAY }] });
});

test('leaving removes only the caller and keeps the list whole', () => {
  const { chain, list, join } = setup();
  for (const n of [1, 2, 3]) join(n, PLAY);
  assert.throws(() => chain.send(id(4), BOARD, 'leave'), /not on the leaderboard/);
  chain.send(id(1), BOARD, 'leave');
  assert.deepEqual(list().list.map((m) => m.wallet), [id(3), id(2)]);
  chain.send(id(3), BOARD, 'leave');
  chain.send(id(2), BOARD, 'leave');
  assert.deepEqual(list(), { total: 0, list: [] });
  join(1, PLAY);
  assert.equal(list().total, 1);
});

test('the list is read a hundred at a time', () => {
  const { chain, list, join } = setup();
  for (let n = 1; n <= 101; n++) join(n, PLAY);
  assert.equal(list().list.length, 100);
  assert.deepEqual(list('100').list, [{ wallet: id(101), team: PLAY }]);
});

test('joining takes a deposit that comes back on leaving', () => {
  const { chain, list } = setup();
  assert.throws(() => chain.send(id(1), BOARD, 'join', [PLAY]), /deposit/);
  chain.send(id(1), BOARD, 'join', [PLAY], DEPOSIT);
  assert.equal(chain.balance(id(1)), 0n);
  assert.throws(() => chain.send(id(1), BOARD, 'join', [NOVA], 1n), /insufficient|do not send/);
  chain.send(id(1), BOARD, 'leave');
  assert.equal(chain.balance(id(1)), DEPOSIT);
  assert.equal(chain.balance(BOARD), 0n);
  assert.equal(list().total, 0);
});
