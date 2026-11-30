/**
 * Rate-limit-safe Kalshi ↔ Polymarket trades for cross-venue enrich.
 * Sequential: most recent Polymarket → most recent Kalshi → (caller stages for WS/poll/alerts)
 * → optional historical backfill. 429s wait and retry; never fail the whole step cold.
 */

import { loadKalshiLiveTradesForTicker } from "@/components/dashboardComposer/integrationBuildCatalog";
import { polymarketLiveBuildColumns, tradeSheetRow } from "@/components/dashboardComposer/polymarketLiveBuild";
import {
  freshTradesEnd,
  planTradeSources as planPolymarketTradeSources,
  polymarketGet,
  pullPolymarketTradeHistory,
  toMs as polymarketToMs,
} from "@/components/dashboardComposer/recipes/polymarketTradeHistorySource";
import {
  planTradeSources as planKalshiTradeSources,
  pullKalshiTradeHistory,
  toMs as kalshiToMs,
} from "@/components/dashboardComposer/recipes/kalshiTradeHistorySource";
import { normalizeKalshiLiveTradeRow } from "@/lib/kalshiLive/normalizeTradeRow";

export const CROSS_VENUE_TRADE_JOIN_IDS = new Set(["trades", "getTradesByMarket"]);

const LIVE_PAGE = 1000;
/** First live window so sheets land before deeper paging / lake backfill. */
export const CROSS_VENUE_RECENT_LIVE_CAP = 1000;
const POLY_RETRIES = 8;
const KALSHI_RETRIES = 20;

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function kalshiGet(url, { retries = KALSHI_RETRIES, onWait } = {}) {
  for (let attempt = 0; ; attempt += 1) {
    const res = await fetch(url, { credentials: "same-origin", headers: { Accept: "application/json" } });
    if (res.status === 429 && attempt < retries) {
      const retryAfter = Number(res.headers.get("Retry-After"));
      const seconds = Math.min(60, Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 2 ** Math.min(attempt, 5));
      onWait?.(seconds);
      await wait(seconds * 1000);
      continue;
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(
        res.status === 429 ? "Too many requests. Wait a minute and try again." : body?.error || "Kalshi request failed",
      );
      err.status = res.status;
      throw err;
    }
    return body;
  }
}

/**
 * @param {Set<string> | string[] | null | undefined} joinIds
 */
export function wantsCrossVenueTrades(joinIds) {
  if (!joinIds) return false;
  const set = joinIds instanceof Set ? joinIds : new Set(joinIds);
  for (const id of CROSS_VENUE_TRADE_JOIN_IDS) {
    if (set.has(id)) return true;
  }
  return false;
}

/**
 * Resolve both venue markets from seed + match (match is counterpart only).
 * @param {{
 *   sourceVenue: "kalshi" | "polymarket",
 *   seed: Record<string, unknown> | null,
 *   match: Record<string, unknown> | null,
 * }} args
 */
export function resolveCrossVenueTradeMarkets({ sourceVenue, seed, match }) {
  const polyFromMatch = match?.venue === "polymarket" ? match.pick || match : null;
  const polyFromSeed =
    sourceVenue === "polymarket" && seed
      ? {
          entityId: seed.entityId || seed.id,
          title: seed.title || seed.question,
          slug: seed.slug,
          conditionId: seed.conditionId,
          tokenIds: Array.isArray(seed.tokenIds) ? seed.tokenIds : [],
          outcomes: Array.isArray(seed.outcomes) ? seed.outcomes : [],
          openMs: polymarketToMs(seed.openTime || seed.open_time || seed.startDate),
          closeMs: polymarketToMs(seed.closeTime || seed.close_time || seed.endDate),
          closed: Boolean(seed.closed),
        }
      : null;
  const polyPick = polyFromMatch || polyFromSeed;

  const kalshiTicker =
    (match?.venue === "kalshi" && String(match.ticker || "").trim()) ||
    (sourceVenue === "kalshi" && String(seed?.ticker || "").trim()) ||
    "";
  const kalshiMeta = kalshiTicker
    ? {
        ticker: kalshiTicker,
        title:
          match?.venue === "kalshi"
            ? String(match.title || match.label || kalshiTicker)
            : String(seed?.title || seed?.yes_sub_title || kalshiTicker),
        openMs: kalshiToMs(
          match?.venue === "kalshi" ? match.openTime || match.open_time : seed?.open_time || seed?.openTime,
        ),
        closeMs: kalshiToMs(
          match?.venue === "kalshi" ? match.closeTime || match.close_time : seed?.close_time || seed?.closeTime,
        ),
        status: String(
          (match?.venue === "kalshi" ? match.status : seed?.status) || "",
        ).toLowerCase(),
        home: "live",
      }
    : null;

  return {
    polyPick: polyPick?.conditionId || polyPick?.slug || (polyPick?.tokenIds || []).length ? polyPick : null,
    kalshiMeta,
  };
}

