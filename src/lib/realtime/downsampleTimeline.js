/**
 * Evenly sample a newest-first trade list down to `cap` points across the
 * full timeline. Always keeps the newest (index 0) and oldest (last index)
 * so the chart span is preserved.
 *
 * @param {object[]} trades newest-first
 * @param {number} cap
 * @returns {object[]}
 */
export function downsampleTimeline(trades, cap) {
  const list = Array.isArray(trades) ? trades : [];
  const limit = Math.max(2, Math.floor(Number(cap) || 0));
  if (list.length <= limit) return list;

  /** @type {Set<number>} */
  const picked = new Set([0, list.length - 1]);
  const middle = limit - 2;
  for (let i = 1; i <= middle; i += 1) {
    const t = i / (middle + 1);
    picked.add(Math.round(t * (list.length - 1)));
  }
  // Fill any collisions so we still approach `limit` unique samples.
  let cursor = 1;
  while (picked.size < limit && cursor < list.length - 1) {
    picked.add(cursor);
    cursor += 1;
  }
  return [...picked]
    .sort((a, b) => a - b)
    .map((index) => list[index]);
}
