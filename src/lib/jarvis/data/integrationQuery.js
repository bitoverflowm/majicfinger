import { ENDPOINTS } from "@/components/integrationsView/integrationPlayground/integrations/polymarket/config";
import { buildKalshiLiveEventsDiscoveryQueryParams, validateKalshiLiveEventsDiscoveryPull } from "@/lib/kalshiLive/eventDiscovery";
import { kalshiLiveSocialUrl, kalshiLiveUrl } from "@/lib/kalshiLive/kalshiLiveApiBase";
import {
  normalizeKalshiLiveLeaderboardLimit,
  normalizeKalshiLiveLeaderboardMetric,
  normalizeKalshiLiveLeaderboardTimePeriod,
} from "@/lib/kalshiLive/leaderboardColumns";
import { flattenPolymarketHoldersV2 } from "@/lib/mcp/data/holdersFlatten";
import { materializeHistorical } from "./historical.js";
import { fetchKalshiLiveMarketsPage, fetchPolymarketGammaList } from "./marketList.js";
import {
  PRICE_STREAM_SOCKET_URL,
  priceStreamFeeds,
  priceStreamPairs,
} from "@/lib/priceStreams";
import { datasetRef, getSharedDatasetStore, hashRows, newDatasetId } from "./datasetStore.js";
import { schemaFromRows } from "./missing.js";
import { MODEL_PREVIEW_ROWS } from "./constants.js";
import { dataResult, errorResult, unavailableResult } from "./result.js";

const GAMMA_BASE = (process.env.POLYMARKET_GAMMA_API_URL || "https://gamma-api.polymarket.com").replace(/\/$/, "");
const DATA_API_BASE = (process.env.POLYMARKET_DATA_API_URL || "https://data-api.polymarket.com").replace(/\/$/, "");

const REFUSED = Object.freeze({
  getTradesByMarket: "Polymarket Live marks getTradesByMarket broken. Use data.materialize for a resolved market's trades.",
  getTradesByUser: "Polymarket Live marks getTradesByUser broken.",
  getPricesHistory: "Polymarket price history is hidden because the CLOB prices-history route returns 410.",
});

const HISTORICAL = Object.freeze({
  polymarketHistorical: "polymarket",
  kalshiHistorical: "kalshi",
  kalshiHistoricalV2: "kalshi",
});

const UNAVAILABLE_INTEGRATIONS = Object.freeze([
  "noaa",
  "spc",
  "novig",
  "coinGecko",
  "twitter",
  "geckoDex",
  "wallStreetBets",
]);

function operationId(command, fallback) {
  return command.operationId || command.commandId || fallback;
}

async function defaultFetchJson(url) {
  const res = await fetch(url, { headers: { accept: "application/json" } });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(text || `Request failed (${res.status})`);
  }
  return res.json();
}

function projectRows(rows, fields) {
  if (!Array.isArray(fields) || !fields.length) return rows;
  return rows.map((row) => {
    const next = {};
    for (const field of fields) {
      if (row && Object.prototype.hasOwnProperty.call(row, field)) next[field] = row[field];
    }
    return next;
  });
}

function endpointParams(operation) {
  const endpoint = ENDPOINTS.find((row) => row.query === operation);
  return (endpoint?.params || []).map((param) => param.key).filter((key) => key !== "outcomeOptimizedFormat");
}

function appendParams(params, args, keys) {
  for (const key of keys) {
    if (args[key] == null || args[key] === "") continue;
    params.set(key, String(args[key]));
  }
}

function asRows(body) {
  if (Array.isArray(body)) return body;
  if (body && typeof body === "object") return [body];
  return [];
}

