import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { AthenaClient } from "@aws-sdk/client-athena";
import { fetchHistoricalData } from "./historical.js";
import { parseRange } from "./historicalCommon.js";

const CONDITION = `0x${"a".repeat(64)}`;
const YES = "1".repeat(30);
const NO = "2".repeat(30);
const OLD = Date.parse("2024-11-05T12:00:00Z") / 1000;
const NEW = Date.parse("2026-03-01T12:00:00Z") / 1000;

let originalFetch;
let originalSend;
let env;

beforeEach(() => {
  originalFetch = globalThis.fetch;
  originalSend = AthenaClient.prototype.send;
  env = { ...process.env };
  delete process.env.DATA_LAKE_ATHENA_DATABASE;
  delete process.env.DATA_LAKE_ATHENA_DATABASE_KALSHI;
  delete process.env.DATA_LAKE_ATHENA_OUTPUT_S3_URI;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  AthenaClient.prototype.send = originalSend;
  process.env = env;
});

function enableLake() {
  process.env.DATA_LAKE_ATHENA_DATABASE = "poly";
  process.env.DATA_LAKE_ATHENA_DATABASE_KALSHI = "kalshi";
  process.env.DATA_LAKE_ATHENA_OUTPUT_S3_URI = "s3://test/results/";
}

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function polyMarket(overrides = {}) {
  return {
    id: "1",
    conditionId: CONDITION,
    question: "Will Donald Trump win the 2024 US Presidential Election?",
    slug: "trump-2024",
    closed: true,
    startDate: "2024-01-01T00:00:00Z",
    closedTime: "2024-11-06 15:17:41+00",
    outcomes: '["Yes","No"]',
    outcomePrices: '["1","0"]',
    clobTokenIds: JSON.stringify([YES, NO]),
    volume: "1000",
    ...overrides,
  };
}

function polyTrade(i, timestamp = OLD - i) {
  return { timestamp, side: "BUY", outcome: "Yes", price: 0.6, size: 10, proxy_wallet: "0xabc", transaction_hash: `0x${i}`, token_id: YES };
}

function kalshiTrade(id, timestamp) {
  return {
    trade_id: id,
    ticker: "PRES-2024-DJT",
    created_time: new Date(timestamp * 1000).toISOString(),
    count_fp: "5.00",
    yes_price_dollars: "0.7000",
    no_price_dollars: "0.3000",
    taker_side: "yes",
  };
}

function mockFetch(routes) {
  const calls = [];
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    calls.push(url);
    for (const [match, handler] of routes) {
      if (match(url)) return handler(url);
    }
    return json({ error: `unexpected ${url.pathname}` }, 404);
  };
  return calls;
}

const path = (p) => (url) => url.pathname === p;

function mockAthena(rows, { fail = false } = {}) {
  const queries = [];
  AthenaClient.prototype.send = async function (command) {
    const name = command.constructor.name;
    if (name === "StartQueryExecutionCommand") {
      queries.push(command.input);
      return { QueryExecutionId: `q${queries.length}` };
    }
    if (name === "GetQueryExecutionCommand") {
      return { QueryExecution: { Status: fail ? { State: "FAILED", StateChangeReason: "archive failed" } : { State: "SUCCEEDED" } } };
    }
    if (name === "GetQueryResultsCommand") {
      const columns = Object.keys(rows[0] || { empty: "" });
      const token = Number(command.input.NextToken || 0);
      const slice = rows.slice(token, token + 2);
      const data = slice.map((r) => ({ Data: columns.map((c) => ({ VarCharValue: String(r[c]) })) }));
      if (!token) data.unshift({ Data: columns.map((c) => ({ VarCharValue: c })) });
      return {
        ResultSet: { ResultSetMetadata: { ColumnInfo: columns.map((Name) => ({ Name })) }, Rows: data },
        ...(token + 2 < rows.length ? { NextToken: String(token + 2) } : {}),
      };
    }
    throw new Error(`unexpected AWS command ${name}`);
  };
  return queries;
}

async function collect(args) {
  let result = await fetchHistoricalData(args);
  const rows = result.datasets.map((d) => [...d.rows]);
  const warnings = [...result.warnings];
  let calls = 1;
  while (result.state.jobs.some((j) => !j.done) && calls < 30) {
    result = await fetchHistoricalData({}, JSON.parse(JSON.stringify(result.state)));
    for (const d of result.datasets) rows[result.state.jobs.indexOf(d.job)].push(...d.rows);
    warnings.push(...result.warnings);
    calls += 1;
  }
  return { result, rows, warnings, calls };
}

