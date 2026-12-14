"use client";

import {
  PRICE_STREAM_CAP,
  isPriceStreamIntegration,
  openPriceStream,
  priceRowsFromPoints,
  priceStreamFeed,
  priceStreamSubscription,
  priceStreamSymbol,
} from "@/lib/priceStreams";
import { flattenKalshiLiveCandlestickGroups } from "@/lib/kalshiLive/normalizeCandlestickRow";
import { normalizeKalshiLiveOrderbook } from "@/lib/kalshiLive/normalizeOrderbookRow";
import { normalizeKalshiLiveTradeRow } from "@/lib/kalshiLive/normalizeTradeRow";
import { parseOutcomeList, resolvePolymarketLiveOutcome } from "@/lib/polymarketLive/orderbooksCompose";
import {
  appendLiveCells,
  appendLiveRecords,
  cellsFromRecords,
  liveRecordsFromRows,
  mergeTradeRecordsById,
  prependLiveTradeRecords,
  patchPriceCells,
  patchPriceRecords,
  priceSymbolsForSheet,
  sheetAssetIds,
  sheetField,
  sheetMarketTicker,
} from "@/lib/realtime/sheetRealtime";
import {
  buildLiveTradeDatasetId,
  liveTradeDatasetSourceForBlock,
  liveTradeDatasetStore,
  resolveLiveTradeDatasetId,
  usesSharedLiveTradeDataset,
} from "@/lib/realtime/liveTradeDatasetStore";

const POLL_MS = {
  trades: 4000,
  orderbook: 4000,
  candlesticks: 20000,
  event_candlesticks: 20000,
};

/**
 * Start the registry transport for one sheet.
 * Calls `onFatal` and stops itself when the sheet does not have the parameters that pull needs.
 *
 * @param {object} block
 * @param {import("@/lib/realtime/endpointRegistry").RealtimeEndpointDef} def
 * @param {{
 *   onCells: (cells: Record<string, string>) => void,
 *   onStatus: (status: string) => void,
 *   onFatal: (status: string) => void,
 *   onRecords?: (records: object[], options?: { commit?: boolean }) => void,
 *   onDataset?: (event: { datasetId: string, revision: number, changed: boolean, added?: number, reordered?: boolean }) => void,
 *   ownerScope?: string,
 * }} handlers
 * @returns {{ stop: () => void }}
 */
export function startSheetRealtimeTransport(block, def, handlers) {
  const priceStream = def.livePath === "client_websocket" && isPriceStreamIntegration(def.integration);
  const streamSymbol = priceStream ? priceStreamSymbol(block) : "";
  if (streamSymbol) {
    return startPricePairStream(block, def, handlers, streamSymbol);
  }
  if (priceStream) {
    return startPriceSocket(block, def, handlers);
  }
  if (def.livePath === "api_poll") {
    return startKalshiPoll(block, def, handlers);
  }
  if (def.livePath === "client_websocket" && def.integration === "polymarket") {
    return startPolymarketSocket(block, def, handlers);
  }
  queueMicrotask(() => handlers.onFatal("This endpoint is marked realtime, but this sheet cannot start a pull yet."));
  return { stop() {} };
}

