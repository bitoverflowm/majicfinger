/**
 * Pending "Rerun for other markets" handoff: after Kalshi vs Polymarket Place
 * finishes on a new tab, bring over Function/calculation sheets from the source.
 */

/** @type {null | {
 *   sourceBlocks: object[],
 *   preferredJoinIds: string[],
 * }} */
let pending = null;

export function armKalshiVsPolymarketDuplicateRerun({ sourceBlocks, preferredJoinIds } = {}) {
  pending = {
    sourceBlocks: Array.isArray(sourceBlocks) ? sourceBlocks : [],
    preferredJoinIds: Array.isArray(preferredJoinIds) ? preferredJoinIds.map(String) : [],
  };
}

export function peekKalshiVsPolymarketDuplicateRerun() {
  return pending;
}

export function takeKalshiVsPolymarketDuplicateRerun() {
  const next = pending;
  pending = null;
  return next;
}

export function clearKalshiVsPolymarketDuplicateRerun() {
  pending = null;
}
