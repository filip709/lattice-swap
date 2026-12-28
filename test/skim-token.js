// Test fixture: a token that delivers 1 unit less than asked.
({
  balanceOf(owner) {
    return storage.get(owner) || '0';
  },
  transferFrom(from, to, amount) {
    storage.set(to, BigInt(storage.get(to) || '0') + BigInt(amount) - 1n);
    return true;
  },
})