async function runPolymarket(operation, args, fetchJson) {
  if (REFUSED[operation]) {
    const err = new Error(REFUSED[operation]);
    err.unavailable = true;
    throw err;
  }
  const endpoint = ENDPOINTS.find((row) => row.query === operation);
  if (!endpoint || endpoint.hidden || endpoint.broken || endpoint.wsType) {
    const err = new Error(`Polymarket operation ${operation} is not a supported one-shot query.`);
    err.unavailable = true;
    throw err;
  }
  if (args.outcomeOptimizedFormat === true) {
    const err = new Error("outcomeOptimizedFormat is a playground row transform. This query returns the normalized integration payload and does not apply that transform yet.");
    err.unavailable = true;
    throw err;
  }
  if (operation === "listEvents" || operation === "listMarkets") {
    return fetchPolymarketGammaList(operation, { limit: args.limit || 20, ...args }, fetchJson);
  }
  if (operation === "getEvent" || operation === "getMarket") {
    if (!args.id) throw new Error(`${operation} needs id.`);
    const path = operation === "getEvent" ? "events" : "markets";
    const body = await fetchJson(`${GAMMA_BASE}/${path}/${encodeURIComponent(args.id)}`);
    return { rows: asRows(body), source: `lychee:polymarket-gamma/${path}`, query: { id: args.id } };
  }
  if (operation === "getEventBySlug" || operation === "getMarketBySlug") {
    if (!args.slug) throw new Error(`${operation} needs slug.`);
    const path = operation === "getEventBySlug" ? "events" : "markets";
    const body = await fetchJson(`${GAMMA_BASE}/${path}/slug/${encodeURIComponent(args.slug)}`);
    return { rows: asRows(body), source: `lychee:polymarket-gamma/${path}/slug`, query: { slug: args.slug } };
  }
  if (operation === "getEventTags" || operation === "getMarketTags") {
    if (!args.id) throw new Error(`${operation} needs id.`);
    const path = operation === "getEventTags" ? "events" : "markets";
    const body = await fetchJson(`${GAMMA_BASE}/${path}/${encodeURIComponent(args.id)}/tags`);
    return { rows: asRows(body), source: `lychee:polymarket-gamma/${path}/tags`, query: { id: args.id } };
  }
  if (operation === "getTopHolders") {
    const market = String(args.market || args.condition_id || "").trim();
    if (!market) throw new Error("getTopHolders needs market condition ids.");
    const limit = args.limit || 20;
    const minBalance = args.minBalance == null || args.minBalance === "" ? 1 : args.minBalance;
    const rows = [];
    for (const conditionId of market.split(",").map((part) => part.trim()).filter(Boolean).slice(0, 20)) {
      const params = new URLSearchParams({ condition: conditionId, limit: String(limit), min_balance: String(minBalance) });
      const body = await fetchJson(`${DATA_API_BASE}/v2/holders?${params}`);
      rows.push(...flattenPolymarketHoldersV2(body, { conditionId }));
    }
    return {
      rows,
      source: "lychee:polymarket-data-api-v2/holders",
      query: { market, limit, minBalance },
    };
  }
  if (operation === "getOpenInterest") {
    const raw = String(args.market || args.condition_id || "").trim();
    const ids = [...new Set(raw.split(",").map((part) => part.trim()).filter(Boolean))];
    const chunks = ids.length ? [] : [[]];
    for (let i = 0; i < ids.length; i += 20) chunks.push(ids.slice(i, i + 20));
    const rows = [];
    for (const chunk of chunks) {
      const url = chunk.length
        ? `${DATA_API_BASE}/v2/oi?condition=${encodeURIComponent(chunk.join(","))}`
        : `${DATA_API_BASE}/v2/oi`;
      const body = await fetchJson(url);
      const list = Array.isArray(body?.data) ? body.data : Array.isArray(body) ? body : [];
      for (const row of list) {
        if (!row || typeof row !== "object") continue;
        const conditionId = String(row.condition_id || row.conditionId || "").trim();
        rows.push({ condition_id: conditionId, market: conditionId, value: row.value });
      }
    }
    return { rows, source: "lychee:polymarket-data-api-v2/oi", query: { market: raw || null } };
  }
  if (operation === "getLiveVolume") {
    if (!args.id) throw new Error("getLiveVolume needs an event id.");
    try {
      const body = await fetchJson(`${DATA_API_BASE}/live-volume?id=${encodeURIComponent(args.id)}`);
      return { rows: asRows(body), source: "lychee:polymarket-data-api/live-volume", query: { id: args.id } };
    } catch (err) {
      if (/retired|v2/i.test(String(err.message || ""))) {
        const unavailable = new Error("Polymarket getLiveVolume calls Data API /live-volume, and that route currently reports that Data API v1 is retired. No replacement live-volume field is wired.");
        unavailable.unavailable = true;
        throw unavailable;
      }
      throw err;
    }
  }
  const err = new Error(`Polymarket operation ${operation} is configured but not wired to this Jarvis query yet.`);
  err.unavailable = true;
  throw err;
}

function kalshiRows(body, key) {
  if (Array.isArray(body?.[key])) return body[key];
  if (Array.isArray(body)) return body;
  if (body && typeof body === "object") return [body];
  return [];
}