function startPriceSocket(block, def, handlers) {
  const symbols = priceSymbolsForSheet(block, def);
  if (!symbols.length || typeof WebSocket === "undefined") {
    queueMicrotask(() => handlers.onFatal("Live prices need a browser connection."));
    return { stop() {} };
  }
  let stopped = false;
  let cells = { ...(block.cells || {}) };
  let priceRecords = Array.isArray(block.records) && block.records.length ? block.records.map((row) => ({ ...row })) : null;
  let ping = 0;
  let emitTimer = 0;
  let primed = false;
  // Each topic only streams live updates for one symbol per connection.
  const groups = symbols.map((symbol) => [priceStreamSubscription(def.topic, symbol)]);
  const sockets = groups.map(() => new WebSocket(def.socketUrl));

  const stop = () => {
    if (stopped) return;
    stopped = true;
    window.clearInterval(ping);
    window.clearTimeout(emitTimer);
    for (const ws of sockets) {
      try {
        ws.close();
      } catch {
        /* ignore */
      }
    }
  };

  const emit = () => {
    if (stopped) return;
    if (!primed) {
      primed = true;
      handlers.onCells({ ...cells });
      if (priceRecords) handlers.onRecords?.(priceRecords);
      return;
    }
    if (emitTimer) return;
    emitTimer = window.setTimeout(() => {
      emitTimer = 0;
      if (stopped) return;
      handlers.onCells({ ...cells });
      if (priceRecords) handlers.onRecords?.(priceRecords);
    }, 200);
  };

  const onMessage = (event) => {
    if (stopped || event.data === "PONG") return;
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }
    if (msg?.topic !== def.topic || !msg.payload) return;
    const payload = msg.payload;
    const history = Array.isArray(payload.data) ? payload.data : null;
    const point = history?.length ? history[history.length - 1] : payload;
    const symbol = String(point?.symbol || payload.symbol || "").toLowerCase();
    if (!symbols.includes(symbol)) return;
    const price = Number(point?.value);
    if (!Number.isFinite(price)) return;
    const at = Number(point?.timestamp) || Date.now();
    cells = patchPriceCells(block.columns, cells, { symbol, price, at });
    if (priceRecords) priceRecords = patchPriceRecords(block.columns, priceRecords, { symbol, price, at });
    handlers.onStatus("Receiving prices");
    emit();
  };
  sockets.forEach((ws, index) => {
    ws.onopen = () => {
      if (stopped) return;
      ws.send(JSON.stringify({ action: "subscribe", subscriptions: groups[index] }));
      handlers.onStatus("Connected, waiting for prices");
    };
    ws.onmessage = onMessage;
    ws.onerror = () => {
      if (!stopped) handlers.onStatus("Reconnecting");
    };
    ws.onclose = () => {
      if (stopped) return;
      stop();
      handlers.onFatal("The price stream closed.");
    };
  });
  ping = window.setInterval(() => {
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) ws.send("PING");
    }
  }, 4000);

  return { stop };
}

function latestStreamTime(block) {
  const records = Array.isArray(block?.records) ? block.records : [];
  let last = -Infinity;
  for (const row of records) {
    const time = Number(row?.time);
    if (Number.isFinite(time) && time > last) last = time;
  }
  if (records.length || !Object.keys(block?.cells || {}).length) return last;
  return Date.now();
}

/** Appends each new tick to the bottom of a pair sheet. Stops at the stream cap rather than dropping old rows. */
function startPricePairStream(block, def, handlers, symbol) {
  let stopped = false;
  let cells = { ...(block.cells || {}) };
  const emptySheet = !Object.keys(cells).length;
  let records = Array.isArray(block.records) ? block.records.slice() : emptySheet ? [] : null;
  // Run sheets keep their rows in records and leave cells empty, so new cells line up after the records.
  let nextRow = Math.max(maxRow(cells) + 1, records ? records.length : 0);
  let last = latestStreamTime(block);
  const windowSeconds = priceStreamFeed(def.integration, def.endpoint)?.windowSeconds || null;
  let close = () => {};
  const stop = () => {
    if (stopped) return;
    stopped = true;
    close();
  };
  close = openPriceStream({
    topic: def.topic,
    symbol,
    onStatus(status) {
      if (stopped) return;
      if (status === "connecting") handlers.onStatus("Connected, waiting for prices");
      if (status === "closed") {
        stop();
        handlers.onFatal(typeof WebSocket === "undefined" ? "Live prices need a browser connection." : "The price stream closed.");
      }
    },
    onPoints(points) {
      if (stopped) return;
      const added = priceRowsFromPoints(points, { symbol, windowSeconds, after: last });
      if (!added.length) return;
      if (nextRow + added.length > PRICE_STREAM_CAP) {
        stop();
        handlers.onFatal(`This sheet reached ${PRICE_STREAM_CAP.toLocaleString()} rows, so streaming stopped.`);
        return;
      }
      last = added[added.length - 1].time;
      cells = { ...cells };
      for (const [key, value] of Object.entries(cellsFromRecords(block.columns, added))) {
        const [col, row] = key.split(",");
        cells[`${col},${nextRow + Number(row)}`] = value;
      }
      nextRow += added.length;
      if (records) {
        records = records.concat(liveRecordsFromRows(block.columns, added));
        handlers.onRecords?.(records, { commit: true });
      }
      handlers.onStatus("Receiving prices");
      handlers.onCells(cells);
    },
  });
  return { stop };
}

