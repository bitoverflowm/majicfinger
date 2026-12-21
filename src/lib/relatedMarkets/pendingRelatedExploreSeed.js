/**
 * Armed Related-panel → Kalshi vs Polymarket fast-track handoff.
 * Panel arms an explore-shaped seed; the dialog takes it on open and runs
 * the existing selectKalshi / selectPoly → MatchStep path.
 */

/** @type {Record<string, unknown> | null} */
let pending = null;

/**
 * @param {Record<string, unknown> | null | undefined} market
 */
export function armRelatedExploreSeed(market) {
  pending = market && typeof market === "object" ? market : null;
}

export function peekRelatedExploreSeed() {
  return pending;
}

export function takeRelatedExploreSeed() {
  const next = pending;
  pending = null;
  return next;
}

export function clearRelatedExploreSeed() {
  pending = null;
}
