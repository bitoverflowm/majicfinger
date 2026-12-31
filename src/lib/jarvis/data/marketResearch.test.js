import test from "node:test";
import assert from "node:assert/strict";
import { searchMarkets } from "./identity.js";
import { listMarkets, rankMarkets } from "./marketList.js";
import { capabilityForControl } from "../platform/bindings.js";
import { buildOperationalHandbook, handbookPromptText } from "../contract/handbook.js";
import { capabilityContract } from "../core/capabilitySchemas.js";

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
  const schema = capabilityContract("research.rank_markets").inputSchema.properties;
  assert.ok(schema.windowHours);
  assert.ok(schema.metric);
});
