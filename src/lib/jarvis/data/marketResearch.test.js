import test from "node:test";
import assert from "node:assert/strict";
import { searchMarkets } from "./identity.js";
import { listMarkets, rankMarkets } from "./marketList.js";
import { capabilityForControl } from "../platform/bindings.js";
import { buildOperationalHandbook, handbookPromptText } from "../contract/handbook.js";
import { capabilityContract } from "../core/capabilitySchemas.js";
import { queryIntegration } from "./integrationQuery.js";
import { queryDataset } from "./query.js";

test("keyword search applies venue and keeps volume fields", async () => {
  let polyCalls = 0;
  const result = await searchMarkets(
    { args: { query: "cpi", venue: "kalshi", limit: 3 }, capabilityId: "research.search_markets", commandId: "search-1" },
    {
      searchPolymarket: async () => {
        polyCalls += 1;
        return [];
      },
      searchKalshi: async () => [
        { ticker: "KXCPI", title: "CPI", event_ticker: "KXCPI", volume_24h: 12, status: "open" },
      ],
    },
  );
  assert.equal(polyCalls, 0);
  assert.equal(result.status, "success");
  assert.equal(result.data.markets[0].volume24hr, 12);
});

test("list markets requires a venue and does not invent a keyword", async () => {
  const missing = await listMarkets({ args: {}, capabilityId: "research.list_markets", commandId: "list-1" });
  assert.equal(missing.status, "needs_clarification");
});

test("six-hour rank does not substitute 24h volume", async () => {
  const calls = [];
  const result = await rankMarkets(
    {
      args: { venue: "both", windowHours: 6, limit: 5, timeZone: "Asia/Kathmandu" },
      actor: { timezone: "Asia/Kathmandu" },
      capabilityId: "research.rank_markets",
      commandId: "rank-1",
    },
    {
      nowMs: Date.parse("2026-12-31T18:00:00.000Z"),
      fetchJson: async (url) => {
        calls.push(url);
        if (url.includes("gamma-api")) {
          return [
            {
              id: "1",
              conditionId: "0xabc",
              question: "Poly market",
              volume24hr: 90,
              volume: 100,
              closed: false,
            },
          ];
        }
        return {
          markets: [{ ticker: "KX1", yes_sub_title: "Kalshi market", volume_24h_fp: "40", volume_fp: "80", status: "open" }],
          cursor: "more",
        };
      },
    },
  );
  assert.equal(result.status, "partial");
  assert.equal(result.data.exact.length, 0);
  assert.equal(result.data.limitations.length, 2);
  assert.equal(result.data.window.startUtc, "2026-12-31T12:00:00.000Z");
  assert.equal(result.data.window.endUtc, "2026-12-31T18:00:00.000Z");
  assert.match(result.data.window.startLocal, /Dec|2026/);
  for (const alt of result.data.qualifiedAlternatives) {
    assert.equal(alt.qualified, true);
    assert.equal(alt.measuredWindowHours, 24);
    assert.match(alt.warning, /not volume over the requested 6 hours/);
  }
  const kalshi = result.data.qualifiedAlternatives.find((row) => row.venue === "kalshi");
  assert.equal(kalshi.coverage.complete, false);
  assert.ok(calls.some((url) => url.includes("order=volume24hr")));
});

test("activity ranking is not bound to keyword search", () => {
  assert.equal(
    capabilityForControl({ kind: "mcp", family: "mcp", id: "mcp.call.get_most_active_markets" }),
    "research.rank_markets",
  );
});

