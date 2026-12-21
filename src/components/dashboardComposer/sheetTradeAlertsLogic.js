/**
 * Pure helpers for dashboard sheet trade alerts (Kalshi Live trades first;
 * keyed so other live trade feeds can reuse the same toast/pause path).
 */

import { realtimeTargetForBlock } from "@/lib/realtime/sheetRealtime";

/** localStorage + CustomEvent pause flag for all dashboard sheet trade alerts. */
export const SHEET_TRADE_ALERTS_PAUSE_KEY = "lychee:dashboard:pauseSheetTradeAlerts";
export const SHEET_TRADE_ALERTS_PAUSE_EVENT = "lychee:sheet-trade-alerts-paused";

/** Canvas sheet role for the durable Alerts panel (Glide table on the tab). */
export const TRADE_ALERTS_ROLE = "tradeAlerts";

/** Cap rows kept on the Alerts panel so saves stay bounded. */
export const TRADE_ALERTS_MAX_RECORDS = 500;

/** ~10/24 of the tab grid — wide enough for venue/side/price/qty columns. */
export const TRADE_ALERTS_COL_SPAN = 10;

/** Tall enough for a skim table without dominating the tab. */
export const TRADE_ALERTS_ROW_SPAN = 14;

export const TRADE_ALERTS_COLUMNS = [
  { id: "time", title: "Time", width: 88, type: "text" },
  { id: "venue", title: "Venue", width: 96, type: "text" },
  { id: "side", title: "Side", width: 56, type: "text" },
  { id: "outcome", title: "Out", width: 48, type: "text" },
  { id: "price", title: "Price", width: 64, type: "text" },
  { id: "count", title: "Qty", width: 64, type: "text" },
  { id: "market", title: "Market", width: 160, type: "text" },
  { id: "source", title: "Sheet", width: 120, type: "text" },
];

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
 * @param {object | null | undefined} block
 */
export function isTradeAlertsSheet(block) {
  return block?.type === "sheet" && block?.role === TRADE_ALERTS_ROLE;
}

/**
 * Fields for a new Alerts sheet block (caller sets id/x/y/w/h).
 * @returns {object}
 */
export function createTradeAlertsSheetFields() {
  return {
    type: "sheet",
    role: TRADE_ALERTS_ROLE,
    title: "Alerts",
    columns: TRADE_ALERTS_COLUMNS.map((column) => ({ ...column })),
    records: [],
    alertsNewCount: 0,
  };
}

/**
 * @param {unknown[]} blocks
 * @returns {object | null}
 */
export function findTradeAlertsSheet(blocks) {
  if (!Array.isArray(blocks)) return null;
  return blocks.find((block) => isTradeAlertsSheet(block)) || null;
}

/**
 * Normalize trade time to ms for soft alert keys (matches live tape dedupe).
 * @param {Record<string, unknown> | null | undefined} row
 * @returns {number}
 */