test("date-only ranges include the entire ending UTC day", () => {
  const r = parseRange("2024-11-05", "2024-11-05");
  assert.equal(r.start, Date.parse("2024-11-05T00:00:00Z") / 1000);
  assert.ok(r.end > Date.parse("2024-11-05T23:59:59Z") / 1000);
  assert.throws(() => parseRange("bad", null), /start_utc/);
  assert.throws(() => parseRange("2024-11-06", "2024-11-05"), /before/);
});

test("natural-language pull reads both venues and continues without losing trades", async () => {
  const poly = [0, 1, 2, 3, 4].map((i) => polyTrade(i));
  const calls = mockFetch([
    [path("/public-search"), () => json({ events: [{ title: "Presidential Election Winner 2024", slug: "presidential-election-winner-2024", markets: [polyMarket()] }] })],
    [path("/v1/search/series"), () => json({ current_page: [] })],
    [path("/trade-api/v2/historical/markets"), (url) =>
      json({
        markets: url.searchParams.get("series_ticker") === "PRES"
          ? [{ ticker: "PRES-2024-DJT", event_ticker: "PRES-2024", title: "Will Donald Trump win the Presidency?", yes_sub_title: "Donald Trump", status: "finalized", result: "yes", open_time: "2024-10-04T00:00:00Z", close_time: "2025-01-20T00:00:00Z", volume_fp: "1000" }]
          : [],
      })],
    [path("/trade-api/v2/historical/markets/PRES-2024-DJT"), () =>
      json({ market: { ticker: "PRES-2024-DJT", event_ticker: "PRES-2024", title: "Will Donald Trump win the Presidency?", status: "finalized", result: "yes", open_time: "2024-10-04T00:00:00Z", close_time: "2025-01-20T00:00:00Z" } })],
    [path("/v2/trades"), (url) =>
      url.searchParams.get("cursor")
        ? json({ data: poly.slice(3), pagination: { has_more: false } })
        : json({ data: poly.slice(0, 3), pagination: { has_more: true, next_cursor: "p2" } })],
    [path("/trade-api/v2/historical/trades"), () => json({ trades: [kalshiTrade("k1", OLD), kalshiTrade("k2", OLD - 1)], cursor: "" })],
  ]);

  const out = await collect({ query: "give me all historical trades for Trump election market", limit: 2 });
  assert.deepEqual(out.rows[0].map((r) => r.transaction_hash), ["0x0", "0x1", "0x2", "0x3", "0x4"]);
  assert.deepEqual(out.rows[1].map((r) => r.trade_id), ["k1", "k2"]);
  assert.ok(out.result.state.jobs.every((j) => j.done));
  assert.ok(calls.some((u) => u.pathname === "/public-search" && u.searchParams.get("keep_closed_markets") === "1"));
});

test("Polymarket history combines recent trades with archived fills", async () => {
  enableLake();
  const market = polyMarket({ closed: false, closedTime: null, endDate: "2027-01-01T00:00:00Z" });
  mockFetch([
    [path("/markets"), () => json([market])],
    [path("/v2/trades"), () => json({ data: [polyTrade(1, NEW), polyTrade(2, OLD)], pagination: { has_more: false } })],
  ]);
  const queries = mockAthena([
    { block_number: 3, log_index: 1, transaction_hash: "abc", maker: "0xM", taker: "0xT", maker_asset_id: YES, taker_asset_id: "0", maker_amount: 10000000, taker_amount: 4000000, fee: 0, trade_time: OLD },
    { block_number: 2, log_index: 1, transaction_hash: "def", maker: "0xM", taker: "0xT", maker_asset_id: "0", taker_asset_id: NO, maker_amount: 3000000, taker_amount: 10000000, fee: 0, trade_time: OLD - 1 },
    { block_number: 1, log_index: 1, transaction_hash: "123", maker: "0xM", taker: "0xT", maker_asset_id: YES, taker_asset_id: "0", maker_amount: 2000000, taker_amount: 1000000, fee: 0, trade_time: OLD - 2 },
  ]);

  const out = await collect({ condition_id: CONDITION, limit: 2 });
  assert.deepEqual(out.rows[0].map((r) => r.transaction_hash), ["0x1", "0xabc", "0xdef", "0x123"]);
  assert.equal(out.rows[0][1].price, 0.4);
  assert.equal(out.rows[0][1].side, "BUY");
  assert.equal(out.rows[0][2].outcome, "No");
  assert.equal(out.rows[0][2].side, "SELL");
  assert.equal(queries.length, 1);
  assert.match(queries[0].QueryString, /"blocks"/);
});

