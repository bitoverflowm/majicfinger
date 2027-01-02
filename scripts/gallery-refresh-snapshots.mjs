#!/usr/bin/env node
/**
 * Manually refresh gallery snapshots. One bounded pass through Lychee's existing
 * integration and normalization helpers. The gallery page never calls this.
 */
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "src/lib/visualizations/gallery-cache");

const {
  getMostActivePolymarketMarkets,
  getPolymarketMarketByCondition,
  getPolymarketTradesPreview,
  getPolymarketPrices,
  getPolymarketOrderbook,
  getPolymarketHolders,
  getPolymarketOpenInterest,
} = await import("../src/lib/mcp/data/providers.js");
const { fetchPolymarketGammaList } = await import("../src/lib/jarvis/data/marketList.js");
const {
  fetchKalshiLiveDiscoveryFeaturedMarkets,
  fetchKalshiLiveMarketByTicker,
} = await import("../src/lib/kalshiLive/fetchKalshiLiveFeaturedMarkets.js");
const { fetchKalshiLiveCandlesticksBatchUpstream } = await import("../src/lib/kalshiLive/fetchKalshiLiveCandlesticksUpstream.js");
const { fetchKalshiLiveMarketsPage } = await import("../src/lib/jarvis/data/marketList.js");
const { flattenKalshiLiveCandlestickGroups } = await import("../src/lib/kalshiLive/normalizeCandlestickRow.js");
const { normalizeKalshiLiveTrades } = await import("../src/lib/kalshiLive/normalizeTradeRow.js");
const { normalizeKalshiLiveOrderbook } = await import("../src/lib/kalshiLive/normalizeOrderbookRow.js");
const { projectKalshiLiveLeaderboardRows } = await import("../src/lib/kalshiLive/normalizeLeaderboardRow.js");
const KALSHI_INTEGRATION = (process.env.GALLERY_KALSHI_INTEGRATION || "http://127.0.0.1:3010").replace(/\/$/, "");
const {
  normalizeKalshiLiveLeaderboardLimit,
  normalizeKalshiLiveLeaderboardMetric,
  normalizeKalshiLiveLeaderboardTimePeriod,
} = await import("../src/lib/kalshiLive/leaderboardColumns.js");

async function fetchJson(url) {
  const res = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(20000) });
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { error: text.slice(0, 200) };
  }
  if (!res.ok) {
    const err = new Error(`${res.status} ${url}`);
    err.body = body;
    throw err;
  }
  return body;
}

function num(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function hashOf(value) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);
}

function provenance(partial) {
  return {
    kind: "snapshot",
    fetchedAt: new Date().toISOString(),
    completeness: partial.completeness || "bounded",
    ...partial,
  };
}

function columns(ids) {
  return ids.map((id) => ({ id, title: id }));
}

function sheet({ id, title, table, integrationId, ids, records, extra = {} }) {
  return { id, type: "sheet", title, table, integrationId, columns: columns(ids), records, ...extra };
}

function viewConfig(entryId, view, provenanceRow, plottedCount, extra = {}) {
  const chartCap = !String(view || "").startsWith("holder") && plottedCount > 80;
  return {
    assetId: entryId,
    view,
    outcome: extra.outcome || "both",
    timeRange: extra.timeRange || provenanceRow?.window || "default",
    units: provenanceRow?.units || "",
    filters: "default",
    sort: extra.sort || "default",
    sampling: extra.sampling || (chartCap ? "first 80 rows" : "stored rows"),
    plottedCount,
    ...extra,
  };
}

function candleClose(row) {
  return num(row.price_close_dollars) ?? num(row.price_previous_dollars);
}

function holderPanelRows(rows, outcomes, prices) {
  return [0, 1].map((index) => {
    const sideRows = rows
      .filter((row) => Number(row.outcome_index) === index)
      .sort((a, b) => (num(b.amount) || 0) - (num(a.amount) || 0));
    const sampledShares = sideRows.reduce((sum, row) => sum + (num(row.amount) || 0), 0);
    const shown = sideRows.slice(0, 60).map((row, rank) => {
      const amount = num(row.amount);
      const avgPrice = num(row.avg_price);
      const price = num(row.current_price) ?? prices[index];
      const realized = num(row.realized_pnl);
      const unrealized = num(row.unrealized_pnl);
      const total = num(row.total_pnl);
      return {
        wallet: String(row.proxy_wallet || "").toLowerCase(),
        name: String(row.name || row.pseudonym || row.proxy_wallet || "Holder"),
        amount,
        avgPrice,
        price,
        value: num(row.current_value) ?? (amount != null && price != null ? amount * price : null),
        realized,
        unrealized,
        total,
        rank: rank + 1,
      };
    });
    const withEntry = shown.filter((row) => row.avgPrice != null && row.amount != null);
    const entryShares = withEntry.reduce((sum, row) => sum + row.amount, 0);
    return {
      outcome: outcomes[index] || (index ? "No" : "Yes"),
      count: sideRows.length,
      sampledShares,
      outstandingSupply: null,
      shares: null,
      coverage: "sampled",
      capped: true,
      avgEntry: entryShares > 0 ? withEntry.reduce((sum, row) => sum + row.amount * row.avgPrice, 0) / entryShares : null,
      entryAvailable: withEntry.length > 0 && withEntry.length === shown.length,
      pnlAvailable: shown.some((row) => row.unrealized != null || row.total != null),
      rows: shown,
    };
  });
}

function bestLevel(rows, side, prefer) {
  const levels = rows.filter((row) => row.side === side && num(row.price) != null);
  if (!levels.length) return null;
  return levels.reduce((best, row) => (prefer === "max" ? (row.price > best.price ? row : best) : row.price < best.price ? row : best));
}

