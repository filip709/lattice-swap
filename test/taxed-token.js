// Test fixture: a token that charges 4% on trades with one exchange, the way BET
// does: on top of a sale into it, and out of a buy from it.
const move = (from, to, amount) => {
  const dex = storage.get('dex');
  const sale = to === dex ? (amount * 400n) / 9600n : 0n;
  const buy = from === dex ? (amount * 400n) / 10000n : 0n;
  const balance = BigInt(storage.get(from) || '0');
  assert(balance >= amount + sale, 'insufficient balance');
  storage.set(from, balance - amount - sale);
  storage.set(to, BigInt(storage.get(to) || '0') + amount - buy);
};
({
  init(dex, supply) {
    storage.set('dex', dex);
    storage.set(msg.sender, supply);
  },
  balanceOf(a) {
    return storage.get(a) || '0';
  },
  approve(spender, amount) {
    storage.set('a:' + msg.sender + spender, amount);
    return true;
  },
  transfer(to, amount) {
    move(msg.sender, to, BigInt(amount));
    return true;
  },
  transferFrom(from, to, amount) {
    const key = 'a:' + from + msg.sender;
    const allowed = BigInt(storage.get(key) || '0');
    assert(allowed >= BigInt(amount), 'insufficient allowance');
    storage.set(key, allowed - BigInt(amount));
    move(from, to, BigInt(amount));
    return true;
  },
})