async function runKalshi(operation, args, fetchJson) {
  if (operation === "markets") {
    return fetchKalshiLiveMarketsPage(args, fetchJson);
  }
  if (operation === "events") {
    const discovery = {
      status: args.status || "",
      seriesTicker: args.seriesTicker || "",
      tickers: args.tickers || "",
      minCloseTs: args.minCloseTs || "",
      minUpdatedTs: args.minUpdatedTs || "",
    };
    const invalid = validateKalshiLiveEventsDiscoveryPull(discovery);
    if (invalid) throw new Error(invalid);
    const params = buildKalshiLiveEventsDiscoveryQueryParams(discovery, {
      limit: args.limit || 100,
      withNestedMarkets: args.withNestedMarkets === true,
    });
    if (args.cursor) params.cursor = String(args.cursor);
    const body = await fetchJson(`${kalshiLiveUrl("events")}?${new URLSearchParams(params)}`);
    return {
      rows: Array.isArray(body?.events) ? body.events : [],
      source: "lychee:kalshi-live/events",
      query: params,
      nextCursor: String(body?.cursor || "").trim() || null,
    };
  }
  if (operation === "market") {
    const ticker = String(args.ticker || "").trim();
    if (!ticker) throw new Error("Kalshi market lookup needs a ticker.");
    const body = await fetchJson(kalshiLiveUrl(`markets/${encodeURIComponent(ticker)}`));
    return { rows: kalshiRows(body, "market"), source: "lychee:kalshi-live/markets/get", query: { ticker } };
  }
  if (operation === "event") {
    const ticker = String(args.ticker || args.eventTicker || "").trim();
    if (!ticker) throw new Error("Kalshi event lookup needs a ticker.");
    const params = new URLSearchParams();
    if (args.withNestedMarkets === true) params.set("with_nested_markets", "true");
    const suffix = params.toString() ? `?${params}` : "";
    const body = await fetchJson(`${kalshiLiveUrl(`events/${encodeURIComponent(ticker)}`)}${suffix}`);
    return { rows: kalshiRows(body, "event"), source: "lychee:kalshi-live/events/get", query: { ticker, ...Object.fromEntries(params) } };
  }
  if (operation === "series") {
    const params = new URLSearchParams();
    if (args.category) params.set("category", String(args.category));
    if (args.tag) params.set("tags", String(args.tag));
    params.set("include_volume", args.includeVolume === true ? "true" : "false");
    params.set("include_product_metadata", args.includeProductMetadata === true ? "true" : "false");
    if (args.minUpdatedTs != null && args.minUpdatedTs !== "") params.set("min_updated_ts", String(args.minUpdatedTs));
    if (args.cursor) params.set("cursor", String(args.cursor));
    const body = await fetchJson(`${kalshiLiveUrl("series")}?${params}`);
    return {
      rows: Array.isArray(body?.series) ? body.series : asRows(body),
      source: "lychee:kalshi-live/series",
      query: Object.fromEntries(params),
      nextCursor: String(body?.cursor || "").trim() || null,
    };
  }
  if (operation === "trades") {
    if (!args.ticker) throw new Error("Kalshi trades need a market ticker. Time bounds filter trade observations, not market creation.");
    const params = new URLSearchParams({ ticker: String(args.ticker), limit: String(Math.min(1000, Math.max(1, Number(args.limit) || 100))) });
    if (args.min_ts != null) params.set("min_ts", String(args.min_ts));
    if (args.max_ts != null) params.set("max_ts", String(args.max_ts));
    if (args.cursor) params.set("cursor", String(args.cursor));
    const body = await fetchJson(`${kalshiLiveUrl("markets/trades")}?${params}`);
    return {
      rows: Array.isArray(body?.trades) ? body.trades : [],
      source: "lychee:kalshi-live/trades",
      query: Object.fromEntries(params),
      nextCursor: String(body?.cursor || "").trim() || null,
    };
  }
  if (operation === "orderbook") {
    const ticker = String(args.ticker || "").trim();
    if (!ticker) throw new Error("Kalshi orderbook needs a ticker.");
    const params = new URLSearchParams();
    if (args.depth != null) params.set("depth", String(args.depth));
    const suffix = params.toString() ? `?${params}` : "";
    const body = await fetchJson(`${kalshiLiveUrl(`markets/${encodeURIComponent(ticker)}/orderbook`)}${suffix}`);
    return { rows: kalshiRows(body, "orderbook"), source: "lychee:kalshi-live/orderbook", query: { ticker, ...Object.fromEntries(params) } };
  }
  if (operation === "candlesticks") {
    const tickers = String(args.market_tickers || args.ticker || "").trim();
    if (!tickers) throw new Error("Kalshi candlesticks need market_tickers.");
    if (args.start_ts == null || args.end_ts == null || args.period_interval == null) {
      throw new Error("Kalshi candlesticks need start_ts, end_ts, and period_interval.");
    }
    const params = new URLSearchParams({
      market_tickers: tickers,
      start_ts: String(args.start_ts),
      end_ts: String(args.end_ts),
      period_interval: String(args.period_interval),
    });
    if (args.include_latest_before_start === true) params.set("include_latest_before_start", "true");
    const body = await fetchJson(`${kalshiLiveUrl("markets/candlesticks")}?${params}`);
    const markets = Array.isArray(body?.markets) ? body.markets : [];
    const rows = markets.flatMap((market) =>
      (Array.isArray(market?.candlesticks) ? market.candlesticks : []).map((candle) => ({
        market_ticker: market.market_ticker || market.marketTicker || null,
        ...candle,
      })),
    );
    return { rows: rows.length ? rows : asRows(body), source: "lychee:kalshi-live/candlesticks", query: Object.fromEntries(params) };
  }
  if (operation === "leaderboard") {
    const params = new URLSearchParams({
      metric_name: normalizeKalshiLiveLeaderboardMetric(args.metric_name || args.metric),
      time_period: normalizeKalshiLiveLeaderboardTimePeriod(args.time_period),
      limit: String(normalizeKalshiLiveLeaderboardLimit(args.limit)),
    });
    if (args.category) params.set("category", String(args.category));
    const body = await fetchJson(`${kalshiLiveSocialUrl("social/leaderboard")}?${params}`);
    return { rows: kalshiRows(body, "leaderboard"), source: "lychee:kalshi-live/social/leaderboard", query: Object.fromEntries(params) };
  }
  const err = new Error(`Kalshi Live operation ${operation} is not wired to this Jarvis query yet.`);
  err.unavailable = true;
  throw err;
}

