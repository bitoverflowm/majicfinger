#!/usr/bin/env node
/**
 * Manually refresh gallery snapshots. Bounded one-shot pulls through the same
 * public endpoints Lychee's Kalshi Live and Polymarket integrations already use.
 * The gallery page never calls this.
 */
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "src/lib/visualizations/gallery-cache");
const KALSHI = "https://api.elections.kalshi.com/trade-api/v2";
const KALSHI_SOCIAL = "https://api.elections.kalshi.com/v1";
const GAMMA = "https://gamma-api.polymarket.com";
const DATA = "https://data-api.polymarket.com";

async function getJson(url) {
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
    ...partial,
  };
}

function columns(ids) {
  return ids.map((id) => ({ id, title: id }));
}

function sheet({ id, title, table, integrationId, ids, records, extra = {} }) {
  return { id, type: "sheet", title, table, integrationId, columns: columns(ids), records, ...extra };
}

function pickKalshiMarket(events) {
  const markets = [];
  for (const event of events || []) {
    for (const market of event.markets || []) {
      markets.push({ ...market, eventTitle: event.title, eventTicker: event.event_ticker });
    }
  }
  markets.sort((a, b) => (num(b.volume_fp) || 0) - (num(a.volume_fp) || 0));
  return markets[0] || null;
}

function flattenOrderbook(ticker, book) {
  const src = book?.orderbook_fp || book?.orderbook || book || {};
  const rows = [];
  for (const [side, key] of [
    ["yes", "yes_dollars"],
    ["no", "no_dollars"],
  ]) {
    for (const level of src[key] || src[side] || []) {
      if (!Array.isArray(level) || level.length < 2) continue;
      rows.push({
        ticker,
        side,
        price_dollars: num(level[0]),
        quantity_fp: num(level[1]),
        price: num(level[0]),
        size: num(level[1]),
      });
    }
  }
  return rows.slice(0, 24);
}

function holderSides(rows, outcomes, prices) {
  return [0, 1].map((index) => {
    const sideRows = rows
      .filter((row) => Number(row.outcome_index) === index)
      .sort((a, b) => (b.amount || 0) - (a.amount || 0))
      .slice(0, 8)
      .map((row, rank) => {
        const price = prices[index];
        const amount = num(row.amount) || 0;
        return {
          wallet: String(row.proxy_wallet || "").toLowerCase(),
          name: String(row.name || row.pseudonym || row.proxy_wallet || "Holder"),
          amount,
          avgPrice: null,
          price,
          value: price != null ? amount * price : null,
          realized: 0,
          unrealized: null,
          total: null,
          rank: rank + 1,
        };
      });
    return {
      outcome: outcomes[index] || (index ? "No" : "Yes"),
      count: sideRows.length,
      shares: sideRows.reduce((sum, row) => sum + row.amount, 0),
      capped: true,
      rows: sideRows,
    };
  });
}