/** Saved dashboards keep ~50 trade rows; Place lifetime sheets can be much longer. */
function tradeHistoryLooksTruncated(block, history) {
  const have = Array.isArray(history) ? history.length : 0;
  const rowCount = Math.floor(Number(block?.rowCount) || 0);
  // Place just finished a lifetime pull — do not walk Kalshi cursors again (429 spam).
  if (
    block?.pull?.historyMode === "lifetime" &&
    block?.pull?.truncated !== true &&
    (have > 0 || rowCount > 0)
  ) {
    return false;
  }
  if (rowCount > have + 5) return true;
  // Sanitize caps saved trade previews near 50 — reopen must re-page lifetime history.
  if (have > 0 && have <= 60) return true;
  if (!have) return true;
  // Place lifetime sheets: if pull still says truncated, re-page before attaching WS.
  if (block?.pull?.historyMode === "lifetime" && block?.pull?.truncated === true) return true;
  return false;
}

function waitMs(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = window.setTimeout(resolve, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal?.addEventListener?.("abort", onAbort, { once: true });
  });
}

async function fetchKalshiTradeHistoryPages(apiRoute, ticker, signal, onPage) {
  const rows = [];
  let cursor = "";
  for (;;) {
    if (cursor) {
      // Soft gap between cursor pages so Place + poll do not stampede the 30/min soft limit.
      await waitMs(175, signal);
    }
    const params = new URLSearchParams({
      ticker,
      limit: "1000",
    });
    if (cursor) params.set("cursor", cursor);
    const json = await getJson(`${apiRoute}?${params}`, signal);
    const page = (Array.isArray(json.trades) ? json.trades : []).map((row) => normalizeKalshiLiveTradeRow(row));
    rows.push(...page);
    onPage?.(rows.length);
    cursor = String(json?.cursor || "").trim();
    if (!cursor || !page.length) break;
  }
  return rows;
}

