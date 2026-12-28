// Test fixture shaped like AseDex and AuraSwap: one ASE pool for one token,
// paying 2 units out per unit in, or 1 ASE per 2 tokens.
({
  init(token) {
    storage.set('token', token);
  },
  poolForPair(a, b) {
    return b === storage.get('token') ? '7' : '';
  },
  swapExactIn(poolId, tokenIn, amountIn, minOut) {
    const t = storage.get('token');
    const amount = BigInt(amountIn);
    if (tokenIn === t) {
      E(t).transferFrom(msg.sender, msg.contractAddress, amountIn);
      transfer(msg.sender, amount / 2n);
      return String(amount / 2n);
    }
    assert(msg.value === amount, 'send ASE');
    E(t).transfer(msg.sender, String(amount * 2n));
    return String(amount * 2n);
  },
})
