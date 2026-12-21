/**
 * Related → Connect stats seed helpers (no React).
 * Keep Connect bookkeeping (`status` / `rows` / `error`) out of the resolve
 * identity so addLivePick's loading→ready update does not abort a successful fetch.
 */

/**
 * @param {"kalshi" | "polymarket"} venue
 * @param {Record<string, unknown> | null | undefined} pick
 */
export function relatedStatsSeedFromPick(venue, pick) {
  if (!pick || typeof pick !== "object") return null;
  const readyRow =
    Array.isArray(pick.rows) && pick.rows[0] && typeof pick.rows[0] === "object"
      ? /** @type {Record<string, unknown>} */ (pick.rows[0])
      : null;

  if (venue === "kalshi") {
    const ticker = String(pick.ticker || String(pick.id || "").replace(/^market:/i, "")).trim();
    if (!ticker && !readyRow) return null;
    return {
      ...(readyRow || {}),
      ticker: ticker || String(readyRow?.ticker || "").trim(),
      title: pick.title || pick.label || readyRow?.title || readyRow?.yes_sub_title,
      yesSubtitle: pick.yesSubtitle || pick.yes_sub_title || readyRow?.yes_sub_title,
      noSubtitle: pick.noSubtitle || pick.no_sub_title || readyRow?.no_sub_title,
      yes_sub_title: pick.yesSubtitle || pick.yes_sub_title || readyRow?.yes_sub_title,
      no_sub_title: pick.noSubtitle || pick.no_sub_title || readyRow?.no_sub_title,
      eventTitle: pick.eventTitle || pick.event_title || readyRow?.event_title,
      eventTicker: pick.eventTicker || pick.event_ticker || readyRow?.event_ticker,
      imageUrl: pick.imageUrl || pick.icon || readyRow?.image_url,
    };
  }

  return {
    ...pick,
    rows: undefined,
    status: undefined,
    error: undefined,
    conditionId: pick.conditionId || pick.condition_id,
    title: pick.title || pick.question || pick.label,
    slug: pick.slug,
    tokenIds: pick.tokenIds || pick.clobTokenIds,
    outcomes: pick.outcomes,
  };
}

/**
 * Identity key for the resolve effect — must stay stable across Connect pick
 * status/rows churn from addLivePick.
 *
 * @param {"kalshi" | "polymarket"} venue
 * @param {Record<string, unknown> | null | undefined} pick
 */
export function relatedStatsSeedKey(venue, pick) {
  if (!pick || typeof pick !== "object") return "";
  if (venue === "kalshi") {
    return `kalshi:${String(pick.ticker || String(pick.id || "").replace(/^market:/i, "")).trim()}`;
  }
  return `polymarket:${String(pick.conditionId || pick.condition_id || pick.id || pick.slug || "").trim()}`;
}
