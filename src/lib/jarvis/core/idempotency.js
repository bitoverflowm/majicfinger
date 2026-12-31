export function idempotencyStoreKey(userId, idempotencyKey) {
  return `${userId}:${idempotencyKey}`;
}

export function createIdempotencyService({ store }) {
  async function lookup(userId, idempotencyKey) {
    return store.getReceipt(idempotencyStoreKey(userId, idempotencyKey));
  }

  async function remember(userId, idempotencyKey, receipt) {
    return store.putReceipt(idempotencyStoreKey(userId, idempotencyKey), receipt);
  }

  async function claim(userId, idempotencyKey, receipt) {
    const key = idempotencyStoreKey(userId, idempotencyKey);
    if (store.claimReceipt) return store.claimReceipt(key, receipt);
    const existing = await store.getReceipt(key);
    if (existing) return { claimed: false, receipt: existing };
    await store.putReceipt(key, receipt);
    return { claimed: true, receipt };
  }

  return { lookup, remember, claim, idempotencyStoreKey };
}
