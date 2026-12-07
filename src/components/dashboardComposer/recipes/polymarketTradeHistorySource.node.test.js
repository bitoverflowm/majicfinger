import assert from "node:assert/strict";
import test from "node:test";
import {
  shouldContinuePolymarketTradePages,
  unpackPolymarketTradesPage,
  pullPolymarketTradeHistory,
  planTradeSources,
  polymarketTradeHistoryLooksShort,
  polymarketTradeNotional,
} from "./polymarketTradeHistorySource.js";

test("shouldContinuePolymarketTradePages follows next_cursor and honors has_more", () => {
  assert.equal(shouldContinuePolymarketTradePages({ cursor: "", next: "c2", hasMore: true }), true);
  assert.equal(shouldContinuePolymarketTradePages({ cursor: "c1", next: "c2", hasMore: null }), true);
  // Short/empty pages are not EOF when a cursor remains (Data API v2).
  assert.equal(shouldContinuePolymarketTradePages({ cursor: "c1", next: "c2", hasMore: true }), true);
  assert.equal(shouldContinuePolymarketTradePages({ cursor: "c1", next: "", hasMore: true }), false);
  assert.equal(shouldContinuePolymarketTradePages({ cursor: "c1", next: "c1", hasMore: true }), false);
  assert.equal(shouldContinuePolymarketTradePages({ cursor: "c1", next: "c2", hasMore: false }), false);
});

test("unpackPolymarketTradesPage reads cursor and has_more", () => {
  const packed = unpackPolymarketTradesPage({
    data: [{ timestamp: 1 }, null, { timestamp: 2 }],
    pagination: { next_cursor: "abc", has_more: true },
  });
  assert.equal(packed.page.length, 2);
  assert.equal(packed.next, "abc");
  assert.equal(packed.hasMore, true);

  const done = unpackPolymarketTradesPage({ data: [], pagination: { next_cursor: null, has_more: false } });
  assert.equal(done.next, "");
  assert.equal(done.hasMore, false);
});

test("polymarketTradeHistoryLooksShort flags large volume gaps only", () => {
  assert.equal(polymarketTradeNotional([{ size: 10 }, { size: "20.5" }]), 30.5);
  assert.equal(polymarketTradeHistoryLooksShort({ rows: [{ size: 100 }], volume: 1000 }), false);
  assert.equal(polymarketTradeHistoryLooksShort({ rows: [{ size: 100 }], volume: 100000 }), true);
  assert.equal(polymarketTradeHistoryLooksShort({ rows: [{ size: 40000 }], volume: 42737 }), false);
});

test("live trade paging omits end, keeps limit stable, and walks past short pages", async () => {
  const times = Array.from({ length: 250 }, (_, index) => 1_000_000 - index);
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const href = String(url);
    const search = new URL(href, "http://local.test").searchParams;
    assert.equal(search.get("query"), "getTradesByMarket");
    calls.push({
      cursor: search.get("cursor") || "",
      end: search.get("end") || "",
      limit: search.get("limit") || "",
    });
    const offset = Number(search.get("cursor") || 0);
    // First page intentionally short (simulates load) but still has_more + next_cursor.
    const pageSize = offset === 0 ? 18 : 100;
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
          price: 0.5,
          size: 1,
          transaction_hash: `0x${timestamp}`,
          proxy_wallet: "0xabc",
        })),
        pagination: {
          next_cursor: hasMore ? String(nextOffset) : null,
          has_more: hasMore,
        },
      }),
    };
  };

  try {
    const meta = {
      conditionId: "0x" + "ab".repeat(32),
      marketId: "1",
      title: "Giants vs 49ers",
      slug: "giants-49ers",
      tokenIds: ["1", "2"],
      outcomes: ["Yes", "No"],
      openMs: Date.UTC(2026, 5, 1),
      closed: false,
      volume: 250,
    };
    const plan = planTradeSources(meta);
    assert.equal(plan.kind, "live");
    const pulled = await pullPolymarketTradeHistory(meta, plan);
    assert.equal(pulled.rows.length, 250);
    assert.equal(pulled.truncated, false);
    assert.ok(calls.length >= 3, `expected multiple pages, got ${calls.length}`);
    assert.ok(
      calls.every((call) => call.end === ""),
      "condition walks must not send end (Data API ignores it; filter changes re-anchor)",
    );
    assert.ok(
      calls.every((call) => call.limit === calls[0].limit),
      "limit must stay stable across pages so the feed does not re-anchor",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("full-page EOF without next_cursor marks truncated for hydrate retry", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    headers: { get: () => null },
    json: async () => ({
      data: Array.from({ length: 1000 }, (_, index) => ({
        timestamp: 2_000_000 - index,
        token_id: "1",
        side: "BUY",
        price: 0.5,
        size: 1,
        transaction_hash: `0x${index}`,
        proxy_wallet: "0xabc",
      })),
      pagination: { next_cursor: null, has_more: false },
    }),
  });
  try {
    const meta = {
      conditionId: "0x" + "ef".repeat(32),
      marketId: "2",
      title: "High volume",
      tokenIds: ["1", "2"],
      outcomes: ["Yes", "No"],
      openMs: Date.UTC(2026, 6, 1),
      closed: false,
    };
    const pulled = await pullPolymarketTradeHistory(meta, planTradeSources(meta));
    assert.equal(pulled.rows.length, 1000);
    assert.equal(pulled.truncated, true);
    assert.equal(pulled.incompleteReason, "full-page-eof");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
