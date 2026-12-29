// The opt-in list behind the leaderboard. It holds no score: the site reads each
// listed wallet's grid and badges from the pool and badge contracts and ranks
// them. Being on the list is separate from the pool, so a new pool keeps it.
const PAGE = 100;

function addr(value) {
  assert(typeof value === 'string' && /^0x[0-9a-fA-F]{40}$/.test(value), 'bad address');
  return value.toLowerCase();
}
const size = () => Number(storage.get('count') || '0');

({
  // Lists the caller under a team token, or changes the team of a listed caller.
  join(team) {
    assert(msg.value === 0n, 'do not send ASE');
    storage.set('team:' + msg.sender, addr(team));
    if (storage.has('index:' + msg.sender)) return;
    const next = size();
    storage.set('at:' + next, msg.sender);
    storage.set('index:' + msg.sender, next);
    storage.set('count', next + 1);
  },
  // The last wallet takes the leaver's place, so the list has no holes.
  leave() {
    assert(msg.value === 0n, 'do not send ASE');
    assert(storage.has('index:' + msg.sender), 'not on the leaderboard');
    const index = Number(storage.get('index:' + msg.sender));
    const last = size() - 1;
    if (index !== last) {
      const moved = storage.get('at:' + last);
      storage.set('at:' + index, moved);
      storage.set('index:' + moved, index);
    }
    storage.delete('at:' + last);
    storage.delete('index:' + msg.sender);
    storage.delete('team:' + msg.sender);
    storage.set('count', last);
  },
  members(start) {
    assert(typeof start === 'string' && /^[0-9]{1,9}$/.test(start), 'bad start');
    const total = size();
    const list = [];
    for (let i = Number(start); i < total && list.length < PAGE; i++) {
      const wallet = storage.get('at:' + i);
      list.push({ wallet, team: storage.get('team:' + wallet) });
    }
    return { total, list };
  },
})