function startKalshiPoll(block, def, handlers) {
  const ticker = sheetMarketTicker(block);
  const series = sheetField(block, ["series_ticker"], /^series ticker$/i);
  const eventTicker = sheetField(block, ["event_ticker"], /^event ticker$/i);
  if (def.endpoint === "event_candlesticks") {
    if (!series || !eventTicker) {
      queueMicrotask(() =>
        handlers.onFatal("This sheet needs an event ticker and a series ticker before event candlesticks can poll."),
      );
      return { stop() {} };
    }
  } else if (!ticker) {
    queueMicrotask(() => handlers.onFatal("This sheet has no market ticker to poll."));
    return { stop() {} };
  }

  let stopped = false;
  let timer = 0;
  const abort = new AbortController();
  const ownerScope = String(handlers.ownerScope || "local");
  const sharedTrades = def.endpoint === "trades" && usesSharedLiveTradeDataset(block);
  const bindSource =
    sharedTrades
      ? liveTradeDatasetSourceForBlock(block, ownerScope) || {
          venue: "kalshi",
          ticker: String(ticker || "").toUpperCase(),
          feedKind: "trades",
          query: {},
        }
      : null;
  const datasetId = sharedTrades
    ? resolveLiveTradeDatasetId(block, ownerScope) ||
      buildLiveTradeDatasetId({
        ownerScope,
        venue: bindSource.venue,
        ticker: bindSource.ticker,
        feedKind: bindSource.feedKind,
        query: bindSource.query,
      })
    : "";
  // Trades poll must extend the sheet's history. Replacing with the latest limit=80
  // window reshapes the chart the moment play starts.
  let tradeHistory =
    def.endpoint === "trades" && Array.isArray(block.records) && block.records.length
      ? block.records.map((row) => ({ ...row }))
      : null;
  let tradeHydrated = false;

  if (sharedTrades && datasetId && bindSource) {
    liveTradeDatasetStore.ensureDataset(datasetId, bindSource, tradeHistory || []);
    liveTradeDatasetStore.setStatus(datasetId, { connection: "pulling", freshness: "stale" });
    handlers.onDataset?.({
      datasetId,
      revision: liveTradeDatasetStore.getRevision(datasetId),
      changed: false,
      seeded: true,
    });
  }

  const stop = () => {
    if (stopped) return;
    stopped = true;
    window.clearTimeout(timer);
    abort.abort();
    // Stopping the feed must not blank either view — keep rows, mark connection idle.
    if (sharedTrades && datasetId) {
      liveTradeDatasetStore.setStatus(datasetId, { connection: "stopped", freshness: "held" });
    }
  };

  const publishSharedTrades = (incoming, { hydrate = false } = {}) => {
    const applied = liveTradeDatasetStore.applyBatch(datasetId, incoming);
    liveTradeDatasetStore.setStatus(datasetId, {
      connection: "live",
      freshness: hydrate ? "hydrated" : applied.changed ? "fresh" : "unchanged",
    });
    // Ordinary polls: do not flatten the whole store. Only hydrate / reorder take a full read.
    if (hydrate || applied.reordered) {
      tradeHistory = liveTradeDatasetStore.getRows(datasetId) || [];
    } else if (applied.changed && Array.isArray(applied.deltaRows) && applied.deltaRows.length) {
      // Cheap head marker for truncation checks — not a full tape copy.
      tradeHistory = applied.deltaRows;
    }
    // Duplicate batches: status may update, but do not notify row/UI subscribers again.
    if (applied.changed || hydrate) {
      handlers.onDataset?.({
        datasetId,
        revision: applied.revision,
        changed: applied.changed,
        added: applied.added,
        reordered: applied.reordered,
        addedIds: applied.addedIds,
        deltaRows: applied.deltaRows || [],
        seeded: hydrate,
      });
      // Live ticks commit metadata only (null records). Hydrate persists a full snapshot.
      handlers.onRecords?.(hydrate ? liveTradeDatasetStore.getRows(datasetId) : null, {
        commit: true,
        datasetId,
        revision: applied.revision,
        persistHistory: Boolean(hydrate),
      });
    }
    // Do not call cellsFromRecords(entireTape) on this path — grid formats the visible band on demand.
  };

  const tick = async () => {
    if (stopped) return;
    try {
      if (def.endpoint === "trades") {
        if (!tradeHydrated && tradeHistoryLooksTruncated(block, tradeHistory)) {
          handlers.onStatus("Loading trade history");
          const lifetime = await fetchKalshiTradeHistoryPages(def.apiRoute, ticker, abort.signal, (count) => {
            if (!stopped) handlers.onStatus(`Loading trade history · ${count.toLocaleString()}`);
          });
          if (stopped) return;
          const incoming = liveRecordsFromRows(block.columns, lifetime);
          tradeHydrated = true;
          if (sharedTrades && datasetId) {
            publishSharedTrades(incoming, { hydrate: true });
          } else {
            tradeHistory = mergeTradeRecordsById(tradeHistory || [], incoming);
            handlers.onRecords?.(tradeHistory, { commit: true });
            handlers.onCells(cellsFromRecords(block.columns, tradeHistory));
          }
          handlers.onStatus("Receiving data");
        } else {
          tradeHydrated = true;
          const rows = await fetchKalshiRows(def, { ticker, series, eventTicker }, abort.signal);
          if (stopped) return;
          const incoming = liveRecordsFromRows(block.columns, rows);
          if (sharedTrades && datasetId) {
            publishSharedTrades(incoming);
          } else {
            tradeHistory = mergeTradeRecordsById(tradeHistory || [], incoming);
            handlers.onRecords?.(tradeHistory, { commit: true });
            handlers.onCells(cellsFromRecords(block.columns, tradeHistory));
          }
          handlers.onStatus("Receiving data");
        }
      } else {
        const rows = await fetchKalshiRows(def, { ticker, series, eventTicker }, abort.signal);
        if (stopped) return;
        handlers.onRecords?.(liveRecordsFromRows(block.columns, rows));
        handlers.onCells(cellsFromRecords(block.columns, rows));
        handlers.onStatus("Receiving data");
      }
    } catch (err) {
      if (stopped || err?.name === "AbortError") return;
      handlers.onStatus(err instanceof Error ? err.message : "The live pull failed");
      if (sharedTrades && datasetId) {
        liveTradeDatasetStore.setStatus(datasetId, { connection: "error", freshness: "stale" });
      }
    }
    if (!stopped) timer = window.setTimeout(tick, POLL_MS[def.endpoint] || 8000);
  };
  handlers.onStatus("Pulling");
  void tick();
  return { stop };
}

