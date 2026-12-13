/**
 * Normalize a Glide trade row so HubKalshiLiveDemoTradesChart can parse time + yes price.
 * Poly sheets use timestamp/observed_at + price; Kalshi uses created_time + yes_price(_dollars).
 */

/**
 * Coerce Poly/Kalshi trade timestamps to epoch milliseconds.
 * Handles ISO strings, unix seconds/ms, and Kalshi nanosecond strings.
 * @param {unknown} raw
 * @returns {number | null}
 */
function coerceTradeTimeMs(raw) {
  if (raw == null || raw === "") return null;
  if (raw instanceof Date) {
    const ms = raw.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof raw === "number" && Number.isFinite(raw)) {
    if (raw > 1e15) return Math.floor(raw / 1e6); // ns → ms
    if (raw > 1e12) return Math.floor(raw); // already ms
    return Math.floor(raw * 1000); // sec → ms
  }
  const text = String(raw).trim();
  if (!text) return null;
  if (/^\d+(\.\d+)?$/.test(text)) {
    return coerceTradeTimeMs(Number(text));
  }
  const parsed = Date.parse(text);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Pick the first coercible timestamp from common Poly/Kalshi column names.
 * Prefer ISO `observed_at` / `created_time` before unix `timestamp` so we don't
 * feed Date.parse a bare epoch string.
 * @param {Record<string, unknown>} row
 * @returns {number | null}
 */
function resolveTradeTimeMs(row) {
  const keys = [
    "observed_at",
    "created_time",
    "created_ts",
    "match_time",
    "createdAt",
    "time",
    "timestamp",
    "t",
    "ts",
  ];
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(row, key)) continue;
    const ms = coerceTradeTimeMs(row[key]);
    if (ms != null) return ms;
  }
  return null;
}

/**
 * @param {unknown} raw
 * @returns {number | null} dollars in 0–1 when possible, else cents/raw finite number
 */
function coercePriceNumber(raw) {
  if (raw == null || raw === "") return null;
  const n = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(n) ? n : null;
}

/**
 * @param {Record<string, unknown> | null | undefined} row
 * @returns {Record<string, unknown> | null}
 */
export function normalizeTradeRowForShadcnLine(row) {
  if (!row || typeof row !== "object") return null;
  const next = { ...row };

  const timeMs = resolveTradeTimeMs(next);
  if (timeMs != null) {
    // Number ms so HubKalshiLiveDemoTradesChart.parseTradeTime uses the numeric branch.
    next.created_time = timeMs;
  }

  if (next.yes_price_dollars == null && next.yes_price == null) {
    const price = coercePriceNumber(
      next.price ?? next.last_trade_price ?? next.yes_bid ?? next.p,
    );
    if (price != null) {
      if (price <= 1) next.yes_price_dollars = price;
      else next.yes_price = price;
    }
  } else if (next.yes_price_dollars != null && typeof next.yes_price_dollars !== "number") {
    const dollars = coercePriceNumber(next.yes_price_dollars);
    if (dollars != null) next.yes_price_dollars = dollars;
  } else if (next.yes_price != null && typeof next.yes_price !== "number") {
    const cents = coercePriceNumber(next.yes_price);
    if (cents != null) next.yes_price = cents;
  }

  return next;
}

function outcomeRank(label) {
  const key = String(label || "").trim().toLowerCase();
  if (key === "yes") return 0;
  if (key === "no") return 1;
  return 2;
}

function rowHasPairedYesNo(row) {
  const yes = coercePriceNumber(row?.yes_price_dollars ?? row?.yes_price);
  const no = coercePriceNumber(row?.no_price_dollars ?? row?.no_price);
  return yes != null && no != null;
}

function normalizeOutcomeLabel(raw) {
  const text = String(raw || "").trim();
  if (!text) return "";
  const lower = text.toLowerCase();
  if (lower === "y" || lower === "yes") return "Yes";
  if (lower === "n" || lower === "no") return "No";
  return text;
}

/**
 * Split trades into one series per outcome. Yes and No must never share a single line
 * (that maps 0↔100¢ spikes onto one path). Kalshi paired yes/no prices become two series;
 * Polymarket rows with an outcome column partition the same way.
 *
 * @param {Record<string, unknown>[]} trades
 * @param {object | null | undefined} sheet
 * @returns {{ key: string, label: string, colorToken: string, trades: Record<string, unknown>[] }[]}
 */
export function buildTradeLineOutcomeSeries(trades, sheet) {
  const list = Array.isArray(trades) ? trades.filter(Boolean) : [];
  const baseLabel =
    String(sheet?.title || "")
      .replace(/\s+chart$/i, "")
      .trim() || (sheet?.integrationId === "polymarket" ? "Polymarket" : "Kalshi");
  const venueToken = sheet?.integrationId === "polymarket" ? "chart-3" : "chart-1";
  const altToken = sheet?.integrationId === "polymarket" ? "chart-1" : "chart-3";

  const paired = list.length > 0 && list.every(rowHasPairedYesNo);
  if (paired) {
    const yesTrades = list.map((row) => {
      const yes = coercePriceNumber(row.yes_price_dollars ?? row.yes_price);
      const next = { ...row, outcome: "Yes" };
      if (yes != null && yes <= 1) next.yes_price_dollars = yes;
      else if (yes != null) next.yes_price = yes;
      return next;
    });
    const noTrades = list.map((row) => {
      const no = coercePriceNumber(row.no_price_dollars ?? row.no_price);
      const next = { ...row, outcome: "No" };
      // Plot No as its own series Y — chart reads yes_price_* as the value field.
      if (no != null && no <= 1) {
        next.yes_price_dollars = no;
        delete next.yes_price;
      } else if (no != null) {
        next.yes_price = no;
        delete next.yes_price_dollars;
      }
      return next;
    });
    return [
      { key: "yes", label: "Yes", colorToken: venueToken, trades: yesTrades },
      { key: "no", label: "No", colorToken: altToken, trades: noTrades },
    ];
  }

  /** @type {Map<string, Record<string, unknown>[]>} */
  const byOutcome = new Map();
  for (const row of list) {
    const label =
      normalizeOutcomeLabel(row.outcome) ||
      normalizeOutcomeLabel(row.taker_outcome_side) ||
      "";
    if (!label) continue;
    const bucket = byOutcome.get(label) || [];
    bucket.push(row);
    byOutcome.set(label, bucket);
  }

  if (byOutcome.size > 1) {
    return [...byOutcome.entries()]
      .sort((a, b) => outcomeRank(a[0]) - outcomeRank(b[0]))
      .map(([label, rows], index) => ({
        key: label.toLowerCase().replace(/\s+/g, "-") || `outcome-${index}`,
        label,
        colorToken: index === 0 ? venueToken : altToken,
        trades: rows,
      }));
  }

  if (byOutcome.size === 1) {
    const [[label, rows]] = [...byOutcome.entries()];
    return [
      {
        key: label.toLowerCase().replace(/\s+/g, "-") || "outcome",
        label: `${baseLabel} · ${label}`,
        colorToken: venueToken,
        trades: rows,
      },
    ];
  }

  // Yes-priced tape with no outcome column — single series (not a Yes/No merge).
  return [
    {
      key: sheet?.integrationId === "polymarket" ? "poly" : "kalshi",
      label: baseLabel,
      colorToken: venueToken,
      trades: list,
    },
  ];
}