test("handbook is generated from Polymarket listMarkets parameters", () => {
  const handbook = buildOperationalHandbook();
  const keys = handbook.operations["research.list_markets"].canonical.polymarket.parameters.map((row) => row.key);
  assert.ok(keys.includes("order"));
  assert.ok(keys.includes("limit"));
  assert.ok(handbook.operations["research.list_markets"].canonical.polymarket.responseFields.includes("volume24hr"));
  assert.equal(handbook.operations["research.list_markets"].canonical.polymarket.responseFields.includes("volume6hr"), false);
  assert.match(handbookPromptText(), /research.rank_markets/);
  assert.match(handbookPromptText(), /Executable formula functions: SUM/);
  assert.match(handbookPromptText(), /data.sort/);
  assert.equal(handbook.operations.formulas.runtimeFunctions.some((row) => row.name === "SUMIF"), false);
  assert.ok(handbook.operations["data.integration_query"].binance.pairs.includes("btcusdt"));
  const schema = capabilityContract("research.rank_markets").inputSchema.properties;
  assert.ok(schema.windowHours);
  assert.ok(schema.metric);
  assert.ok(schema.metric.enum.includes("price_change"));
});

test("integration query honors order and field projection", async () => {
  const calls = [];
  const result = await queryIntegration(
    {
      actor: { userId: "fixture-user" },
      capabilityId: "data.integration_query",
      commandId: "integration-1",
      args: {
        integrationId: "polymarket",
        operation: "listMarkets",
        order: "volume24hr",
        limit: 2,
        fields: ["conditionId", "question", "volume24hr"],
      },
    },
    {
      fetchJson: async (url) => {
        calls.push(url);
        return [{ conditionId: "0xabc", question: "Fixture", volume24hr: 9, slug: "hidden" }];
      },
      store: {
        async put(record) {
          return { ...record, revision: 1, rowCount: record.rows.length };
        },
      },
    },
  );
  assert.equal(result.status, "success");
  assert.match(calls[0], /order=volume24hr/);
  assert.deepEqual(result.data.preview[0], { conditionId: "0xabc", question: "Fixture", volume24hr: 9 });
});

test("broken playground trades and unavailable sources stay unavailable", async () => {
  const broken = await queryIntegration({
    actor: { userId: "fixture-user" },
    args: { integrationId: "polymarket", operation: "getTradesByMarket", market: "0xabc" },
    capabilityId: "data.integration_query",
    commandId: "integration-2",
  });
  assert.equal(broken.status, "unavailable");
  const future = await queryIntegration({
    actor: { userId: "fixture-user" },
    args: { integrationId: "noaa", operation: "list" },
    capabilityId: "data.integration_query",
    commandId: "integration-3",
  });
  assert.equal(future.status, "unavailable");
});

test("catalog preview refuses a time window it does not apply", async () => {
  const result = await queryDataset({
    actor: { userId: "fixture-user" },
    capabilityId: "data.query",
    commandId: "query-time",
    args: { catalogId: "polymarket.trades", condition_id: "0xabc", start_utc: "2026-12-31T12:00:00Z" },
  });
  assert.equal(result.status, "unavailable");
  assert.equal(result.errorCode, "time_window_not_applied");
});

test("integration query sends playground event filters", async () => {
  const calls = [];
  const result = await queryIntegration(
    {
      actor: { userId: "fixture-user" },
      capabilityId: "data.integration_query",
      commandId: "integration-events",
      args: { integrationId: "polymarket", operation: "listEvents", tag_slug: "sports", limit: 3 },
    },
    {
      fetchJson: async (url) => {
        calls.push(url);
        return [{ id: "10", title: "Fixture event" }];
      },
      store: {
        async put(record) {
          return { ...record, revision: 1, rowCount: record.rows.length };
        },
      },
    },
  );
  assert.equal(result.status, "success");
  assert.match(calls[0], /tag_slug=sports/);
});

test("Kalshi trade query keeps observation time bounds", async () => {
  const calls = [];
  const result = await queryIntegration(
    {
      actor: { userId: "fixture-user" },
      capabilityId: "data.integration_query",
      commandId: "integration-trades",
      args: { integrationId: "kalshiLive", operation: "trades", ticker: "KXTEST", min_ts: 100, max_ts: 200 },
    },
    {
      fetchJson: async (url) => {
        calls.push(url);
        return { trades: [{ ticker: "KXTEST", count: 2 }], cursor: "" };
      },
      store: {
        async put(record) {
          return { ...record, revision: 1, rowCount: record.rows.length };
        },
      },
    },
  );
  assert.equal(result.status, "success");
  assert.match(calls[0], /min_ts=100/);
  assert.match(calls[0], /max_ts=200/);
});

