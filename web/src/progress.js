import { PREVIOUS_POOLS } from './config';

// The same nodes the badge contract carries over from earlier pools: the ones
// that do not depend on which token was used.
const CARRIED = [0, 1, 3, 12, 13, 14, 15];

/** A wallet's progress in the current pool, with the carried nodes of earlier ones. */
export async function readProgress(client, pool, user) {
  const [progress, ...before] = await Promise.all([pool, ...PREVIOUS_POOLS].map((p) => client.view(p, 'progress', [user])));
  const nodes = progress.nodes.map((lit, i) => lit || (CARRIED.includes(i) && before.some((b) => b.nodes[i])));
  return { ...progress, nodes };
}
