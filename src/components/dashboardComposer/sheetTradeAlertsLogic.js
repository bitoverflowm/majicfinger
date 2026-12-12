/**
 * Pure helpers for dashboard sheet trade alerts (Kalshi Live trades first;
 * keyed so other live trade feeds can reuse the same toast/pause path).
 */

import { realtimeTargetForBlock } from "@/lib/realtime/sheetRealtime";

/** localStorage + CustomEvent pause flag for all dashboard sheet trade alerts. */
export const SHEET_TRADE_ALERTS_PAUSE_KEY = "lychee:dashboard:pauseSheetTradeAlerts";
export const SHEET_TRADE_ALERTS_PAUSE_EVENT = "lychee:sheet-trade-alerts-paused";

/**
 * True when this sheet's realtime endpoint is a trade-fill feed we alert on.
 * Kalshi Live `trades` and Polymarket `last_trade_price` (getTradesByMarket).
 *
 * @param {object | null | undefined} block
 * @param {{ endpoint?: string } | null} [def]
 */
export function isSheetTradeAlertSource(block, def = null) {
  const target = def || realtimeTargetForBlock(block);
  if (!target) return false;
  const endpoint = String(target.endpoint || "").toLowerCase();
  return endpoint === "trades" || endpoint === "last_trade_price";
}

/**
 * Stable id for "have we already alerted on this trade?"
 * Prefers trade_id (Kalshi); falls back to a composite for other sources.
 *
 * @param {Record<string, unknown> | null | undefined} row
 * @returns {string}
 */
export function sheetTradeAlertKey(row) {
  if (!row || typeof row !== "object") return "";
  const tradeId = String(row.trade_id || "").trim();
  if (tradeId) return `trade:${tradeId}`;
  const hash = String(row.transaction_hash || row.tx_hash || "").trim().toLowerCase();
  if (hash) {
    return `tx:${hash}|${row.token_id || row.asset_id || ""}|${row.side || ""}`;
  }
  const ticker = String(row.ticker || row.market || "").trim();
  const side = String(row.taker_outcome_side || row.side || "").trim();
  const size = row.count_fp ?? row.size ?? row.quantity ?? "";
  const price = row.yes_price_dollars ?? row.price ?? row.yes_price ?? "";
  const at = row.created_time ?? row.timestamp ?? row.time ?? "";
  if (!ticker && !side && size === "" && price === "" && at === "") return "";
  return `row:${ticker}|${side}|${size}|${price}|${at}`;
}

/**
 * Diff live rows against a seen Set. Mutates `seen` with new keys.
 * First call should seed via seedSheetTradeAlertKeys instead of alerting.
 *
 * @param {Set<string>} seen
 * @param {unknown[]} rows
 * @returns {Record<string, unknown>[]}
 */
export function collectFreshSheetTrades(seen, rows) {
  const fresh = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || typeof row !== "object") continue;
    const key = sheetTradeAlertKey(row);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    fresh.push(row);
  }
  return fresh;
}

/**
 * @param {unknown[]} rows
 * @returns {Set<string>}
 */
export function seedSheetTradeAlertKeys(rows) {
  const seen = new Set();
  collectFreshSheetTrades(seen, rows);
  return seen;
}

/**
 * Map an integration id / hint to a VenueTag venue (`kalshi` | `polymarket`).
 *
 * @param {unknown} hint
 * @returns {"kalshi" | "polymarket" | ""}
 */
export function sheetTradeAlertVenue(hint) {
  const raw = String(hint || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-");
  if (!raw) return "";
  if (raw.includes("poly")) return "polymarket";
  if (raw.includes("kalshi")) return "kalshi";
  return "";
}

/**
 * One skim line for trade toasts: venue tag + BUY/SELL + YES/NO + cents + count.
 * Example: `[Polymarket] BUY YES 63¢ 12`
 *
 * @param {Record<string, unknown> | null | undefined} trade
 * @param {string} [venueHint] integration id or venue from the sheet block
 * @returns {{
 *   venue: "kalshi" | "polymarket" | "";
 *   side: string;
 *   outcome: string;
 *   price: string;
 *   count: string;
 *   line: string;
 *   market: string;
 * }}
 */
export function formatSheetTradeAlertLine(trade, venueHint = "") {
  const row = trade && typeof trade === "object" ? trade : {};
  const venue = sheetTradeAlertVenue(venueHint || row.venue || row.exchange || row.source || "");

  const book = String(row.taker_book_side || "").trim().toLowerCase();
  const legacySide = String(row.side || row.taker_side || "").trim().toUpperCase();
  let side = "";
  if (legacySide === "SELL" || legacySide === "BUY") {
    side = legacySide;
  } else if (book === "ask") {
    side = "SELL";
  } else if (book === "bid") {
    side = "BUY";
  }

  const outcomeRaw = String(row.taker_outcome_side || row.outcome || "").trim();
  const outcome = outcomeRaw ? outcomeRaw.toUpperCase() : "";

  const sizeRaw = row.count_fp ?? row.size ?? row.quantity;
  const sizeNum = Number(sizeRaw);
  const count =
    Number.isFinite(sizeNum) && sizeNum !== 0
      ? sizeNum.toLocaleString("en", { maximumFractionDigits: 2 })
      : sizeRaw != null && sizeRaw !== ""
        ? String(sizeRaw)
        : "";

  const price = sheetTradeAlertPrice(row);
  const line = [side, outcome, price, count].filter(Boolean).join(" ");
  const market = String(row.ticker || row.title || row.market || "").trim();
  return { venue, side, outcome, price, count, line, market };
}

/**
 * @param {Record<string, unknown>} row
 * @returns {string}
 */
function sheetTradeAlertPrice(row) {
  const outcome = String(row.taker_outcome_side || row.outcome || "").trim().toLowerCase();
  const yes = Number(row.yes_price_dollars ?? row.yes_price);
  const no = Number(row.no_price_dollars ?? row.no_price);
  const generic = Number(row.price ?? row.last_trade_price);
  let dollars = NaN;
  if (outcome === "no" && Number.isFinite(no)) dollars = no;
  else if (Number.isFinite(yes)) dollars = yes;
  else if (Number.isFinite(no)) dollars = no;
  else if (Number.isFinite(generic)) dollars = generic;
  if (!Number.isFinite(dollars)) return "";
  // Kalshi live stores dollars (0–1). Holder toasts use cents; keep sheet toasts in ¢ for skim.
  if (dollars >= 0 && dollars <= 1) {
    return `${Math.round(dollars * 100)}¢`;
  }
  if (dollars > 1 && dollars <= 100) {
    return `${Math.round(dollars)}¢`;
  }
  return dollars.toLocaleString("en", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
}