function sheetTradeAlertTimeMs(row) {
  const raw = row?.observed_at ?? row?.created_time ?? row?.createdTime ?? row?.timestamp ?? row?.time;
  if (raw == null || raw === "") return 0;
  const n = Number(raw);
  if (Number.isFinite(n) && n > 1e9) {
    if (n > 1e17) return Math.floor(n / 1e6);
    if (n > 1e14) return Math.floor(n / 1e3);
    return n > 1e12 ? Math.floor(n) : Math.floor(n * 1000);
  }
  const parsed = Date.parse(String(raw));
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Stable id for "have we already alerted on this trade?"
 * Prefers trade_id (Kalshi); then tx hash; then soft key aligned with Poly WS tape dedupe
 * (asset/token + ms + price + size + side) so last_trade_price fills share Kalshi's path.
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
  const side = String(row.taker_outcome_side || row.side || "").trim();
  const size = row.count_fp ?? row.size ?? row.quantity ?? "";
  const price = row.yes_price_dollars ?? row.price ?? row.yes_price ?? "";
  const asset = String(row.asset_id || row.token_id || row.ticker || row.market || "").trim();
  const at = sheetTradeAlertTimeMs(row);
  if (!asset && !side && size === "" && price === "" && !at) return "";
  return `soft:${at}|${price}|${size}|${asset}|${side}`;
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
 * Clock label for the Alerts sheet Time column (local, compact).
 * @param {unknown} value
 * @returns {string}
 */
export function formatTradeAlertClock(value) {
  if (value == null || value === "") return "";
  let ms = NaN;
  if (typeof value === "number" && Number.isFinite(value)) {
    ms = value > 1e12 ? value : value > 1e9 ? value * 1000 : value;
  } else {
    const asNum = Number(value);
    if (Number.isFinite(asNum) && String(value).trim() !== "") {
      ms = asNum > 1e12 ? asNum : asNum > 1e9 ? asNum * 1000 : asNum;
    } else {
      const parsed = Date.parse(String(value));
      if (Number.isFinite(parsed)) ms = parsed;
    }
  }
  if (!Number.isFinite(ms) || ms <= 0) return "";
  try {
    return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  } catch {
    return "";
  }
}

/**
 * One Glide row for the Alerts panel. Newest-first prepend uses `id` for flash keys.
 *
 * @param {Record<string, unknown> | null | undefined} trade
 * @param {{
 *   venueHint?: string,
 *   sourceTitle?: string,
 *   sourceSheetId?: string,
 *   at?: number,
 * }} [meta]
 * @returns {Record<string, unknown> | null}
 */
export function tradeToAlertRecord(trade, meta = {}) {
  if (!trade || typeof trade !== "object") return null;
  const line = formatSheetTradeAlertLine(trade, meta.venueHint || "");
  const key = sheetTradeAlertKey(trade);
  if (!key) return null;
  const at = Number(meta.at) || Date.now();
  const stamp = trade.created_time ?? trade.timestamp ?? trade.time ?? trade.observed_at ?? at;
  const clock = formatTradeAlertClock(stamp) || formatTradeAlertClock(at);
  const venueLabel =
    line.venue === "polymarket" ? "Polymarket" : line.venue === "kalshi" ? "Kalshi" : line.venue || "";
  return {
    id: key,
    trade_id: key,
    observed_at: at,
    time: clock,
    venue: venueLabel,
    side: line.side,
    outcome: line.outcome,
    price: line.price,
    count: line.count,
    market: line.market,
    source: String(meta.sourceTitle || "").trim(),
    source_sheet_id: String(meta.sourceSheetId || "").trim(),
  };
}

/**
 * Prepend alert records, de-dupe by id, cap length, bump new-count.
 *
 * @param {unknown[]} existing
 * @param {unknown[]} incoming
 * @param {number} [priorNewCount]
 * @returns {{ records: Record<string, unknown>[], alertsNewCount: number, added: number }}
 */
export function mergeTradeAlertRecords(existing, incoming, priorNewCount = 0) {
  const prior = Array.isArray(existing) ? existing : [];
  const nextIn = (Array.isArray(incoming) ? incoming : []).filter(
    (row) => row && typeof row === "object" && String(row.id || row.trade_id || "").trim(),
  );
  if (!nextIn.length) {
    return {
      records: prior,
      alertsNewCount: Math.max(0, Math.floor(Number(priorNewCount) || 0)),
      added: 0,
    };
  }
  const seen = new Set();
  const merged = [];
  for (const row of [...nextIn, ...prior]) {
    const id = String(row.id || row.trade_id || "").trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    merged.push(row);
    if (merged.length >= TRADE_ALERTS_MAX_RECORDS) break;
  }
  const added = nextIn.filter((row) => {
    const id = String(row.id || row.trade_id || "").trim();
    return id && !prior.some((old) => String(old?.id || old?.trade_id || "").trim() === id);
  }).length;
  return {
    records: merged,
    alertsNewCount: Math.max(0, Math.floor(Number(priorNewCount) || 0)) + added,
    added,
  };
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
