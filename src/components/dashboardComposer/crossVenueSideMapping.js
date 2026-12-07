/**
 * Cross-venue (Kalshi vs Polymarket) UI placement helper.
 *
 * The fast-track modal remembers click order: selectionOrder[0] is the left side
 * and selectionOrder[1] is the right side. This file turns that into deterministic
 * "which venue goes where" props.
 */

/**
 * @typedef {"kalshi" | "polymarket"} CrossVenue
 */

/**
 * @param {unknown} value
 * @returns {value is CrossVenue}
 */
function isCrossVenue(value) {
  return value === "kalshi" || value === "polymarket";
}

/**
 * Normalize user/URL/recipe input into a valid `[left,right]` venue order.
 * Falls back to `["kalshi","polymarket"]` for missing/invalid input.
 *
 * @param {Array<CrossVenue> | null | undefined} selectionOrder
 * @returns {[CrossVenue, CrossVenue]}
 */
export function normalizeCrossVenueSelectionOrder(selectionOrder) {
  const order = Array.isArray(selectionOrder) ? selectionOrder.filter(isCrossVenue) : [];
  const left = order[0] || "kalshi";
  const right = order[1] || (left === "kalshi" ? "polymarket" : "kalshi");
  return [left, right];
}

/**
 * Map `selectionOrder` into left/right exchange props.
 *
 * @template T
 * @param {{
 *   selectionOrder: Array<CrossVenue> | null | undefined,
 *   exchangeMetaByVenue: { kalshi: T, polymarket: T }
 * }} args
 * @returns {{
 *   leftVenue: CrossVenue,
 *   rightVenue: CrossVenue,
 *   left: T,
 *   right: T
 * }}
 */
export function crossVenueSideMappingFromSelectionOrder({ selectionOrder, exchangeMetaByVenue }) {
  const [leftVenue, rightVenue] = normalizeCrossVenueSelectionOrder(selectionOrder);
  return {
    leftVenue,
    rightVenue,
    left: exchangeMetaByVenue[leftVenue],
    right: exchangeMetaByVenue[rightVenue],
  };
}

