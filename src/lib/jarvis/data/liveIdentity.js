/**
 * Exact live source identity. Sheet, chart, dataset, and watch share one tape
 * when this key matches. Do not key by chart, sheet, or chat id.
 */

export function normalizeLiveFeed(feed) {
  const raw = String(feed || "").trim();
  const lower = raw.toLowerCase();
  if (!lower) return "";
  if (lower === "polymarket" || lower === "trades" || lower === "polymarket.trades") {
    return "polymarket:trades";
  }
  if (lower === "kalshi" || lower === "kalshi.market") return "kalshi:market";
  return raw;
}

export function liveMarketId(args = {}) {
  return String(
    args.condition_id || args.conditionId || args.marketId || args.market_id || args.ticker || "",
  ).trim();
}

export function resolveLiveSource(args = {}) {
  const feed = normalizeLiveFeed(args.feed || args.sourceId || "");
  const conditionId = String(args.condition_id || args.conditionId || "").trim();
  const ticker = String(args.ticker || "").trim();
  const marketId = liveMarketId(args);
  if (!feed) return { ok: false, reason: "feed required" };
  if (!marketId) {
    return { ok: false, reason: "Exact market identity required (condition_id, marketId, or ticker)." };
  }
  const venue = feed.toLowerCase().startsWith("kalshi") ? "kalshi" : "polymarket";
  const identity = [feed.toLowerCase(), venue, marketId.toLowerCase()].join("|");
  return {
    ok: true,
    feed,
    venue,
    conditionId,
    ticker,
    marketId,
    identity,
    query: {
      ...(args.limit != null ? { limit: args.limit } : {}),
    },
  };
}

export function tradeKey(row) {
  if (!row || typeof row !== "object") return "";
  if (row.trade_id) return String(row.trade_id);
  const parts = [
    row.venue || "",
    row.condition_id || row.ticker || "",
    row.timestamp || row.t || "",
    row.token_id || "",
    row.price ?? row.p ?? "",
    row.size ?? "",
    row.transaction_hash || "",
    row.side || "",
    row.outcome || "",
  ];
  if (parts.every((part) => part === "" || part == null)) return "";
  return parts.join("|");
}

export function withTradeId(row) {
  if (!row || typeof row !== "object") return row;
  if (row.trade_id) return row;
  const id = tradeKey(row);
  return id ? { ...row, trade_id: id } : row;
}
