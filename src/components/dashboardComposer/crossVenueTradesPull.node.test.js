import assert from "node:assert/strict";
import test from "node:test";
import {
  CROSS_VENUE_TRADE_JOIN_IDS,
  backfillCrossVenueTrades,
  resolveCrossVenueTradeMarkets,
  wantsCrossVenueTrades,
} from "./crossVenueTradesPull.js";

test("wantsCrossVenueTrades detects Kalshi and Polymarket trade join ids", () => {
  assert.equal(wantsCrossVenueTrades(new Set(["trades"])), true);
  assert.equal(wantsCrossVenueTrades(new Set(["getTradesByMarket"])), true);
  assert.equal(wantsCrossVenueTrades(["trades", "orderbook"]), true);
  assert.equal(wantsCrossVenueTrades(new Set(["orderbook", "candlesticks"])), false);
  assert.equal(wantsCrossVenueTrades(null), false);
  assert.ok(CROSS_VENUE_TRADE_JOIN_IDS.has("trades"));
  assert.ok(CROSS_VENUE_TRADE_JOIN_IDS.has("getTradesByMarket"));
});

test("resolveCrossVenueTradeMarkets uses seed + match for both venues", () => {
  const fromKalshi = resolveCrossVenueTradeMarkets({
    sourceVenue: "kalshi",
    seed: { ticker: "KXTEST-1", title: "Seed Kalshi", open_time: "2026-01-01T00:00:00Z" },
    match: {
      venue: "polymarket",
      pick: {
        conditionId: "0xabc",
        slug: "test-market",
        title: "Poly match",
        tokenIds: ["1", "2"],
        outcomes: ["Yes", "No"],
      },
    },
  });
  assert.equal(fromKalshi.kalshiMeta.ticker, "KXTEST-1");
  assert.equal(fromKalshi.polyPick.conditionId, "0xabc");
  assert.deepEqual(fromKalshi.polyPick.tokenIds, ["1", "2"]);

  const fromPoly = resolveCrossVenueTradeMarkets({
    sourceVenue: "polymarket",
    seed: {
      conditionId: "0xseed",
      slug: "seed-market",
      title: "Seed Poly",
      tokenIds: ["9", "8"],
      outcomes: ["Yes", "No"],
    },
    match: { venue: "kalshi", ticker: "KXOTHER-2", title: "Kalshi match" },
  });
  assert.equal(fromPoly.kalshiMeta.ticker, "KXOTHER-2");
  assert.equal(fromPoly.polyPick.conditionId, "0xseed");
});

test("backfillCrossVenueTrades still loads lifetime after a short non-truncated recent window", async () => {
  const times = Array.from({ length: 80 }, (_, index) => 2_000_000 - index);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const href = String(url);
    if (!href.includes("getTradesByMarket")) {
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({}) };
    }
    const search = new URL(href, "http://local.test").searchParams;
    const offset = Number(search.get("cursor") || 0);
    const pageSize = 40;
    const slice = times.slice(offset, offset + pageSize);
    const nextOffset = offset + slice.length;
    const hasMore = nextOffset < times.length;
    return {
      ok: true,
      status: 200,
      headers: { get: () => null },
      json: async () => ({
        data: slice.map((timestamp) => ({
          timestamp,
          token_id: "1",
          side: "BUY",
          price: 0.4,
          size: 2,
          transaction_hash: `0x${timestamp}`,
          proxy_wallet: "0xabc",
        })),
        pagination: { next_cursor: hasMore ? String(nextOffset) : null, has_more: hasMore },
      }),
    };
  };

  try {
    const polyPick = {
      conditionId: "0x" + "cd".repeat(32),
      entityId: "99",
      title: "Giants vs 49ers",
      slug: "giants-49ers",
      tokenIds: ["1", "2"],
      outcomes: ["Yes", "No"],
      openMs: Date.UTC(2026, 8, 1),
      closed: false,
    };
    const recent = [
      {
        venue: "polymarket",
        rows: times.slice(0, 18).map((timestamp) => ({ timestamp: String(timestamp) })),
        truncated: false,
        columns: [{ id: "timestamp", title: "Time" }],
      },
    ];
    const stages = [];
    const filled = await backfillCrossVenueTrades({
      recent,
      polyPick,
      kalshiMeta: null,
      backfillLimit: 500000,
      onRows: async (venue, partial) => {
        stages.push({ venue, count: (partial.rows || []).length, truncated: partial.truncated });
      },
    });
    assert.equal(filled.length, 1);
    assert.equal(filled[0].rows.length, 80);
    assert.equal(filled[0].truncated, false);
    assert.ok(stages.some((stage) => stage.venue === "polymarket" && stage.count === 80));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