function describePriceStream(command, integrationId, operation, args) {
  const capabilityId = command.capabilityId || "data.integration_query";
  const op = operationId(command, "integration-query");
  if (operation === "snapshot" || operation === "prices") {
    return unavailableResult({
      capabilityId,
      operationId: op,
      explanation: `${integrationId} prices arrive on the manual client websocket ${PRICE_STREAM_SOCKET_URL}. There is no one-shot price snapshot in that integration, so this query does not invent one.`,
    });
  }
  if (operation && operation !== "describe" && operation !== "feeds" && operation !== "stream") {
    return unavailableResult({
      capabilityId,
      operationId: op,
      explanation: `${integrationId} supports describe, feeds, and stream. It does not support ${operation}.`,
    });
  }
  const feeds = priceStreamFeeds(integrationId);
  const pairs = priceStreamPairs(integrationId);
  const feed = args.feed ? feeds.find((row) => row.id === args.feed) : null;
  const symbol = args.symbol ? String(args.symbol).toLowerCase() : "";
  if (args.feed && !feed) {
    return dataResult({
      status: "needs_clarification",
      capabilityId,
      operationId: op,
      explanation: `${integrationId} feed must be one of ${feeds.map((row) => row.id).join(", ")}.`,
    });
  }
  if (symbol && !pairs.some((row) => row.id === symbol)) {
    return dataResult({
      status: "needs_clarification",
      capabilityId,
      operationId: op,
      explanation: `${integrationId} symbol must be one of ${pairs.map((row) => row.id).join(", ")}.`,
    });
  }
  return dataResult({
    status: "success",
    capabilityId,
    operationId: op,
    explanation: `${integrationId} is a manual live price stream. This result describes the stream parameters. It is not a price snapshot.`,
    data: {
      integrationId,
      operation: operation || "describe",
      transport: "client_websocket",
      socketUrl: PRICE_STREAM_SOCKET_URL,
      feeds,
      pairs,
      feed: feed || null,
      symbol: symbol || null,
      columns: ["time", "symbol", "price"],
      note: "The browser opens one pair per connection. MCP marks price_stream datasets next because a serverless snapshot is not the manual stream.",
    },
  });
}