test("Kalshi archive is used for settled markets and falls back when it fails", async () => {
  enableLake();
  const routes = [
    [path("/trade-api/v2/historical/markets/PRES-2024-DJT"), () =>
      json({ market: { ticker: "PRES-2024-DJT", event_ticker: "PRES-2024", title: "Trump", status: "finalized", result: "yes", open_time: "2024-10-04T00:00:00Z", close_time: "2025-01-20T00:00:00Z" } })],
    [path("/trade-api/v2/historical/trades"), () => json({ trades: [kalshiTrade("api", OLD)], cursor: "" })],
  ];
  mockFetch(routes);
  const queries = mockAthena([{ trade_id: "lake", ticker: "PRES-2024-DJT", count: 3, yes_price: 55, no_price: 45, taker_side: "yes", trade_time: OLD }]);
  const archived = await fetchHistoricalData({ ticker: "PRES-2024-DJT" });
  assert.equal(archived.datasets[0].rows[0].trade_id, "lake");
  assert.equal(archived.datasets[0].rows[0].price, 0.55);
  assert.equal(archived.datasets[0].status, "complete");
  assert.equal(queries[0].QueryExecutionContext.Database, "kalshi");

  mockAthena([], { fail: true });
  const fallback = await fetchHistoricalData({ ticker: "PRES-2024-DJT" });
  assert.equal(fallback.datasets[0].rows[0].trade_id, "api");
  assert.equal(fallback.datasets[0].status, "complete");
  assert.match(fallback.warnings.join(" "), /archive failed/);
});

test("Kalshi live and historical trades are merged without duplicates across pages", async () => {
  mockFetch([
    [path("/trade-api/v2/markets/PRES-2024-DJT"), () =>
      json({ market: { ticker: "PRES-2024-DJT", event_ticker: "PRES-2024", title: "Trump", status: "active", open_time: "2024-10-04T00:00:00Z" } })],
    [path("/trade-api/v2/historical/cutoff"), () => json({ trades_created_ts: "2026-03-01T00:00:00Z" })],
    [path("/trade-api/v2/markets/trades"), () => json({ trades: [kalshiTrade("a", NEW + 10), kalshiTrade("b", NEW)], cursor: "" })],
    [path("/trade-api/v2/historical/trades"), () => json({ trades: [kalshiTrade("b", NEW), kalshiTrade("c", NEW), kalshiTrade("d", OLD)], cursor: "" })],
  ]);
  const out = await collect({ ticker: "PRES-2024-DJT", limit: 1 });
  assert.deepEqual(out.rows[0].map((r) => r.trade_id), ["a", "b", "c", "d"]);
});

test("one venue failing does not prevent the other venue from returning data", async () => {
  mockFetch([
    [path("/public-search"), () => json({ error: "bad request" }, 400)],
    [path("/v1/search/series"), () =>
      json({ current_page: [{ event_ticker: "FED-24", event_title: "Fed decision", markets: [{ ticker: "FED-24-A", title: "Fed decision", result: "yes", volume: 10 }] }] })],
    [path("/trade-api/v2/historical/markets/FED-24-A"), () =>
      json({ market: { ticker: "FED-24-A", event_ticker: "FED-24", title: "Fed decision", status: "finalized", result: "yes" } })],
    [path("/trade-api/v2/historical/trades"), () => json({ trades: [{ ...kalshiTrade("f", OLD), ticker: "FED-24-A" }], cursor: "" })],
  ]);
  const out = await fetchHistoricalData({ query: "Fed decision" });
  assert.equal(out.datasets.length, 1);
  assert.equal(out.datasets[0].rows.length, 1);
  assert.match(out.warnings.join(" "), /Polymarket market lookup failed/);
});