async function fetchKalshiRows(def, { ticker, series, eventTicker }, signal) {
  const end = Math.floor(Date.now() / 1000);
  if (def.endpoint === "trades") {
    const json = await getJson(`${def.apiRoute}?ticker=${encodeURIComponent(ticker)}&limit=80`, signal);
    return (Array.isArray(json.trades) ? json.trades : []).map((row) => normalizeKalshiLiveTradeRow(row));
  }
  if (def.endpoint === "orderbook") {
    const json = await getJson(`${def.apiRoute}?ticker=${encodeURIComponent(ticker)}&depth=100`, signal);
    return normalizeKalshiLiveOrderbook(json.ticker || ticker, json.orderbook_fp);
  }
  if (def.endpoint === "candlesticks") {
    const start = end - 80 * 60;
    const params = new URLSearchParams({
      market_tickers: ticker,
      start_ts: String(start),
      end_ts: String(end),
      period_interval: "1",
      per_ticker: "1",
    });
    const json = await getJson(`${def.apiRoute}?${params}`, signal);
    return flattenKalshiLiveCandlestickGroups(json.markets);
  }
  if (def.endpoint === "event_candlesticks") {
    const start = end - 3600;
    const params = new URLSearchParams({
      ticker: eventTicker,
      series_ticker: series,
      start_ts: String(start),
      end_ts: String(end),
      period_interval: "60",
    });
    const json = await getJson(`${def.apiRoute}?${params}`, signal);
    const tickers = Array.isArray(json.market_tickers) ? json.market_tickers : [];
    const sticks = Array.isArray(json.market_candlesticks) ? json.market_candlesticks : [];
    return flattenKalshiLiveCandlestickGroups(
      tickers.map((market, index) => ({
        market_ticker: market,
        candlesticks: Array.isArray(sticks[index]) ? sticks[index] : [],
      })),
    );
  }
  throw new Error("This endpoint is marked realtime, but this sheet cannot start a pull yet.");
}

function isPolymarketTradeFeed(def) {
  return def?.endpoint === "last_trade_price" || def?.endpoint === "trades" || String(def?.endpoint || "") === "getTradesByMarket";
}

