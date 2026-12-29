import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChain } from './chain.mjs';

const E18 = 10n ** 18n;
const id = (n) => '0x' + String(n).padStart(40, '0');
const [admin, farmer, TOKEN, JUNK, POOL] = [id(1), id(2), id(100), id(101), id(200)];
const s = String;
const FAR = '9999999999999';
const file = (path) => new URL(path, import.meta.url);

function setup() {
  const chain = createChain();
  chain.deploy(TOKEN, file('../contracts/token.js'));
  chain.deploy(JUNK, file('../contracts/token.js'));
  chain.deploy(POOL, file('../contracts/pool.js'), { __ADMIN__: admin, __TEST__: TOKEN });
  for (const who of [admin, farmer]) chain.fund(who, 100n * E18);
  chain.send(admin, TOKEN, 'init', ['Test', 'TEST', s(1000n * E18)]);
  chain.send(farmer, JUNK, 'init', ['Fake', 'PLAY', s(1000n * E18)]);
  return chain;
}
const open = (chain, who, token) => {
  chain.send(who, token, 'approve', [POOL, s(100n * E18)]);
  chain.send(who, POOL, 'addLiquidity', [token, s(100n * E18), '0', FAR], E18);
};

test('a token that is not listed counts for no farmable node', () => {
  const chain = setup();
  open(chain, farmer, JUNK);
  chain.send(farmer, POOL, 'swapAseForToken', [JUNK, '0', FAR], E18 / 100n);
  const { nodes } = chain.view(farmer, POOL, 'progress', [farmer]);
  assert.ok(nodes[0]);
  assert.ok(!nodes[8]);
  assert.equal(chain.view(farmer, POOL, 'community', [JUNK, farmer]).wallets, 0);
  assert.equal(chain.view(farmer, POOL, 'listed', [JUNK]), false);
});

test('only the admin can list a token', () => {
  const chain = setup();
  assert.throws(() => chain.send(farmer, POOL, 'list', [JUNK]), /not the admin/);
  chain.send(admin, POOL, 'list', [JUNK]);
  assert.equal(chain.view(farmer, POOL, 'listed', [JUNK]), true);
});

test('the faucet gives a wallet 10 tokens once a day', () => {
  const chain = setup();
  chain.send(farmer, TOKEN, 'faucet');
  assert.equal(chain.view(farmer, TOKEN, 'balanceOf', [farmer]), s(10n * E18));
  assert.throws(() => chain.send(farmer, TOKEN, 'faucet'), /once a day/);
  chain.advance(86_400_000n);
  chain.send(farmer, TOKEN, 'faucet');
});

test('a first deposit fails if someone opened the pool first at another price', () => {
  const chain = setup();
  open(chain, admin, TOKEN);
  chain.send(farmer, TOKEN, 'faucet');
  chain.send(farmer, TOKEN, 'approve', [POOL, s(10n * E18)]);
  // The site expected an empty pool: 1 ASE and 10 tokens, so sqrt(10) shares.
  assert.throws(() => chain.send(farmer, POOL, 'addLiquidity', [TOKEN, s(10n * E18), s(3162277660168378331n), FAR], E18 / 10n), /too few shares|price moved/);
});