async function main() {
  const pulledAt = new Date().toISOString();
  const notes = [];
  const eventsBody = await getJson(`${KALSHI}/events?limit=8&status=open&with_nested_markets=true`);
  const kalshiMarket = pickKalshiMarket(eventsBody.events);
  if (!kalshiMarket?.ticker) throw new Error("No open Kalshi market with nested markets.");

  const polyMarkets = await getJson(`${GAMMA}/markets?limit=8&active=true&closed=false&order=volume24hr&ascending=false`);
  const polyMarket = (Array.isArray(polyMarkets) ? polyMarkets : []).find((row) => row?.conditionId) || polyMarkets?.[0];
  if (!polyMarket?.conditionId) throw new Error("No open Polymarket market.");

  const polyEvents = await getJson(`${GAMMA}/events?limit=6&active=true&closed=false&order=volume24hr&ascending=false`);
  const endTs = Math.floor(Date.now() / 1000);
  const startTs = endTs - 24 * 3600;

  const pulls = {};
  async function pull(name, fn) {
    try {
      pulls[name] = { ok: true, ...(await fn()) };
    } catch (err) {
      pulls[name] = { ok: false, error: String(err.message || err) };
      notes.push(`${name}: ${err.message || err}`);
    }
  }

  await pull("kalshiMarket", async () => ({
    source: "lychee:kalshi-live/markets/get",
    marketId: kalshiMarket.ticker,
    rows: [kalshiMarket],
  }));
  await pull("kalshiTrades", async () => {
    const body = await getJson(`${KALSHI}/markets/trades?ticker=${encodeURIComponent(kalshiMarket.ticker)}&limit=40`);
    return { source: "lychee:kalshi-live/trades", marketId: kalshiMarket.ticker, rows: body.trades || [], window: "latest 40 trades" };
  });
  await pull("kalshiBook", async () => {
    const body = await getJson(`${KALSHI}/markets/${encodeURIComponent(kalshiMarket.ticker)}/orderbook?depth=8`);
    return { source: "lychee:kalshi-live/orderbook", marketId: kalshiMarket.ticker, rows: flattenOrderbook(kalshiMarket.ticker, body), window: "depth 8" };
  });
  await pull("kalshiCandles", async () => {
    const params = new URLSearchParams({
      market_tickers: kalshiMarket.ticker,
      start_ts: String(startTs),
      end_ts: String(endTs),
      period_interval: "60",
    });
    const body = await getJson(`${KALSHI}/markets/candlesticks?${params}`);
    const markets = Array.isArray(body?.markets) ? body.markets : [];
    const rows = markets.flatMap((market) =>
      (market.candlesticks || []).map((candle) => ({ market_ticker: market.market_ticker || kalshiMarket.ticker, ...candle })),
    );
    return { source: "lychee:kalshi-live/candlesticks", marketId: kalshiMarket.ticker, rows: rows.slice(-24), window: "last 24h, 60m" };
  });
  await pull("kalshiEventCandles", async () => {
    const event = (eventsBody.events || []).find((row) => (row.markets || []).length > 1) || eventsBody.events?.[0];
    const tickers = (event?.markets || []).slice(0, 3).map((row) => row.ticker).filter(Boolean);
    if (tickers.length < 2) throw new Error("Need two event markets");
    const params = new URLSearchParams({
      market_tickers: tickers.join(","),
      start_ts: String(startTs),
      end_ts: String(endTs),
      period_interval: "60",
    });
    const body = await getJson(`${KALSHI}/markets/candlesticks?${params}`);
    const markets = Array.isArray(body?.markets) ? body.markets : [];
    const rows = markets.flatMap((market) =>
      (market.candlesticks || []).slice(-12).map((candle) => ({ market_ticker: market.market_ticker, ...candle })),
    );
    return { source: "lychee:kalshi-live/candlesticks", marketId: event.event_ticker, rows, window: "last 24h, 60m, 3 markets" };
  });
  await pull("kalshiLeaderboard", async () => {
    const body = await getJson(`${KALSHI_SOCIAL}/social/leaderboard?metric_name=projected_pnl&time_period=all_time&limit=8`);
    return { source: "lychee:kalshi-live/social/leaderboard", marketId: "", rows: body.rank_list || body.leaderboard || body.rankings || (Array.isArray(body) ? body : []), window: "all-time top 8" };
  });
  await pull("polyMarket", async () => ({
    source: "lychee:polymarket-gamma/markets",
    marketId: polyMarket.conditionId,
    rows: [polyMarket],
  }));
  await pull("polyHolders", async () => {
    const body = await getJson(`${DATA}/v2/holders?condition=${encodeURIComponent(polyMarket.conditionId)}&limit=8&min_balance=1`);
    const { flattenPolymarketHoldersV2 } = await import("../src/lib/mcp/data/holdersFlatten.js");
    return { source: "lychee:polymarket-data-api-v2/holders", marketId: polyMarket.conditionId, rows: flattenPolymarketHoldersV2(body, { conditionId: polyMarket.conditionId }), window: "top 8 per side" };
  });
  await pull("polyOi", async () => {
    const body = await getJson(`${DATA}/v2/oi?condition=${encodeURIComponent(polyMarket.conditionId)}`);
    const list = Array.isArray(body?.data) ? body.data : Array.isArray(body) ? body : [];
    return { source: "lychee:polymarket-data-api-v2/oi", marketId: polyMarket.conditionId, rows: list };
  });
  await pull("polyTrades", async () => {
    const body = await getJson(`${DATA}/trades?market=${encodeURIComponent(polyMarket.conditionId)}&limit=20`);
    return { source: "lychee:polymarket-data-api/trades", marketId: polyMarket.conditionId, rows: Array.isArray(body) ? body : body.trades || [] };
  });

  const polyOutcomes = (() => {
    try {
      const parsed = typeof polyMarket.outcomes === "string" ? JSON.parse(polyMarket.outcomes) : polyMarket.outcomes;
      return Array.isArray(parsed) ? parsed.map(String) : ["Yes", "No"];
    } catch {
      return ["Yes", "No"];
    }
  })();
  const polyPrices = (() => {
    try {
      const parsed = typeof polyMarket.outcomePrices === "string" ? JSON.parse(polyMarket.outcomePrices) : polyMarket.outcomePrices;
      return Array.isArray(parsed) ? parsed.map(num) : [num(polyMarket.lastTradePrice), null];
    } catch {
      return [null, null];
    }
  })();

  const kalshiSummary = {
    venue: "kalshi",
    ticker: kalshiMarket.ticker,
    title: kalshiMarket.title,
    question: kalshiMarket.title,
    price: num(kalshiMarket.last_price_dollars) ?? num(kalshiMarket.yes_bid_dollars),
    lastPrice: num(kalshiMarket.last_price_dollars),
    bestBid: num(kalshiMarket.yes_bid_dollars),
    bestAsk: num(kalshiMarket.yes_ask_dollars),
    volume: num(kalshiMarket.volume_fp),
    volume24h: num(kalshiMarket.volume_24h_fp),
    liquidity: num(kalshiMarket.liquidity_dollars),
    openInterest: num(kalshiMarket.open_interest_fp),
    volumeUnit: "contracts",
    liquidityUnit: num(kalshiMarket.liquidity_dollars) != null ? "usd" : "",
    status: kalshiMarket.status,
    outcomes: [kalshiMarket.yes_sub_title || "Yes", kalshiMarket.no_sub_title || "No"],
    openMs: Date.parse(kalshiMarket.open_time || "") || null,
    closeMs: Date.parse(kalshiMarket.close_time || "") || null,
  };

  const sheets = {};
  const assets = {};

  function useSnapshot(entryId, payload, extra = {}) {
    assets[entryId] = {
      kind: "snapshot",
      snapshotHash: hashOf(payload),
      ...extra,
    };
  }
  function useIllustrative(entryId, reason) {
    assets[entryId] = { kind: "illustrative", reason };
  }

  if (pulls.kalshiCandles?.ok && pulls.kalshiCandles.rows.length) {
    sheets.candles = sheet({
      id: "snap-kalshi-candles",
      title: `Candlesticks · ${kalshiMarket.ticker}`,
      table: "candlesticks",
      integrationId: "kalshi",
      ids: ["market_ticker", "end_period_ts", "price_open_dollars", "price_high_dollars", "price_low_dollars", "price_close_dollars", "volume_fp"],
      records: pulls.kalshiCandles.rows.map((row) => ({
        market_ticker: row.market_ticker,
        end_period_ts: row.end_period_ts,
        price_open_dollars: num(row.price?.open_dollars ?? row.price_open_dollars ?? row.open_dollars),
        price_high_dollars: num(row.price?.high_dollars ?? row.price_high_dollars ?? row.high_dollars),
        price_low_dollars: num(row.price?.low_dollars ?? row.price_low_dollars ?? row.low_dollars),
        price_close_dollars: num(row.price?.close_dollars ?? row.price_close_dollars ?? row.close_dollars),
        volume_fp: num(row.volume_fp ?? row.volume),
      })),
    });
    useSnapshot("preset:candles", sheets.candles, {
      provenance: provenance({
        source: pulls.kalshiCandles.source,
        marketId: kalshiMarket.ticker,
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
        price_close_dollars: num(row.price?.close_dollars ?? row.price_close_dollars ?? row.close_dollars),
        price_open_dollars: num(row.price?.open_dollars ?? row.price_open_dollars ?? row.open_dollars),
      })),
    });
    useSnapshot("preset:candles:event", sheets["candles:event"], {
      provenance: provenance({
        source: pulls.kalshiEventCandles.source,
        marketId: pulls.kalshiEventCandles.marketId,
        window: pulls.kalshiEventCandles.window,
        units: "probability",
        coverage: `${sheets["candles:event"].records.length} closes`,
      }),
    });
  }

  if (pulls.kalshiTrades?.ok && pulls.kalshiTrades.rows.length) {
    const records = pulls.kalshiTrades.rows.map((row) => ({
      ticker: row.ticker || kalshiMarket.ticker,
      created_time: row.created_time,
      yes_price_dollars: num(row.yes_price_dollars ?? row.yes_price),
      count_fp: num(row.count_fp ?? row.count),
      taker_outcome_side: row.taker_outcome_side || row.taker_side,
      condition_id: kalshiMarket.ticker,
      timestamp: row.created_time,
      price: num(row.yes_price_dollars ?? row.yes_price),
      size: num(row.count_fp ?? row.count),
      side: row.taker_outcome_side || row.taker_side,
      outcome: row.taker_outcome_side || "",
    }));
    sheets["trades:one"] = sheet({
      id: "snap-kalshi-trades",
      title: `Trades · ${kalshiMarket.ticker}`,
      table: "trades",
      integrationId: "kalshi",
      ids: ["ticker", "created_time", "yes_price_dollars", "count_fp", "taker_outcome_side", "condition_id", "timestamp", "price", "size", "side", "outcome"],
      records,
    });
    const tradeProv = provenance({
      source: pulls.kalshiTrades.source,
      marketId: kalshiMarket.ticker,
      window: pulls.kalshiTrades.window,
      units: "probability, contracts",
      coverage: `${records.length} trades`,
    });
    useSnapshot("preset:trades:one", sheets["trades:one"], { provenance: tradeProv });
    useSnapshot("saved:trade-price", sheets["trades:one"], { provenance: tradeProv });
  }

  if (pulls.kalshiBook?.ok && pulls.kalshiBook.rows.length) {
    sheets.orderbook = sheet({
      id: "snap-kalshi-book",
      title: `Orderbook(s) · ${kalshiMarket.ticker}`,
      table: "orderbook",
      integrationId: "kalshi",
      ids: ["ticker", "side", "price_dollars", "quantity_fp", "price", "size"],
      records: pulls.kalshiBook.rows,
      extra: { pull: { marketTitle: kalshiMarket.title, side: "Yes" } },
    });
    const bookProv = provenance({
      source: pulls.kalshiBook.source,
      marketId: kalshiMarket.ticker,
      window: pulls.kalshiBook.window,
      units: "probability, contracts",
      coverage: `${pulls.kalshiBook.rows.length} levels`,
    });
    useSnapshot("preset:orderbook", sheets.orderbook, { provenance: bookProv });
    useSnapshot("saved:depth", sheets.orderbook, { provenance: bookProv });
  }

  const marketRows = (Array.isArray(polyMarkets) ? polyMarkets : []).slice(0, 6).map((row) => ({
    conditionId: row.conditionId,
    question: row.question,
    volume24hr: num(row.volume24hr),
    volume: num(row.volumeNum ?? row.volume),
    closed: Boolean(row.closed),
  }));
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
    source: "lychee:polymarket-gamma/markets",
    marketId: polyMarket.conditionId,
    window: "current open markets, top 6 by 24h volume",
    units: "USDC",
    coverage: `${marketRows.length} markets`,
  });
  useSnapshot("preset:markets", sheets.markets, { provenance: marketProv });
  useSnapshot("preset:markets:one", sheets["markets:one"], { provenance: marketProv });
  useSnapshot("rich-table-markets", sheets.markets, { provenance: marketProv });

  const eventRows = (Array.isArray(polyEvents) ? polyEvents : []).slice(0, 6).map((row) => ({
    id: row.id,
    title: row.title,
    volume24hr: num(row.volume24hr),
    closed: Boolean(row.closed),
  }));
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
    source: "lychee:polymarket-gamma/events",
    marketId: String(eventRows[0]?.id || ""),
    window: "current open events, top 6 by 24h volume",
    units: "USDC",
    coverage: `${eventRows.length} events`,
  });
  useSnapshot("preset:events", sheets.events, { provenance: eventProv });
  useSnapshot("preset:events:one", sheets["events:one"], { provenance: eventProv });

  if (pulls.polyHolders?.ok && pulls.polyHolders.rows.length) {
    sheets.holders = sheet({
      id: "snap-poly-holders",
      title: `Holders · ${polyMarket.question}`,
      table: "getHoldersByMarkets",
      integrationId: "polymarket",
      ids: ["market_title", "name", "amount", "proxy_wallet", "outcome"],
      records: pulls.polyHolders.rows.slice(0, 12).map((row) => ({
        market_title: polyMarket.question,
        name: row.name || row.pseudonym || "",
        amount: row.amount,
        proxy_wallet: row.proxy_wallet,
        outcome: row.outcome || "",
      })),
    });
    useSnapshot("preset:holders", sheets.holders, {
      provenance: provenance({
        source: pulls.polyHolders.source,
        marketId: polyMarket.conditionId,
        window: pulls.polyHolders.window,
        units: "shares",
        coverage: `${sheets.holders.records.length} holders`,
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
        condition_id: row.condition_id || polyMarket.conditionId,
        value: num(row.value),
      })),
    });
    useSnapshot("preset:open_interest", sheets.open_interest, {
      provenance: provenance({
        source: pulls.polyOi.source,
        marketId: polyMarket.conditionId,
        window: "current snapshot",
        units: "USDC",
        coverage: "one market",
      }),
    });
  }

  if (pulls.kalshiLeaderboard?.ok && pulls.kalshiLeaderboard.rows.length) {
    sheets.leaderboard = sheet({
      id: "snap-kalshi-leaderboard",
      title: "Leaderboard",
      table: "leaderboard",
      integrationId: "kalshi",
      ids: ["nickname", "social_id", "value", "rank", "metric_name", "time_period"],
      records: pulls.kalshiLeaderboard.rows.slice(0, 8).map((row, index) => ({
        nickname: row.nickname || row.name || row.social_id,
        social_id: row.social_id || row.id || "",
        value: num(row.value ?? row.pnl ?? row.projected_pnl),
        rank: row.rank ?? index + 1,
        metric_name: row.metric_name || "projected_pnl",
        time_period: row.time_period || "all",
      })),
    });
    useSnapshot("preset:leaderboard", sheets.leaderboard, {
      provenance: provenance({
        source: pulls.kalshiLeaderboard.source,
        marketId: "",
        window: pulls.kalshiLeaderboard.window,
        units: "USD",
        coverage: `${sheets.leaderboard.records.length} traders`,
      }),
    });
    useSnapshot("visual-table-leaderboard", sheets.leaderboard, {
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
      { market: kalshiMarket.title, venue: "Kalshi", price: kalshiSummary.price, volume: kalshiSummary.volume, volumeUnit: "contracts" },
      { market: polyMarket.question, venue: "Polymarket", price: polyPrices[0], volume: num(polyMarket.volumeNum ?? polyMarket.volume), volumeUnit: "USDC" },
    ],
    rowCount: 8,
  };

  const holderPanelSides = pulls.polyHolders?.ok ? holderSides(pulls.polyHolders.rows, polyOutcomes, polyPrices) : null;

  const illustrative = {
    "preset:price_history": "Polymarket CLOB prices-history currently returns 410; no live one-shot snapshot.",
    "preset:price_history:token": "Polymarket CLOB prices-history currently returns 410; no live one-shot snapshot.",
    "saved:liveline": "Price streams have no one-shot snapshot.",
    "preset:quote:market": "No bounded Polymarket quote snapshot is wired for this gallery refresh.",
    "preset:quote:midpoint": "No bounded Polymarket quote snapshot is wired for this gallery refresh.",
    "preset:quote:trade": "No bounded Polymarket quote snapshot is wired for this gallery refresh.",
    "preset:quote": "No bounded quote snapshot is wired for this gallery refresh.",
    "saved:quote-table": "No bounded quote snapshot is wired for this gallery refresh.",
    "preset:spread": "No bounded spread snapshot is wired for this gallery refresh.",
    "preset:tick_size": "No bounded tick-size snapshot is wired for this gallery refresh.",
    "preset:trades:many": "Polymarket trades endpoint returned 410; many-market trade volume stays illustrative.",
    "preset:series:one": "Series list was not pulled in this bounded refresh.",
    "preset:series:list": "Series list was not pulled in this bounded refresh.",
    "preset:series": "Series overview was not pulled in this bounded refresh.",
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
    "saved:spec": "Spec view uses the illustrative metric fixture.",
    "holder-scores": "Skill scores need finished-market history that this refresh does not pull.",
  };
  for (const [id, reason] of Object.entries(illustrative)) {
    if (!assets[id]) useIllustrative(id, reason);
  }
  if (!assets["market-summary"]) {
    useSnapshot("market-summary", kalshiSummary, {
      provenance: provenance({
        source: "lychee:kalshi-live/events",
        marketId: kalshiMarket.ticker,
        window: "current snapshot",
        units: "contracts, probability",
        coverage: "one Kalshi market",
      }),
    });
  }
  useSnapshot("market-summary-poly", {
    venue: "polymarket",
    title: polyMarket.question,
    conditionId: polyMarket.conditionId,
  }, {
    provenance: provenance({
      source: "lychee:polymarket-gamma/markets",
      marketId: polyMarket.conditionId,
      window: "current snapshot",
      units: "USDC, probability",
      coverage: "one Polymarket market",
    }),
  });

  if (holderPanelSides) {
    for (const id of ["holder-heatmap", "holder-table", "holder-supply", "holder-entry"]) {
      useSnapshot(id, holderPanelSides, {
        provenance: provenance({
          source: "lychee:polymarket-data-api-v2/holders",
          marketId: polyMarket.conditionId,
          window: "top 8 per side",
          units: "shares",
          coverage: "partial holder page; PnL fields missing",
        }),
      });
    }
  }

  const cache = {
    generatedAt: pulledAt,
    snapshotHash: "",
    notes,
    markets: {
      kalshi: kalshiSummary,
      polymarket: {
        venue: "polymarket",
        title: polyMarket.question,
        question: polyMarket.question,
        conditionId: polyMarket.conditionId,
        slug: polyMarket.slug,
        price: polyPrices[0],
        lastPrice: polyPrices[0],
        bestBid: num(polyMarket.bestBid),
        bestAsk: num(polyMarket.bestAsk),
        volume: num(polyMarket.volumeNum ?? polyMarket.volume),
        volume24h: num(polyMarket.volume24hr),
        liquidity: num(polyMarket.liquidityNum ?? polyMarket.liquidity),
        volumeUnit: "usd",
        liquidityUnit: "usd",
        outcomes: polyOutcomes,
        prices: polyPrices,
        status: polyMarket.closed ? "closed" : "open",
      },
    },
    sheets,
    holderSides: holderPanelSides,
    holderOutcomes: polyOutcomes,
    assets,
    pulls: Object.fromEntries(Object.entries(pulls).map(([key, value]) => [key, { ok: value.ok, source: value.source || "", error: value.error || "", rows: value.rows?.length || 0 }])),
  };
  cache.snapshotHash = hashOf({ generatedAt: cache.generatedAt, assets: cache.assets, markets: cache.markets });

  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, "snapshots.json"), `${JSON.stringify(cache, null, 2)}\n`);
  console.log(JSON.stringify({ generatedAt: cache.generatedAt, snapshotHash: cache.snapshotHash, notes, pulls: cache.pulls, kalshi: kalshiMarket.ticker, poly: polyMarket.conditionId }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