test("historical integration query needs a market identity", async () => {
  const result = await queryIntegration({
    actor: { userId: "fixture-user" },
    capabilityId: "data.integration_query",
    commandId: "integration-hist",
    args: { integrationId: "polymarketHistorical", operation: "trades", start_utc: "2026-12-31T12:00:00Z" },
  });
  assert.equal(result.status, "needs_clarification");
});

test("retired live-volume route stays unavailable", async () => {
  const result = await queryIntegration(
    {
      actor: { userId: "fixture-user" },
      capabilityId: "data.integration_query",
      commandId: "integration-live-volume",
      args: { integrationId: "polymarket", operation: "getLiveVolume", id: "16183" },
    },
    {
      fetchJson: async () => {
        throw new Error('{"error":"Data API v1 has been retired"}');
      },
    },
  );
  assert.equal(result.status, "unavailable");
  assert.match(result.explanation, /retired/);
});

test("Binance stream is not advertised as a one-shot query", async () => {
  const result = await queryIntegration({
    actor: { userId: "fixture-user" },
    capabilityId: "data.integration_query",
    commandId: "integration-binance",
    args: { integrationId: "binance", operation: "snapshot" },
  });
  assert.equal(result.status, "unavailable");
  const described = await queryIntegration({
    actor: { userId: "fixture-user" },
    capabilityId: "data.integration_query",
    commandId: "integration-binance-describe",
    args: { integrationId: "binance", operation: "describe", symbol: "btcusdt" },
  });
  assert.equal(described.status, "success");
  assert.equal(described.data.symbol, "btcusdt");
  assert.ok(described.data.pairs.some((pair) => pair.id === "btcusdt"));
  assert.match(described.explanation, /not a price snapshot/);
});

test("catalog preview forwards wallet and interval arguments", async () => {
  let seen = null;
  const result = await queryDataset(
    {
      actor: { userId: "fixture-user" },
      capabilityId: "data.query",
      commandId: "query-wallet",
      args: { catalogId: "polymarket.trader_positions", proxy_wallet: "0xabc", interval: "1h", limit: 4 },
    },
    {
      resolveDatasetPull: async (_id, args) => {
        seen = args;
        return { meta: { id: "polymarket.trader_positions", venue: "polymarket" }, rows: [{ proxy_wallet: "0xabc" }], title: "Positions" };
      },
      store: {
        async put(record) {
          return { ...record, revision: 1, rowCount: record.rows.length };
        },
      },
    },
  );
  assert.equal(result.status, "success");
  assert.equal(seen.proxy_wallet, "0xabc");
  assert.equal(seen.interval, "1h");
});

test("Kalshi price-change ranking stays a limitation", async () => {
  const result = await rankMarkets({
    args: { venue: "kalshi", metric: "price_change", windowHours: 24, limit: 5 },
    capabilityId: "research.rank_markets",
    commandId: "rank-kalshi-price",
  });
  assert.equal(result.status, "unavailable");
  assert.equal(result.data.exact.length, 0);
  assert.match(result.data.limitations[0].reason, /previous price/);
});

test("price-change ranking uses the matching Polymarket field", async () => {
  const calls = [];
  const result = await rankMarkets(
    {
      args: { venue: "polymarket", metric: "price_change", windowHours: 24, limit: 2 },
      capabilityId: "research.rank_markets",
      commandId: "rank-price",
    },
    {
      fetchJson: async (url) => {
        calls.push(url);
        return [{ conditionId: "0x1", question: "Moved", oneDayPriceChange: 0.2, volume24hr: 1 }];
      },
    },
  );
  assert.equal(result.status, "success");
  assert.match(calls[0], /order=oneDayPriceChange/);
  assert.equal(result.data.exact[0].rows[0].rankedField, "oneDayPriceChange");
});