async function main() {
  const pulledAt = new Date().toISOString();
  const notes = [];
  const pulls = {};
  async function pull(name, fn) {
    try {
      pulls[name] = { ok: true, ...(await fn()) };
    } catch (err) {
      pulls[name] = { ok: false, error: String(err.message || err) };
      notes.push(`${name}: ${err.message || err}`);
    }
  }

  const featured = await fetchKalshiLiveDiscoveryFeaturedMarkets({ limit: 8 });
  const featuredList = Array.isArray(featured) ? featured.filter((row) => row?.ticker) : [];
  if (!featuredList.length) throw new Error("No featured Kalshi market from the live discovery integration.");
  const endTsPick = Math.floor(Date.now() / 1000);
  let kalshiLive = null;
  for (const candidate of featuredList) {
    const live = (await fetchKalshiLiveMarketByTicker(candidate.ticker)) || candidate;
    try {
      const markets = await fetchKalshiLiveCandlesticksBatchUpstream({
        marketTickers: [live.ticker],
        start_ts: endTsPick - 7 * 24 * 3600,
        end_ts: endTsPick,
        period_interval: 60,
      });
      const rows = flattenKalshiLiveCandlestickGroups(markets);
      if (rows.filter((row) => candleClose(row) != null).length >= 6) {
        kalshiLive = live;
        break;
      }
    } catch {
      /* try the next featured market */
    }
  }
  if (!kalshiLive) {
    const fallback = await fetchKalshiLiveMarketByTicker("KXELONMARS-99");
    kalshiLive = fallback || (await fetchKalshiLiveMarketByTicker(featuredList[0].ticker)) || featuredList[0];
    notes.push(
      fallback
        ? "Featured Kalshi candles were too thin; chart uses KXELONMARS-99 from the live market integration."
        : "Featured Kalshi candles had no traded closes; chart uses the first featured market.",
    );
  }

  const polyActive = await getMostActivePolymarketMarkets({ limit: 8 });
  const polyPick = polyActive.find((row) => row?.condition_id) || polyActive[0];
  if (!polyPick?.condition_id) throw new Error("No open Polymarket market from the Gamma list integration.");
  const polyMapped = await getPolymarketMarketByCondition(polyPick.condition_id);
  const polyList = await fetchPolymarketGammaList(
    "listMarkets",
    { limit: 8, active: true, closed: false, order: "volume24hr", ascending: false },
    fetchJson,
  );
  const polyRaw = (polyList.rows || []).find((row) => String(row.conditionId || row.condition_id) === polyPick.condition_id) || polyList.rows?.[0] || {};

  const endTs = Math.floor(Date.now() / 1000);
  const startTs = endTs - 24 * 3600;

  await pull("kalshiMarket", async () => ({
    source: "lychee:kalshi-live/markets",
    marketId: kalshiLive.ticker,
    rows: [kalshiLive],
  }));
  await pull("kalshiTrades", async () => {
    const params = new URLSearchParams({ ticker: kalshiLive.ticker, limit: "40" });
    const body = await fetchJson(`${KALSHI_INTEGRATION}/api/integrations/kalshi-live/markets/trades?${params}`);
    const rows = normalizeKalshiLiveTrades(body?.trades).slice(0, 40);
    return { source: "lychee:kalshi-live/trades", marketId: kalshiLive.ticker, rows, window: "latest 40 trades" };
  });
  await pull("kalshiBook", async () => {
    const body = await fetchJson(`${KALSHI_INTEGRATION}/api/integrations/kalshi-live/markets/orderbook?ticker=${encodeURIComponent(kalshiLive.ticker)}&depth=12`);
    const rows = normalizeKalshiLiveOrderbook(kalshiLive.ticker, body?.orderbook_fp || body?.orderbook).slice(0, 24);
    return { source: "lychee:kalshi-live/orderbook", marketId: kalshiLive.ticker, rows, window: "depth 12" };
  });
  await pull("kalshiCandles", async () => {
    const markets = await fetchKalshiLiveCandlesticksBatchUpstream({
      marketTickers: [kalshiLive.ticker],
      start_ts: endTs - 7 * 24 * 3600,
      end_ts: endTs,
      period_interval: 60,
    });
    const rows = flattenKalshiLiveCandlestickGroups(markets).slice(-48);
    return { source: "lychee:kalshi-live/candlesticks", marketId: kalshiLive.ticker, rows, window: "last 7d, 60m, last 48 periods" };
  });
  await pull("kalshiEventCandles", async () => {
    const eventTickers = [kalshiLive.eventTicker, ...featuredList.map((row) => row.eventTicker)].filter(Boolean);
    let tickers = [];
    let eventTicker = "";
    for (const candidate of eventTickers) {
      const page = await fetchKalshiLiveMarketsPage({ eventTicker: candidate, status: "open", limit: 6 }, fetchJson);
      const found = (page.rows || []).map((row) => row.ticker).filter(Boolean).slice(0, 3);
      if (found.length >= 2) {
        tickers = found;
        eventTicker = candidate;
        break;
      }
    }
    if (tickers.length < 2) throw new Error("Need two event markets");
    const markets = await fetchKalshiLiveCandlesticksBatchUpstream({
      marketTickers: tickers,
      start_ts: endTs - 7 * 24 * 3600,
      end_ts: endTs,
      period_interval: 60,
    });
    const rows = flattenKalshiLiveCandlestickGroups(markets)
      .filter((row) => tickers.includes(row.market_ticker))
      .slice(-36);
    return { source: "lychee:kalshi-live/candlesticks", marketId: eventTicker, rows, window: "last 7d, 60m, 3 markets" };
  });
  await pull("kalshiLeaderboard", async () => {
    const metricName = normalizeKalshiLiveLeaderboardMetric("projected_pnl");
    const timePeriod = normalizeKalshiLiveLeaderboardTimePeriod("all_time");
    const limit = normalizeKalshiLiveLeaderboardLimit(8);
    const params = new URLSearchParams({ metric_name: metricName, time_period: timePeriod, limit: String(limit) });
    const body = await fetchJson(`${KALSHI_INTEGRATION}/api/integrations/kalshi-live/social/leaderboard?${params}`);
    const rankList = body?.rank_list || body?.leaderboard || body?.rankings || (Array.isArray(body) ? body : []);
    const rows = projectKalshiLiveLeaderboardRows(rankList, undefined, { metricName, timePeriod }).slice(0, 8);
    return { source: "lychee:kalshi-live/social/leaderboard", marketId: "", rows, window: "all-time top 8" };
  });
  await pull("polyMarket", async () => ({
    source: polyList.source,
    marketId: polyPick.condition_id,
    rows: polyList.rows || [],
  }));
  await pull("polyEvents", async () => {
    const page = await fetchPolymarketGammaList(
      "listEvents",
      { limit: 6, active: true, closed: false, order: "volume24hr", ascending: false },
      fetchJson,
    );
    return { source: page.source, marketId: String(page.rows?.[0]?.id || ""), rows: page.rows || [], window: "current open events, top 6 by 24h volume" };
  });
  await pull("polyTrades", async () => {
    const result = await getPolymarketTradesPreview(polyPick.condition_id, { limit: 40 });
    return { source: result.source || "lychee:polymarket-data-api-v2/trades", marketId: polyPick.condition_id, rows: result.rows || [], window: "latest 40 trades" };
  });
  await pull("polyTradesMany", async () => {
    const markets = polyActive.filter((row) => row.condition_id).slice(0, 3);
    const rows = [];
    for (const market of markets) {
      const result = await getPolymarketTradesPreview(market.condition_id, { limit: 8 });
      for (const row of result.rows || []) rows.push({ ...row, market_title: market.title });
    }
    return { source: "lychee:polymarket-data-api-v2/trades", marketId: markets.map((row) => row.condition_id).join(","), rows, window: "latest 8 trades from 3 markets" };
  });
  await pull("polyPrices", async () => {
    const result = await getPolymarketPrices(polyPick.condition_id, { limit: 40, interval: "1d" });
    const times = (result.rows || []).map((row) => Number(row.t)).filter(Number.isFinite);
    const span = times.length ? Math.max(...times) - Math.min(...times) : 0;
    const windowLabel = span > 0 && span < 6 * 3600 ? "recent price points, last 40 per token" : "price history, last 40 points per token";
    return { source: result.source, marketId: polyPick.condition_id, rows: result.rows || [], market: result.market, window: windowLabel };
  });
  await pull("polyBook", async () => {
    const result = await getPolymarketOrderbook(polyPick.condition_id);
    return { source: result.source, marketId: polyPick.condition_id, rows: result.rows || [], market: result.market, window: "top 25 levels per side" };
  });
  await pull("polyHolders", async () => {
    const result = await getPolymarketHolders(polyPick.condition_id, { limit: 100, includePnl: true });
    return {
      source: result.source,
      marketId: polyPick.condition_id,
      rows: result.rows || [],
      window: "top 100 holders per side with P&L fields when reported",
      yesCount: result.yes_count,
      noCount: result.no_count,
    };
  });
  await pull("polyOi", async () => {
    const result = await getPolymarketOpenInterest(polyPick.condition_id);
    return { source: result.source, marketId: polyPick.condition_id, rows: result.rows || [] };
  });

  const polyOutcomes = Array.isArray(polyMapped.outcomes) ? polyMapped.outcomes.map(String) : ["Yes", "No"];
  const polyPrices = Array.isArray(polyMapped.outcome_prices) ? polyMapped.outcome_prices.map(num) : [null, null];
  const tokenIds = Array.isArray(polyMapped.clob_token_ids) ? polyMapped.clob_token_ids.map(String) : [];

  const kalshiSummary = {
    venue: "kalshi",
    ticker: kalshiLive.ticker,
    title: kalshiLive.title,
    question: kalshiLive.title,
    price: num(kalshiLive.lastPriceDollars) ?? num(kalshiLive.bestBid),
    lastPrice: num(kalshiLive.lastPriceDollars),
    bestBid: num(kalshiLive.bestBid),
    bestAsk: num(kalshiLive.bestAsk),
    volume: num(kalshiLive.volume),
    volume24h: num(kalshiLive.volume24h),
    liquidity: num(kalshiLive.liquidity),
    openInterest: num(kalshiLive.openInterest),
    volumeUnit: "contracts",
    liquidityUnit: num(kalshiLive.liquidity) != null ? "usd" : "",
    status: kalshiLive.status,
    outcomes: [kalshiLive.subtitle || "Yes", "No"],
    openMs: null,
    closeMs: Date.parse(kalshiLive.closeTime || "") || null,
  };

  const sheets = {};
  const assets = {};

  function useSnapshot(entryId, payload, extra = {}) {
    const plottedCount = extra.plottedCount ?? (Array.isArray(payload?.records) ? Math.min(payload.records.length, 80) : extra.plottedCount ?? 0);
    const config = viewConfig(entryId, extra.view || "", extra.provenance, plottedCount, extra.config || {});
    assets[entryId] = {
      kind: "snapshot",
      snapshotHash: hashOf(payload),
      config,
      configHash: hashOf(config),
      approved: false,
      ...extra,
      plottedCount,
    };
  }
  function useIllustrative(entryId, reason) {
    assets[entryId] = { kind: "illustrative", reason, approved: false };
  }

  if (pulls.kalshiCandles?.ok && pulls.kalshiCandles.rows.length) {
    sheets.candles = sheet({
      id: "snap-kalshi-candles",
      title: `Candlesticks · ${kalshiLive.ticker}`,
      table: "candlesticks",
      integrationId: "kalshi",
      ids: ["market_ticker", "end_period_ts", "price_open_dollars", "price_high_dollars", "price_low_dollars", "price_close_dollars", "price_previous_dollars", "volume_fp"],
      records: pulls.kalshiCandles.rows.map((row) => ({
        market_ticker: row.market_ticker,
        end_period_ts: row.end_period_ts,
        price_open_dollars: num(row.price_open_dollars),
        price_high_dollars: num(row.price_high_dollars),
        price_low_dollars: num(row.price_low_dollars),
        price_close_dollars: num(row.price_close_dollars),
        price_previous_dollars: num(row.price_previous_dollars),
        volume_fp: num(row.volume_fp),
      })),
    });
    useSnapshot("preset:candles", sheets.candles, {
      view: "candles",
      plottedCount: sheets.candles.records.length,
      provenance: provenance({
        source: pulls.kalshiCandles.source,
        marketId: kalshiLive.ticker,
        window: pulls.kalshiCandles.window,
        units: "probability, contracts",
        coverage: `${sheets.candles.records.length} hourly candles`,
      }),
    });
  }

  if (pulls.kalshiEventCandles?.ok && pulls.kalshiEventCandles.rows.length) {
    sheets["candles:event"] = sheet({
      id: "snap-kalshi-event-candles",
      title: "Event prices",
      table: "event_candlesticks",
      integrationId: "kalshi",
      ids: ["market_ticker", "end_period_ts", "price_close_dollars", "price_open_dollars"],
      records: pulls.kalshiEventCandles.rows.map((row) => ({
        market_ticker: row.market_ticker,
        end_period_ts: row.end_period_ts,
        price_close_dollars: candleClose(row),
        price_open_dollars: num(row.price_open_dollars) ?? candleClose(row),
      })),
    });
    useSnapshot("preset:candles:event", sheets["candles:event"], {
      view: "event-lines",
      plottedCount: Math.min(sheets["candles:event"].records.length, 80),
      provenance: provenance({
        source: pulls.kalshiEventCandles.source,
        marketId: pulls.kalshiEventCandles.marketId,
        window: pulls.kalshiEventCandles.window,
        units: "probability",
        coverage: `${sheets["candles:event"].records.length} closes`,
      }),
    });
  }

  if (pulls.polyTrades?.ok && pulls.polyTrades.rows.length) {
    const records = pulls.polyTrades.rows.slice(0, 40).map((row) => ({
      condition_id: row.condition_id || polyPick.condition_id,
      outcome: row.outcome || "",
      token_id: row.token_id || "",
      timestamp: row.timestamp_unix ?? row.timestamp,
      price: num(row.price),
      size: num(row.size),
      side: row.side || "",
    }));
    sheets["trades:one"] = sheet({
      id: "snap-poly-trades",
      title: `Trades · ${polyMapped.title}`,
      table: "getTradesByMarket",
      integrationId: "polymarket",
      ids: ["condition_id", "outcome", "token_id", "timestamp", "price", "size", "side"],
      records,
    });
    const tradeProv = provenance({
      source: pulls.polyTrades.source,
      marketId: polyPick.condition_id,
      window: pulls.polyTrades.window,
      units: "probability, shares",
      coverage: `${records.length} trades`,
    });
    useSnapshot("preset:trades:one", sheets["trades:one"], { view: "trade-line", plottedCount: records.length, provenance: tradeProv, config: { outcome: "both", timeRange: "All" } });
    useSnapshot("saved:trade-price", sheets["trades:one"], { view: "trade-price", plottedCount: records.length, provenance: tradeProv, config: { outcome: "both", timeRange: "All" } });
  } else if (pulls.kalshiTrades?.ok && pulls.kalshiTrades.rows.length) {
    const records = pulls.kalshiTrades.rows.map((row) => ({
      ticker: row.ticker || kalshiLive.ticker,
      created_time: row.created_time,
      yes_price_dollars: num(row.yes_price_dollars),
      count_fp: num(row.count_fp),
      taker_outcome_side: row.taker_outcome_side || row.taker_side,
      condition_id: kalshiLive.ticker,
      timestamp: row.created_time,
      price: num(row.yes_price_dollars),
      size: num(row.count_fp),
      side: row.taker_outcome_side || row.taker_side,
      outcome: row.taker_outcome_side || "",
    }));
    sheets["trades:one"] = sheet({
      id: "snap-kalshi-trades",
      title: `Trades · ${kalshiLive.ticker}`,
      table: "trades",
      integrationId: "kalshi",
      ids: ["ticker", "created_time", "yes_price_dollars", "count_fp", "taker_outcome_side", "condition_id", "timestamp", "price", "size", "side", "outcome"],
      records,
    });
    const tradeProv = provenance({
      source: pulls.kalshiTrades.source,
      marketId: kalshiLive.ticker,
      window: pulls.kalshiTrades.window,
      units: "probability, contracts",
      coverage: `${records.length} trades`,
    });
    useSnapshot("preset:trades:one", sheets["trades:one"], { view: "trade-line", plottedCount: records.length, provenance: tradeProv });
    useSnapshot("saved:trade-price", sheets["trades:one"], { view: "trade-price", plottedCount: records.length, provenance: tradeProv });
  }

  if (pulls.polyTradesMany?.ok && pulls.polyTradesMany.rows.length) {
    sheets["trades:many"] = sheet({
      id: "snap-poly-trades-many",
      title: "Trades · active markets",
      table: "getTradesByMarket",
      integrationId: "polymarket",
      ids: ["condition_id", "outcome", "timestamp", "price", "size", "side", "market_title"],
      records: pulls.polyTradesMany.rows.map((row) => ({
        condition_id: row.condition_id,
        outcome: row.outcome || "",
        timestamp: row.timestamp_unix ?? row.timestamp,
        price: num(row.price),
        size: num(row.size),
        side: row.side || "",
        market_title: row.market_title || "",
      })),
    });
    useSnapshot("preset:trades:many", sheets["trades:many"], {
      view: "trade-volume",
      plottedCount: Math.min(sheets["trades:many"].records.length, 80),
      provenance: provenance({
        source: pulls.polyTradesMany.source,
        marketId: pulls.polyTradesMany.marketId,
        window: pulls.polyTradesMany.window,
        units: "probability, shares",
        coverage: `${sheets["trades:many"].records.length} trades`,
      }),
    });
  }

  if (pulls.kalshiBook?.ok && pulls.kalshiBook.rows.length) {
    sheets.orderbook = sheet({
      id: "snap-kalshi-book",
      title: `Orderbook(s) · ${kalshiLive.ticker}`,
      table: "orderbook",
      integrationId: "kalshi",
      ids: ["ticker", "side", "price_dollars", "quantity_fp", "price", "size"],
      records: pulls.kalshiBook.rows.map((row) => ({
        ticker: row.ticker,
        side: row.side,
        price_dollars: num(row.price_dollars),
        quantity_fp: num(row.quantity_fp),
        price: num(row.price_dollars),
        size: num(row.quantity_fp),
      })),
      extra: { pull: { marketTitle: kalshiLive.title, side: "Yes" } },
    });
    const bookProv = provenance({
      source: pulls.kalshiBook.source,
      marketId: kalshiLive.ticker,
      window: pulls.kalshiBook.window,
      units: "probability, contracts",
      coverage: `${sheets.orderbook.records.length} levels`,
    });
    useSnapshot("preset:orderbook", sheets.orderbook, { view: "order-book", plottedCount: sheets.orderbook.records.length, provenance: bookProv });
    useSnapshot("saved:depth", sheets.orderbook, { view: "depth", plottedCount: sheets.orderbook.records.length, provenance: bookProv });
  }

  if (pulls.polyPrices?.ok && pulls.polyPrices.rows.length) {
    const tokenOutcome = new Map(tokenIds.map((id, index) => [id, polyOutcomes[index] || (index ? "No" : "Yes")]));
    const priceRecords = pulls.polyPrices.rows.map((row) => ({
      token_id: row.token_id,
      outcome: tokenOutcome.get(String(row.token_id)) || "",
      t: row.t,
      p: num(row.p),
    }));
    sheets.price_history = sheet({
      id: "snap-poly-prices",
      title: `Price · ${polyMapped.title}`,
      table: "getBatchPricesHistory",
      integrationId: "polymarket",
      ids: ["token_id", "outcome", "t", "p"],
      records: priceRecords,
    });
    const firstToken = tokenIds[0];
    sheets["price_history:token"] = sheet({
      id: "snap-poly-price-token",
      title: `Outcome price · ${polyOutcomes[0] || "Yes"}`,
      table: "getTokenPriceHistory",
      integrationId: "polymarket",
      ids: ["token_id", "outcome", "timestamp", "price"],
      records: priceRecords
        .filter((row) => !firstToken || row.token_id === firstToken)
        .map((row) => ({ token_id: row.token_id, outcome: row.outcome, timestamp: row.t, price: row.p })),
    });
    const priceProv = provenance({
      source: pulls.polyPrices.source,
      marketId: polyPick.condition_id,
      window: pulls.polyPrices.window,
      units: "probability",
      coverage: `${priceRecords.length} price points`,
    });
    useSnapshot("preset:price_history", sheets.price_history, { view: "price", plottedCount: Math.min(priceRecords.length, 80), provenance: priceProv });
    useSnapshot("preset:price_history:token", sheets["price_history:token"], {
      view: "price",
      plottedCount: Math.min(sheets["price_history:token"].records.length, 80),
      provenance: priceProv,
      config: { outcome: polyOutcomes[0] || "Yes" },
    });
  }

  const gammaBid = num(polyRaw.bestBid);
  const gammaAsk = num(polyRaw.bestAsk);
  if (pulls.polyBook?.ok && pulls.polyBook.rows.length) {
    const yesRows = pulls.polyBook.rows.filter((row) => row.outcome === "YES" || row.outcome === "Yes");
    const bookBid = bestLevel(yesRows, "bid", "max");
    const bookAsk = bestLevel(yesRows, "ask", "min");
    const bid = gammaBid != null ? { price: gammaBid, token_id: yesRows[0]?.token_id } : bookBid;
    const ask = gammaAsk != null ? { price: gammaAsk, token_id: yesRows[0]?.token_id } : bookAsk;
    const spread = bid && ask && ask.price >= bid.price ? Math.round((ask.price - bid.price) * 10000) / 10000 : null;
    if (bid || ask) {
      sheets["quote:market"] = sheet({
        id: "snap-poly-quote-market",
        title: "Market price",
        table: "getMarketPrices",
        integrationId: "polymarket",
        ids: ["token_id", "market_title", "outcome", "buy_price", "sell_price"],
        records: [
          {
            token_id: yesRows[0]?.token_id || tokenIds[0] || "",
            market_title: polyMapped.title,
            outcome: polyOutcomes[0] || "Yes",
            buy_price: num(bid?.price),
            sell_price: num(ask?.price),
          },
        ],
      });
      sheets.quote = sheet({
        id: "snap-poly-quote",
        title: "Bid / ask",
        table: "gallery-quote",
        integrationId: "polymarket",
        ids: ["market_title", "bid", "ask"],
        records: [{ market_title: polyMapped.title, bid: num(bid?.price), ask: num(ask?.price) }],
        extra: {
          dataset: {
            datasetType: "quote",
            sourceTable: "gallery-quote",
            shape: "snapshot",
            fields: { label: "market_title", bid: "bid", ask: "ask", value: "bid" },
            seriesKeys: [],
            required: ["bid"],
          },
        },
      });
      const quoteProv = provenance({
        source: gammaBid != null || gammaAsk != null ? "lychee:polymarket-gamma/markets" : pulls.polyBook.source,
        marketId: polyPick.condition_id,
        window: "Yes bid and ask from the Gamma market snapshot",
        units: "probability",
        coverage: "one outcome",
      });
      useSnapshot("preset:quote:market", sheets["quote:market"], { view: "stat-cards", plottedCount: 1, provenance: quoteProv });
      useSnapshot("preset:quote", sheets.quote, { view: "quote", plottedCount: 1, provenance: quoteProv });
      useSnapshot("saved:quote-table", sheets.quote, { view: "quote-table", plottedCount: 1, provenance: quoteProv });
    }
    if (bid && ask) {
      const mid = (Number(bid.price) + Number(ask.price)) / 2;
      sheets["quote:midpoint"] = sheet({
        id: "snap-poly-mid",
        title: "Midpoint",
        table: "getMidpointPrices",
        integrationId: "polymarket",
        ids: ["token_id", "market_title", "outcome", "midpoint_price"],
        records: [{ token_id: yesRows[0]?.token_id || tokenIds[0] || "", market_title: polyMapped.title, outcome: polyOutcomes[0] || "Yes", midpoint_price: mid }],
      });
      useSnapshot("preset:quote:midpoint", sheets["quote:midpoint"], {
        view: "stat-cards",
        plottedCount: 1,
        provenance: provenance({
          source: gammaBid != null || gammaAsk != null ? "lychee:polymarket-gamma/markets" : pulls.polyBook.source,
          marketId: polyPick.condition_id,
          window: "midpoint of Gamma Yes bid and ask",
          units: "probability",
          coverage: "one outcome",
        }),
      });
    }
    if (spread != null) {
      sheets.spread = sheet({
        id: "snap-poly-spread",
        title: "Spread",
        table: "getSpreads",
        integrationId: "polymarket",
        ids: ["token_id", "market_title", "outcome", "spread"],
        records: [{ token_id: yesRows[0]?.token_id || tokenIds[0] || "", market_title: polyMapped.title, outcome: polyOutcomes[0] || "Yes", spread }],
      });
      useSnapshot("preset:spread", sheets.spread, {
        view: "quote",
        plottedCount: 1,
        provenance: provenance({
          source: gammaBid != null || gammaAsk != null ? "lychee:polymarket-gamma/markets" : pulls.polyBook.source,
          marketId: polyPick.condition_id,
          window: "spread from Gamma Yes bid and ask",
          units: "probability",
          coverage: "one outcome",
        }),
      });
    }
  }

  if (pulls.polyTrades?.ok && pulls.polyTrades.rows.length) {
    const last = pulls.polyTrades.rows[0];
    sheets["quote:trade"] = sheet({
      id: "snap-poly-last-trade",
      title: "Last traded price",
      table: "getLastTradePrices",
      integrationId: "polymarket",
      ids: ["token_id", "market_title", "outcome", "last_trade_price", "last_trade_side"],
      records: [
        {
          token_id: last.token_id || tokenIds[0] || "",
          market_title: polyMapped.title,
          outcome: last.outcome || polyOutcomes[0] || "Yes",
          last_trade_price: num(last.price),
          last_trade_side: last.side || "",
        },
      ],
    });
    useSnapshot("preset:quote:trade", sheets["quote:trade"], {
      view: "stat-cards",
      plottedCount: 1,
      provenance: provenance({
        source: pulls.polyTrades.source,
        marketId: polyPick.condition_id,
        window: "latest trade",
        units: "probability",
        coverage: "one trade",
      }),
    });
  }

  const marketRows = (pulls.polyMarket?.rows || []).slice(0, 6).map((row) => ({
    conditionId: row.conditionId || row.condition_id,
    question: row.question || row.title,
    volume24hr: num(row.volume24hr),
    volume: num(row.volumeNum ?? row.volume),
    closed: Boolean(row.closed),
  }));
  if (marketRows.length) {
    sheets.markets = sheet({
      id: "snap-poly-markets",
      title: "Markets",
      table: "getMarkets",
      integrationId: "polymarket",
      ids: ["conditionId", "question", "volume24hr", "volume", "closed"],
      records: marketRows,
    });
    sheets["markets:one"] = { ...sheets.markets, id: "snap-poly-market-one", records: marketRows.slice(0, 1) };
    const marketProv = provenance({
      source: pulls.polyMarket.source,
      marketId: polyPick.condition_id,
      window: "current open markets, top 6 by 24h volume",
      units: "USDC",
      coverage: `${marketRows.length} markets`,
    });
    useSnapshot("preset:markets", sheets.markets, { view: "treemap", plottedCount: marketRows.length, provenance: marketProv });
    useSnapshot("preset:markets:one", sheets["markets:one"], { view: "overview", plottedCount: 1, provenance: marketProv });
    useSnapshot("rich-table-markets", sheets.markets, { view: "visual-table", plottedCount: marketRows.length, provenance: marketProv });
  }

  const eventRows = (pulls.polyEvents?.rows || []).slice(0, 6).map((row) => ({
    id: row.id,
    title: row.title,
    volume24hr: num(row.volume24hr),
    closed: Boolean(row.closed),
  }));
  if (eventRows.length) {
    sheets.events = sheet({
      id: "snap-poly-events",
      title: "Events",
      table: "getEvents",
      integrationId: "polymarket",
      ids: ["id", "title", "volume24hr", "closed"],
      records: eventRows,
    });
    sheets["events:one"] = { ...sheets.events, id: "snap-poly-event-one", records: eventRows.slice(0, 1) };
    const eventProv = provenance({
      source: pulls.polyEvents.source,
      marketId: String(eventRows[0]?.id || ""),
      window: pulls.polyEvents.window,
      units: "USDC",
      coverage: `${eventRows.length} events`,
    });
    useSnapshot("preset:events", sheets.events, { view: "bars", plottedCount: eventRows.length, provenance: eventProv });
    useSnapshot("preset:events:one", sheets["events:one"], { view: "overview", plottedCount: 1, provenance: eventProv });
  }

  if (pulls.polyHolders?.ok && pulls.polyHolders.rows.length) {
    sheets.holders = sheet({
      id: "snap-poly-holders",
      title: `Holders · ${polyMapped.title}`,
      table: "getHoldersByMarkets",
      integrationId: "polymarket",
      ids: ["market_title", "name", "amount", "proxy_wallet", "outcome"],
      records: pulls.polyHolders.rows.slice(0, 24).map((row) => ({
        market_title: polyMapped.title,
        name: row.name || row.pseudonym || "",
        amount: num(row.amount),
        proxy_wallet: row.proxy_wallet,
        outcome: row.outcome || "",
      })),
    });
    useSnapshot("preset:holders", sheets.holders, {
      view: "bars",
      plottedCount: Math.min(sheets.holders.records.length, 80),
      provenance: provenance({
        source: pulls.polyHolders.source,
        marketId: polyPick.condition_id,
        window: pulls.polyHolders.window,
        units: "shares",
        coverage: `${sheets.holders.records.length} holders shown from a sampled page; outstanding supply unavailable`,
        completeness: "sampled",
      }),
    });
  }

  if (pulls.polyOi?.ok && pulls.polyOi.rows.length) {
    sheets.open_interest = sheet({
      id: "snap-poly-oi",
      title: "Open interest",
      table: "getOpenInterestCompose",
      integrationId: "polymarket",
      ids: ["condition_id", "value"],
      records: pulls.polyOi.rows.slice(0, 1).map((row) => ({
        condition_id: row.condition_id || polyPick.condition_id,
        value: num(row.value),
      })),
    });
    useSnapshot("preset:open_interest", sheets.open_interest, {
      view: "metric",
      plottedCount: 1,
      provenance: provenance({
        source: pulls.polyOi.source,
        marketId: polyPick.condition_id,
        window: "current snapshot",
        units: "USDC",
        coverage: "one market",
      }),
    });
    useSnapshot("saved:spec", sheets.open_interest, {
      view: "spec",
      plottedCount: 1,
      provenance: assets["preset:open_interest"].provenance,
    });
  }

  if (pulls.kalshiLeaderboard?.ok && pulls.kalshiLeaderboard.rows.length) {
    sheets.leaderboard = sheet({
      id: "snap-kalshi-leaderboard",
      title: "Leaderboard",
      table: "leaderboard",
      integrationId: "kalshi",
      ids: ["nickname", "social_id", "value", "rank", "metric_name", "time_period"],
      records: pulls.kalshiLeaderboard.rows,
    });
    useSnapshot("preset:leaderboard", sheets.leaderboard, {
      view: "visual-table",
      plottedCount: sheets.leaderboard.records.length,
      provenance: provenance({
        source: pulls.kalshiLeaderboard.source,
        marketId: "",
        window: pulls.kalshiLeaderboard.window,
        units: "USD",
        coverage: `${sheets.leaderboard.records.length} traders`,
      }),
    });
    useSnapshot("visual-table-leaderboard", sheets.leaderboard, {
      view: "visual-table",
      plottedCount: sheets.leaderboard.records.length,
      provenance: assets["preset:leaderboard"].provenance,
    });
  }

  sheets["data-sheet"] = {
    id: "snap-data-sheet",
    type: "sheet",
    title: "Data sheet",
    columns: [
      { id: "market", title: "Market" },
      { id: "venue", title: "Venue" },
      { id: "price", title: "Price" },
      { id: "volume", title: "Volume" },
      { id: "volumeUnit", title: "Volume unit" },
    ],
    records: [
      { market: kalshiLive.title, venue: "Kalshi", price: kalshiSummary.price, volume: kalshiSummary.volume, volumeUnit: "contracts" },
      { market: polyMapped.title, venue: "Polymarket", price: polyPrices[0], volume: num(polyRaw.volumeNum ?? polyRaw.volume ?? polyMapped.volume), volumeUnit: "USDC" },
    ],
    rowCount: 8,
  };
  useSnapshot("data-sheet", sheets["data-sheet"], {
    view: "table",
    plottedCount: 2,
    provenance: provenance({
      source: "lychee:kalshi-live/markets + lychee:polymarket-gamma/markets",
      marketId: `${kalshiLive.ticker},${polyPick.condition_id}`,
      window: "current snapshot",
      units: "Kalshi contracts, Polymarket USDC",
      coverage: "two markets",
    }),
  });

  const holderPanelSides = pulls.polyHolders?.ok ? holderPanelRows(pulls.polyHolders.rows, polyOutcomes, polyPrices) : null;

  const illustrative = {
    "saved:liveline": "Price streams have no one-shot snapshot.",
    "preset:tick_size": "Tick size is not returned by the bounded order-book pull used here.",
    "preset:series:one": "Polymarket series list is not in the committed one-shot helpers used by this refresh.",
    "preset:series:list": "Polymarket series list is not in the committed one-shot helpers used by this refresh.",
    "preset:series": "Polymarket series overview is not in the committed one-shot helpers used by this refresh.",
    "preset:biggest_wins": "Biggest wins is not in the bounded refresh set.",
    "preset:positions_open": "Trader positions need a wallet pull outside this bounded refresh.",
    "preset:positions_closed": "Closed positions need a wallet pull outside this bounded refresh.",
    "preset:trader_positions": "Trader portfolio needs a wallet pull outside this bounded refresh.",
    "preset:trader_pnl": "Trader PnL series needs a wallet pull outside this bounded refresh.",
    "preset:trader_activity": "Trader activity needs a wallet pull outside this bounded refresh.",
    "rich-table-activity": "Trader activity needs a wallet pull outside this bounded refresh.",
    "saved:activity-stack": "Trader activity needs a wallet pull outside this bounded refresh.",
    "preset:holder_trades": "Holder trades need a wallet-market pull outside this bounded refresh.",
    "saved:scatter": "Holder trades need a wallet-market pull outside this bounded refresh.",
    "holder-scores": "Skill scores need finished-market history that this refresh does not pull.",
  };
  for (const [id, reason] of Object.entries(illustrative)) {
    if (!assets[id]) useIllustrative(id, reason);
  }

  useSnapshot("market-summary", kalshiSummary, {
    view: "market-summary",
    plottedCount: 2,
    provenance: provenance({
      source: "lychee:kalshi-live/markets",
      marketId: kalshiLive.ticker,
      window: "current snapshot",
      units: "contracts, probability",
      coverage: "one Kalshi market and one Polymarket market",
    }),
  });
  useSnapshot(
    "market-summary-poly",
    {
      venue: "polymarket",
      title: polyMapped.title,
      conditionId: polyPick.condition_id,
    },
    {
      view: "market-summary",
      plottedCount: 1,
      provenance: provenance({
        source: "lychee:polymarket-gamma/markets",
        marketId: polyPick.condition_id,
        window: "current snapshot",
        units: "USDC, probability",
        coverage: "one Polymarket market",
      }),
    },
  );

  if (holderPanelSides) {
    const holderProv = provenance({
      source: pulls.polyHolders.source,
      marketId: polyPick.condition_id,
      window: pulls.polyHolders.window,
      units: "shares",
      coverage: "sampled holder page; outstanding supply unavailable",
      completeness: "sampled",
    });
    for (const id of ["holder-heatmap", "holder-table"]) {
      const named = id === "holder-heatmap" ? 60 : holderPanelSides[0]?.rows.length;
      useSnapshot(id, holderPanelSides, {
        view: id,
        plottedCount: holderPanelSides.reduce((sum, side) => sum + side.rows.length, 0),
        provenance: provenance({
          source: pulls.polyHolders.source,
          marketId: polyPick.condition_id,
          window: id === "holder-heatmap"
            ? `heatmap names ${named} holders per side from a sampled page of 100`
            : "holders table shows the stored sampled rows from a page of 100 per side",
          units: "shares",
          coverage: "sampled holder page; outstanding supply unavailable",
          completeness: "sampled",
        }),
      });
    }
    if (holderPanelSides.every((side) => side.pnlAvailable)) {
      useSnapshot("holder-supply", holderPanelSides, {
        view: "holder-supply",
        plottedCount: holderPanelSides.reduce((sum, side) => sum + side.rows.length, 0),
        provenance: holderProv,
      });
    } else {
      useIllustrative("holder-supply", "Sampled holders did not include unrealized P&L, so supply profit and loss stay illustrative.");
    }
    if (holderPanelSides.every((side) => side.entryAvailable)) {
      useSnapshot("holder-entry", holderPanelSides, {
        view: "holder-entry",
        plottedCount: holderPanelSides.reduce((sum, side) => sum + side.rows.length, 0),
        provenance: holderProv,
      });
    } else {
      useIllustrative("holder-entry", "Entry prices were missing for some sampled holders, so the entry histogram stays illustrative.");
    }
  }

  const polySummary = {
    venue: "polymarket",
    title: polyMapped.title,
    question: polyMapped.title,
    conditionId: polyPick.condition_id,
    slug: polyMapped.slug,
    price: polyPrices[0],
    lastPrice: polyPrices[0],
    bestBid: num(polyRaw.bestBid),
    bestAsk: num(polyRaw.bestAsk),
    volume: num(polyRaw.volumeNum ?? polyRaw.volume ?? polyMapped.volume),
    volume24h: num(polyRaw.volume24hr ?? polyMapped.volume_24h),
    liquidity: num(polyRaw.liquidityNum ?? polyRaw.liquidity ?? polyMapped.liquidity),
    volumeUnit: "usd",
    liquidityUnit: "usd",
    outcomes: polyOutcomes,
    prices: polyPrices,
    status: polyMapped.closed ? "closed" : "open",
  };

  const cache = {
    generatedAt: pulledAt,
    snapshotHash: "",
    notes,
    markets: { kalshi: kalshiSummary, polymarket: polySummary },
    sheets,
    holderSides: holderPanelSides,
    holderOutcomes: polyOutcomes,
    assets,
    pulls: Object.fromEntries(
      Object.entries(pulls).map(([key, value]) => [key, { ok: value.ok, source: value.source || "", error: value.error || "", rows: value.rows?.length || 0 }]),
    ),
  };
  cache.snapshotHash = hashOf({ generatedAt: cache.generatedAt, assets: cache.assets, markets: cache.markets });

  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, "snapshots.json"), `${JSON.stringify(cache, null, 2)}\n`);
  console.log(
    JSON.stringify(
      {
        generatedAt: cache.generatedAt,
        snapshotHash: cache.snapshotHash,
        notes,
        pulls: cache.pulls,
        kalshi: kalshiLive.ticker,
        poly: polyPick.condition_id,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