async function pullPolymarketRecentLive(polyPick, limit, onProgress) {
  const conditionId = String(polyPick.conditionId || "").trim();
  if (!conditionId) throw new Error("Polymarket trades need a condition id.");
  const columns = polymarketLiveBuildColumns("getTradesByMarket");
  const marketRef = {
    entityId: polyPick.entityId,
    title: polyPick.title,
    slug: polyPick.slug,
    conditionId,
  };
  const rows = [];
  let cursor = "";
  const end = freshTradesEnd();
  while (rows.length < limit) {
    const body = await polymarketGet(
      "getTradesByMarket",
      { condition: conditionId, limit: String(Math.min(LIVE_PAGE, limit - rows.length)), end, ...(cursor ? { cursor } : {}) },
      undefined,
      {
        retries: POLY_RETRIES,
        onWait: (seconds) =>
          onProgress?.(`Polymarket Live · ${rows.length.toLocaleString()} trades · pausing ${seconds}s for rate limit`),
      },
    );
    const root = Array.isArray(body) ? body[0] : body;
    const page = Array.isArray(root?.data) ? root.data.filter((row) => row && typeof row === "object") : [];
    for (const row of page) {
      rows.push(tradeSheetRow(row, marketRef));
      if (rows.length >= limit) break;
    }
    onProgress?.(`Polymarket Live · ${rows.length.toLocaleString()} trades`);
    cursor = String(root?.pagination?.next_cursor || "").trim();
    if (!cursor || !page.length) break;
  }
  return {
    venue: "polymarket",
    integrationId: "polymarket",
    table: "getTradesByMarket",
    columns,
    rows: rows.slice(0, limit),
    truncated: rows.length >= limit && Boolean(cursor),
    label: polyPick.title || polyPick.slug || conditionId,
    pick: polyPick,
  };
}

async function pullKalshiRecentLive(kalshiMeta, limit, onProgress, range = {}) {
  const ticker = kalshiMeta.ticker;
  const { columns } = await loadKalshiLiveTradesForTicker(ticker, 1, { empty: true });
  const rows = [];
  let cursor = "";
  while (rows.length < limit) {
    const params = new URLSearchParams({
      ticker,
      limit: String(Math.min(LIVE_PAGE, limit - rows.length)),
    });
    if (Number.isFinite(Number(range.minTs))) params.set("min_ts", String(Math.floor(Number(range.minTs))));
    if (Number.isFinite(Number(range.maxTs))) params.set("max_ts", String(Math.floor(Number(range.maxTs))));
    if (cursor) params.set("cursor", cursor);
    const body = await kalshiGet(`/api/integrations/kalshi-live/markets/trades?${params}`, {
      retries: KALSHI_RETRIES,
      onWait: (seconds) =>
        onProgress?.(`Kalshi Live · ${rows.length.toLocaleString()} trades · pausing ${seconds}s for rate limit`),
    });
    const page = Array.isArray(body?.trades) ? body.trades : [];
    rows.push(...page.map((trade) => normalizeKalshiLiveTradeRow(trade)));
    onProgress?.(`Kalshi Live · ${rows.length.toLocaleString()} trades`);
    cursor = String(body?.cursor || "").trim();
    if (!cursor || !page.length) break;
  }
  return {
    venue: "kalshi",
    integrationId: "kalshiLive",
    table: "trades",
    columns,
    rows: rows.slice(0, limit),
    truncated: rows.length >= limit && Boolean(cursor),
    label: kalshiMeta.title || ticker,
    ticker,
    meta: kalshiMeta,
  };
}

/**
 * Most recent Polymarket trades, then most recent Kalshi trades. Sequential; 429 wait/retry.
 * @param {{
 *   polyPick: Record<string, unknown> | null,
 *   kalshiMeta: Record<string, unknown> | null,
 *   recentLimit: number,
 *   kalshiRange?: Record<string, unknown>,
 *   onProgress?: (text: string, childId?: string) => void,
 * }} args
 */
