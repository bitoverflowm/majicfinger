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

  return { lookup, remember, idempotencyStoreKey };
}
