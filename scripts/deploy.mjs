// Deploys the test token and the pool to the Asentum testnet and writes their
// addresses into web/src/deployment.json. The key stays in .deployer.json.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { AsentumClient, AsentumWallet, formatAse, toHexAddress } from '@asentum/sdk';

const root = new URL('../', import.meta.url);
const file = (path) => new URL(path, root);
const client = new AsentumClient('https://testnet.asentum.com');

let wallet;
if (existsSync(file('.deployer.json'))) {
  const key = JSON.parse(readFileSync(file('.deployer.json')));
  wallet = AsentumWallet.fromSecretKey(client, key.secretKey, key.publicKey);
} else {
  wallet = AsentumWallet.create(client);
  writeFileSync(file('.deployer.json'), JSON.stringify({ secretKey: wallet.secretKeyHex, publicKey: wallet.publicKeyHex }), { mode: 0o600 });
}

const balance = await wallet.getBalance();
console.log(`Deployer ${wallet.address} holds ${formatAse(balance)} ASE`);
if (balance === 0n) {
  console.log('Send it some test ASE, then run this again.');
  process.exit(1);
}

// The testnet can take well over a minute to include a transaction.
const TIMEOUT = 300_000;

async function done(label, tx) {
  const receipt = await tx.wait(TIMEOUT);
  if (!receipt.success) throw new Error(`${label} failed: ${receipt.error}`);
  console.log(`${label}: ok`);
}

const read = (name, replace = {}) =>
  Object.entries(replace).reduce((source, [from, to]) => source.replace(from, to), readFileSync(file(`contracts/${name}.js`), 'utf8'));

async function deploy(name, source) {
  const contract = await wallet.deploy(source);
  await contract.waitForDeploy(TIMEOUT);
  console.log(`${name} deployed at ${contract.address}`);
  return toHexAddress(contract.address);
}

// Anything already deployed from the same source is kept, so this can be re-run.
async function ensure(name, address, source) {
  if (address && (await client.getContractSource(address)) === source) return address;
  return deploy(name, source);
}

const saved = JSON.parse(readFileSync(file('web/src/deployment.json')));
const next = { ...saved };
const save = () => writeFileSync(file('web/src/deployment.json'), JSON.stringify(next, null, 2) + '\n');

for (const [key, name, symbol] of [['token', 'Test Token', 'TEST'], ['demo', 'Demo Token', 'DEMO']]) {
  next[key] = await ensure(symbol, saved[key], read('token'));
  save();
  if (!(await client.view(next[key], 'info')).symbol) {
    await done(`${symbol} init`, await wallet.sendCall({ to: next[key], method: 'init', args: [name, symbol, String(1_000_000n * 10n ** 18n)] }));
  }
}
next.pool = await ensure('pool', saved.pool, read('pool', { __ADMIN__: wallet.addressHex, __TEST__: next.token, __DEMO__: next.demo }));
if (saved.pool && saved.pool !== next.pool) {
  next.previousPools = [saved.pool, ...(saved.previousPools ?? [saved.previousPool].filter(Boolean))];
  delete next.previousPool;
  next.oldPools = [...(saved.oldPools ?? []), saved.pool];
}
save();
next.badges = await ensure('badges', saved.badges, read('badges', { __POOL__: next.pool, __PREVIOUS__: (next.previousPools ?? []).join(',') }));
save();
next.leaderboard = await ensure('leaderboard', saved.leaderboard, read('leaderboard'));
save();
console.log('Saved addresses. Add liquidity from the site.');