function polymarketConditionIdFromBlock(block) {
  const candidates = [
    block?.pull?.conditionId,
    block?.pull?.condition_id,
    block?.enrichment?.detail?.conditionId,
    block?.pull?.ticker,
  ];
  for (const raw of candidates) {
    const value = String(raw || "").trim();
    if (/^0x[a-fA-F0-9]{64}$/.test(value)) return value;
  }
  return "";
}

async function hydratePolymarketTradeHistory(block, signal, onProgress) {
  const condition = polymarketConditionIdFromBlock(block);
  if (!condition) return null;
  const { planTradeSources, pullPolymarketTradeHistory, toMs } = await import(
    "@/components/dashboardComposer/recipes/polymarketTradeHistorySource"
  );
  const outcomes = parseOutcomeList(block?.pull?.outcomes || block?.enrichment?.detail?.outcomes);
  const meta = {
    conditionId: condition,
    marketId: block?.enrichment?.detail?.marketId || "",
    title: String(block?.title || "").replace(/^Trades\s*·\s*/i, "").replace(/^Polymarket\s*·\s*/i, "").trim(),
    slug: String(block?.pull?.ticker || "").trim(),
    tokenIds: Array.isArray(block?.pull?.tokens) ? block.pull.tokens.map(String) : [],
    outcomes: outcomes.length ? outcomes : ["Yes", "No"],
    openMs: toMs(block?.pull?.openAt) || 0,
    closeMs: toMs(block?.pull?.closeAt) || 0,
    closed: Boolean(block?.pull?.closed),
  };
  const plan = planTradeSources(meta);
  return pullPolymarketTradeHistory(meta, plan, {
    signal,
    onProgress,
  });
}

