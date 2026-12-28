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

async function deploy(name) {
  const contract = await wallet.deploy(readFileSync(file(`contracts/${name}.js`), 'utf8'));
  await contract.waitForDeploy(TIMEOUT);
  console.log(`${name} deployed at ${contract.address}`);
  return toHexAddress(contract.address);
}

// Keep the existing test token, if any: only the pool is replaced.
const saved = JSON.parse(readFileSync(file('web/src/deployment.json')));
let token = saved.token && (await client.getContractSource(saved.token)) ? saved.token : null;
if (!token) {
  token = await deploy('token');
  await done('token init', await wallet.sendCall({ to: token, method: 'init', args: ['Test Token', 'TEST', String(1_000_000n * 10n ** 18n)] }));
}
const pool = await deploy('pool');
writeFileSync(file('web/src/deployment.json'), JSON.stringify({ token, pool }, null, 2) + '\n');
console.log('Saved addresses. Add the first liquidity from the site.');