export async function pullCrossVenueRecentTrades({
  polyPick,
  kalshiMeta,
  recentLimit,
  kalshiRange = {},
  onProgress,
} = {}) {
  const limit = Math.max(1, Math.floor(Number(recentLimit) || LIVE_PAGE));
  const results = [];

  if (polyPick) {
    onProgress?.("Pulling most recent Polymarket trades", "polymarket-trades");
    try {
      results.push(await pullPolymarketRecentLive(polyPick, limit, (text) => onProgress?.(text, "polymarket-trades")));
    } catch (err) {
      const message = err instanceof Error ? err.message : "Polymarket trades failed";
      onProgress?.(message, "polymarket-trades");
      results.push({
        venue: "polymarket",
        integrationId: "polymarket",
        table: "getTradesByMarket",
        columns: polymarketLiveBuildColumns("getTradesByMarket"),
        rows: [],
        truncated: false,
        label: polyPick.title || polyPick.slug || "Polymarket",
        pick: polyPick,
        error: message,
      });
    }
  }

  if (kalshiMeta?.ticker) {
    onProgress?.("Pulling most recent Kalshi trades", "kalshi-trades");
    try {
      results.push(
        await pullKalshiRecentLive(kalshiMeta, limit, (text) => onProgress?.(text, "kalshi-trades"), kalshiRange),
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : "Kalshi trades failed";
      onProgress?.(message, "kalshi-trades");
      results.push({
        venue: "kalshi",
        integrationId: "kalshiLive",
        table: "trades",
        columns: (await loadKalshiLiveTradesForTicker(kalshiMeta.ticker, 1, { empty: true })).columns,
        rows: [],
        truncated: false,
        label: kalshiMeta.title || kalshiMeta.ticker,
        ticker: kalshiMeta.ticker,
        meta: kalshiMeta,
        error: message,
      });
    }
  }

  return results;
}

/**
 * Deeper / historical backfill after recent sheets are staged. Sequential Poly then Kalshi.
 * Continues live paging to `backfillLimit` when the recent window was truncated; for markets
 * that need the lake (closed / pre-cutoff), uses the usual trade-history recipes and caps rows.
 */
export async function backfillCrossVenueTrades({
  recent,
  polyPick,
  kalshiMeta,
  backfillLimit,
  onProgress,
  onRows,
} = {}) {
  const cap = Math.max(1, Math.floor(Number(backfillLimit) || LIVE_PAGE));
  const out = [];

  const polyRecent = (recent || []).find((item) => item.venue === "polymarket");
  if (polyPick?.conditionId && polyRecent) {
    const meta = {
      conditionId: String(polyPick.conditionId),
      marketId: polyPick.entityId,
      title: polyPick.title,
      slug: polyPick.slug,
      eventSlug: polyPick.eventSlug || "",
      tokenIds: Array.isArray(polyPick.tokenIds) ? polyPick.tokenIds.map(String) : [],
      outcomes: Array.isArray(polyPick.outcomes) ? polyPick.outcomes.map(String) : ["Yes", "No"],
      openMs: Number(polyPick.openMs) || polymarketToMs(polyPick.openTime || polyPick.startDate),
      closeMs: Number(polyPick.closeMs) || polymarketToMs(polyPick.closeTime || polyPick.endDate),
      closed: Boolean(polyPick.closed),
    };
    const plan = planPolymarketTradeSources(meta);
    try {
      if (plan.kind === "historical") {
        onProgress?.("Backfilling Polymarket historical trades", "polymarket-trades");
        const pulled = await pullPolymarketTradeHistory(meta, plan, {
          onProgress: (text) => onProgress?.(text, "polymarket-trades"),
          onRows: (partial) =>
            onRows?.("polymarket", {
              ...partial,
              rows: (partial.rows || []).slice(0, cap),
            }),
        });
        const capped = {
          venue: "polymarket",
          ...pulled,
          rows: (pulled.rows || []).slice(0, cap),
          truncated: (pulled.rows || []).length > cap || Boolean(pulled.truncated),
        };
        out.push(capped);
        onRows?.("polymarket", capped);
      } else if (polyRecent.truncated && polyRecent.rows.length < cap) {
        onProgress?.("Continuing Polymarket Live toward the sheet cap", "polymarket-trades");
        const deeper = await pullPolymarketRecentLive(polyPick, cap, (text) =>
          onProgress?.(text, "polymarket-trades"),
        );
        out.push(deeper);
        onRows?.("polymarket", deeper);
      }
    } catch (err) {
      onProgress?.(err instanceof Error ? err.message : "Polymarket backfill failed", "polymarket-trades");
    }
  }

  const kalshiRecent = (recent || []).find((item) => item.venue === "kalshi");
  if (kalshiMeta?.ticker && kalshiRecent) {
    const plan = planKalshiTradeSources(kalshiMeta, null);
    try {
      if (plan.kind === "v1" || plan.kind === "v2") {
        onProgress?.("Backfilling Kalshi historical trades", "kalshi-trades");
        const pulled = await pullKalshiTradeHistory(kalshiMeta, plan, {
          onProgress: (text) => onProgress?.(text, "kalshi-trades"),
          onRows: (partial) =>
            onRows?.("kalshi", {
              ...partial,
              rows: (partial.rows || []).slice(0, cap),
            }),
        });
        const capped = {
          venue: "kalshi",
          ...pulled,
          rows: (pulled.rows || []).slice(0, cap),
          truncated: (pulled.rows || []).length > cap || Boolean(pulled.truncated),
        };
        out.push(capped);
        onRows?.("kalshi", capped);
      } else if (kalshiRecent.truncated && kalshiRecent.rows.length < cap) {
        onProgress?.("Continuing Kalshi Live toward the sheet cap", "kalshi-trades");
        const deeper = await pullKalshiRecentLive(kalshiMeta, cap, (text) =>
          onProgress?.(text, "kalshi-trades"),
        );
        out.push(deeper);
        onRows?.("kalshi", deeper);
      }
    } catch (err) {
      onProgress?.(err instanceof Error ? err.message : "Kalshi backfill failed", "kalshi-trades");
    }
  }

  return out;
}