function startPolymarketSocket(block, def, handlers) {
  const assetIds = sheetAssetIds(block);
  if (!assetIds.length || typeof WebSocket === "undefined" || !def.socketUrl) {
    queueMicrotask(() => handlers.onFatal("This sheet has no outcome token to subscribe with yet."));
    return { stop() {} };
  }
  let stopped = false;
  let cells = { ...(block.cells || {}) };
  const protectedThrough = maxRow(block.cells);
  let history = Array.isArray(block.records) && block.records.length ? block.records.map((row) => ({ ...row })) : null;
  const historyFloor = history ? history.length - 1 : -1;
  const tradeFeed = isPolymarketTradeFeed(def);
  let ping = 0;
  let wrote = false;
  const abort = new AbortController();
  const ws = new WebSocket(def.socketUrl);
  const stop = () => {
    if (stopped) return;
    stopped = true;
    abort.abort();
    window.clearInterval(ping);
    try {
      ws.close();
    } catch {
      /* ignore */
    }
  };

  const openSocket = () => {
    if (stopped || ws.readyState !== WebSocket.OPEN) return;
    ws.send(
      JSON.stringify({
        assets_ids: assetIds,
        type: "market",
        initial_dump: true,
        custom_feature_enabled: def.endpoint === "best_bid_ask",
      }),
    );
    handlers.onStatus(tradeFeed ? "Connected, waiting for trades" : "Connected, waiting for trades");
    ping = window.setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) ws.send("PING");
    }, 10000);
  };

  ws.onopen = () => {
    if (stopped) return;
    if (!tradeFeed || !tradeHistoryLooksTruncated(block, history)) {
      openSocket();
      return;
    }
    // Reopen / truncated preview: load full lifetime history, then attach WS (no cron).
    handlers.onStatus("Loading trade history");
    void hydratePolymarketTradeHistory(block, abort.signal, (text) => {
      if (!stopped) handlers.onStatus(text || "Loading trade history");
    })
      .then((pulled) => {
        if (stopped) return;
        const rows = Array.isArray(pulled?.rows) ? pulled.rows : [];
        if (rows.length) {
          // Lifetime pull is newest-first; keep any already-live WS rows in front.
          history = backfillPolymarketOutcomes(
            block,
            prependLiveTradeRecords(liveRecordsFromRows(block.columns, rows), history || []),
          );
          cells = cellsFromRecords(block.columns, history);
          handlers.onRecords?.(history, { commit: true });
          handlers.onCells(cells);
        }
        openSocket();
      })
      .catch((err) => {
        if (stopped || err?.name === "AbortError") return;
        handlers.onStatus(err instanceof Error ? err.message : "Trade history load failed");
        openSocket();
      });
  };
  ws.onmessage = (event) => {
    if (stopped || event.data === "PONG") return;
    let payload;
    try {
      payload = JSON.parse(event.data);
    } catch {
      return;
    }
    const messages = Array.isArray(payload) ? payload : [payload];
    /** @type {object[]} */
    const records = [];
    for (const msg of messages) {
      if (!msg || typeof msg !== "object" || Array.isArray(msg)) continue;
      records.push(...polymarketRecords(def.endpoint, msg, block, history));
    }
    if (!records.length) return;
    const projected = liveRecordsFromRows(block.columns, records);
    if (tradeFeed) {
      // Lifetime history must stay intact; new WS trades prepend (newest-first).
      // Do not bail when a single-tick cells map is empty — still upsert the tape.
      if (!projected.length) {
        if (!wrote) handlers.onFatal("This sheet does not have columns for that live feed yet.");
        return;
      }
      wrote = true;
      if (!history) history = [];
      history = backfillPolymarketOutcomes(block, prependLiveTradeRecords(history, projected));
      cells = cellsFromRecords(block.columns, history);
      handlers.onRecords?.(history, { commit: true });
      handlers.onStatus("Receiving data");
      handlers.onCells(cells);
      return;
    }
    const added = cellsFromRecords(block.columns, records);
    if (!Object.keys(added).length) {
      if (!wrote) handlers.onFatal("This sheet does not have columns for that live feed yet.");
      return;
    }
    wrote = true;
    cells = appendLiveCells(cells, added, 120, protectedThrough);
    if (history) {
      history = appendLiveRecords(history, projected, 120, historyFloor);
      handlers.onRecords?.(history);
    }
    handlers.onStatus("Receiving data");
    handlers.onCells(cells);
  };
  ws.onclose = () => {
    if (!stopped) handlers.onFatal("The market stream closed.");
  };
  return { stop };
}

/** Map WS asset_id → outcome label using pull tokens / stamped history rows. */
function polymarketOutcomeForAsset(block, assetId, rows) {
  const tape = Array.isArray(rows) && rows.length ? rows : Array.isArray(block?.records) ? block.records : [];
  const pullTokens = Array.isArray(block?.pull?.tokens) ? block.pull.tokens : [];
  const assets = sheetAssetIds(block);
  const tokens = [...new Set([...pullTokens.map((token) => String(token || "").trim()).filter(Boolean), ...assets])];
  return resolvePolymarketLiveOutcome(
    { ...(block?.pull || {}), tokens },
    assetId,
    tape,
    block?.enrichment?.detail?.outcomes,
  );
}

/** Fill blank Outcome cells on live/history rows once tokens can be resolved. */
function backfillPolymarketOutcomes(block, rows) {
  const tape = Array.isArray(rows) ? rows : [];
  if (!tape.length) return tape;
  let changed = false;
  const next = tape.map((row) => {
    if (!row || typeof row !== "object") return row;
    if (String(row.outcome || "").trim() && String(row.outcome).trim() !== "[object Object]") return row;
    const id = String(row.token_id || row.asset_id || "").trim();
    if (!id) return row;
    const label = resolvePolymarketLiveOutcome(block?.pull, id, tape, block?.enrichment?.detail?.outcomes);
    if (!label) return row;
    changed = true;
    return { ...row, outcome: label };
  });
  return changed ? next : tape;
}