export async function queryIntegration(command, deps = {}) {
  const args = command.args || {};
  const integrationId = String(args.integrationId || "").trim();
  const operation = String(args.operation || "").trim();
  if (!integrationId || !operation) {
    return dataResult({
      status: "needs_clarification",
      capabilityId: command.capabilityId || "data.integration_query",
      operationId: operationId(command, "integration-query"),
      explanation: "Integration query needs integrationId and operation from the operational handbook.",
    });
  }
  if (integrationId === "binance" || integrationId === "chainlink") {
    return describePriceStream(command, integrationId, operation, args);
  }
  if (UNAVAILABLE_INTEGRATIONS.includes(integrationId)) {
    return unavailableResult({
      capabilityId: command.capabilityId || "data.integration_query",
      operationId: operationId(command, "integration-query"),
      explanation: `${integrationId} is not a live Lychee integration.`,
    });
  }
  if (HISTORICAL[integrationId]) {
    if (!args.condition_id && !args.ticker && !args.query) {
      return dataResult({
        status: "needs_clarification",
        capabilityId: command.capabilityId || "data.integration_query",
        operationId: operationId(command, "integration-query"),
        explanation: "Historical pulls need a resolved market identity. They are not an exchange-wide ranking.",
      });
    }
    return materializeHistorical(
      {
        ...command,
        capabilityId: "data.materialize",
        args: {
          query: args.query,
          condition_id: args.condition_id,
          ticker: args.ticker,
          venue: HISTORICAL[integrationId],
          data_type: args.data_type || (operation === "prices" ? "prices" : "trades"),
          start_utc: args.start_utc,
          end_utc: args.end_utc,
          limit: args.limit,
          markets_per_venue: args.markets_per_venue,
        },
      },
      deps,
    );
  }
  const fetchJson = deps.fetchJson || defaultFetchJson;
  let pulled;
  try {
    if (integrationId === "polymarket") pulled = await runPolymarket(operation, args, fetchJson);
    else if (integrationId === "kalshiLive") pulled = await runKalshi(operation, args, fetchJson);
    else {
      return unavailableResult({
        capabilityId: command.capabilityId || "data.integration_query",
        operationId: operationId(command, "integration-query"),
        explanation: `${integrationId} is not a configured Lychee integration.`,
      });
    }
  } catch (err) {
    if (err.unavailable) {
      return unavailableResult({
        capabilityId: command.capabilityId || "data.integration_query",
        operationId: operationId(command, "integration-query"),
        explanation: err.message,
      });
    }
    return errorResult({
      capabilityId: command.capabilityId || "data.integration_query",
      operationId: operationId(command, "integration-query"),
      explanation: err.message || "Integration query failed.",
      errorCode: "integration_query_failed",
    });
  }

  const rows = projectRows(pulled.rows, args.fields);
  const store = deps.store || getSharedDatasetStore();
  const record = await store.put({
    datasetId: newDatasetId(),
    userId: String(command.actor?.userId || ""),
    catalogId: `${integrationId}.${operation}`,
    revision: 1,
    rows,
    schema: schemaFromRows(rows),
    complete: !pulled.nextCursor,
    incomplete: Boolean(pulled.nextCursor),
    warnings: pulled.nextCursor ? ["A continuation cursor remains. This page is not the full result."] : [],
    sources: [{ sourceId: pulled.source }],
    hash: hashRows(rows),
    query: pulled.query,
  });
  const preview = rows.slice(0, MODEL_PREVIEW_ROWS);
  return dataResult({
    status: rows.length ? (pulled.nextCursor ? "partial" : "success") : "no_data",
    capabilityId: command.capabilityId || "data.integration_query",
    operationId: operationId(command, "integration-query"),
    explanation: `Queried ${integrationId} ${operation} through the existing Lychee integration parameters.`,
    refs: [datasetRef(record)],
    revision: record.revision,
    counts: { rows: rows.length, returned: preview.length },
    sources: [{ sourceId: pulled.source, coverage: pulled.nextCursor ? "Cursor remains; page is incomplete." : "No continuation cursor on this response." }],
    data: {
      datasetId: record.datasetId,
      integrationId,
      operation,
      query: pulled.query,
      nextCursor: pulled.nextCursor || null,
      fields: args.fields || null,
      preview,
      note: "Date filters named start_date or end_date are market schedule bounds. Trade min_ts and max_ts, and candlestick start_ts and end_ts, are observation bounds.",
    },
  });
}