function polymarketTradeTimestampMs(msg) {
  const raw = msg?.timestamp ?? msg?.last_trade_timestamp ?? msg?.t;
  const n = Number(raw);
  if (Number.isFinite(n) && n > 0) {
    if (n > 1e17) return Math.floor(n / 1e6);
    if (n > 1e14) return Math.floor(n / 1e3);
    return n > 1e12 ? Math.floor(n) : Math.floor(n * 1000);
  }
  return Date.now();
}

/**
 * Normalize Polymarket WS events onto the same sheet columns as `tradeSheetRow` history
 * (observed_at, outcome, token_id, timestamp, …).
 */
function polymarketRecords(endpoint, msg, block, rows) {
  if (!msg || typeof msg !== "object" || Array.isArray(msg)) return [];
  const at = msg.timestamp ? Number(msg.timestamp) : Date.now();
  const time = new Date(Number.isFinite(at) ? (at > 1e12 ? at : at * 1000) : Date.now()).toLocaleTimeString();
  if (endpoint === "price_change" && msg.event_type === "price_change" && Array.isArray(msg.price_changes)) {
    return msg.price_changes.map((change) => ({
      asset_id: change.asset_id,
      price: change.price,
      size: change.size,
      side: change.side,
      best_bid: change.best_bid,
      best_ask: change.best_ask,
      time,
    }));
  }
  if (endpoint === "last_trade_price" && msg.event_type === "last_trade_price") {
    const assetId = String(msg.asset_id || "").trim();
    const ms = polymarketTradeTimestampMs(msg);
    const seconds = Math.floor(ms / 1000);
    const side = String(msg.side || "").trim().toUpperCase();
    const price = msg.price;
    const size = msg.size;
    // CLOB last_trade_price has no settlement hash — stamp a stable synthetic id so
    // alerts / tape dedupe match Kalshi trade_id path after liveRecordsFromRows.
    const rawHash = String(msg.transaction_hash || msg.transactionHash || "").trim();
    const transaction_hash =
      rawHash || `ws:${assetId}:${ms}:${price ?? ""}:${size ?? ""}:${side}`;
    return [
      {
        asset_id: assetId,
        token_id: assetId,
        price,
        size,
        side,
        timestamp: String(seconds),
        observed_at: new Date(ms).toISOString(),
        outcome: polymarketOutcomeForAsset(block, assetId, rows),
        time,
        transaction_hash,
      },
    ];
  }
  if (endpoint === "book" && msg.event_type === "book") {
    return [{ asset_id: msg.asset_id, market: msg.market, bids: JSON.stringify(msg.bids || []), asks: JSON.stringify(msg.asks || []), time }];
  }
  if (endpoint === "best_bid_ask" && msg.event_type === "best_bid_ask") {
    return [{ asset_id: msg.asset_id, best_bid: msg.best_bid, best_ask: msg.best_ask, spread: msg.spread, time }];
  }
  if (endpoint === "tick_size_change" && msg.event_type === "tick_size_change") {
    return [{ asset_id: msg.asset_id, old_tick_size: msg.old_tick_size, new_tick_size: msg.new_tick_size, time }];
  }
  if (endpoint === "candlesticks" && (msg.event_type === "last_trade_price" || msg.event_type === "price_change")) {
    const price = msg.price ?? msg.price_changes?.[0]?.price;
    return [{ asset_id: msg.asset_id || msg.price_changes?.[0]?.asset_id, price, time }];
  }
  return [];
}

function maxRow(cells) {
  let max = -1;
  for (const key of Object.keys(cells || {})) {
    const row = Number(String(key).split(",")[1]);
    if (Number.isFinite(row)) max = Math.max(max, row);
  }
  return max;
}

async function getJson(url, signal) {
  const res = await fetch(url, { credentials: "same-origin", headers: { Accept: "application/json" }, signal });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body?.error || body?.message || `Request failed (${res.status})`);
  }
  return body;
}
