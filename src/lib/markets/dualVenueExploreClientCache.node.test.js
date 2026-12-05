import assert from "node:assert/strict";
import {
  clearDualVenueExploreClientCache,
  fetchDualVenueExploreCached,
} from "./dualVenueExploreClientCache.js";

clearDualVenueExploreClientCache();

{
  let calls = 0;
  const fetcher = async () => {
    calls += 1;
    return { markets: [{ id: "a" }], calls };
  };
  const first = await fetchDualVenueExploreCached("feed=volume", { fetcher, ttlMs: 60_000 });
  const second = await fetchDualVenueExploreCached("feed=volume", { fetcher, ttlMs: 60_000 });
  assert.equal(calls, 1, "second call should hit cache");
  assert.equal(first.markets[0].id, "a");
  assert.equal(second.markets[0].id, "a");
}

{
  clearDualVenueExploreClientCache();
  let calls = 0;
  const fetcher = async () => {
    calls += 1;
    return { markets: [] };
  };
  await fetchDualVenueExploreCached("feed=empty", { fetcher, ttlMs: 60_000 });
  await fetchDualVenueExploreCached("feed=empty", { fetcher, ttlMs: 60_000 });
  assert.equal(calls, 2, "empty markets must not stick in cache");
}

{
  clearDualVenueExploreClientCache();
  let calls = 0;
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const fetcher = async () => {
    calls += 1;
    await gate;
    return { markets: [{ id: "b" }] };
  };
  const p1 = fetchDualVenueExploreCached("feed=liquidity", { fetcher, ttlMs: 60_000 });
  const p2 = fetchDualVenueExploreCached("feed=liquidity", { fetcher, ttlMs: 60_000 });
  release();
  const [a, b] = await Promise.all([p1, p2]);
  assert.equal(calls, 1, "inflight requests should dedupe");
  assert.equal(a.markets[0].id, "b");
  assert.equal(b.markets[0].id, "b");
}

{
  // Aborting one waiter must not cancel the shared fetch for the other.
  clearDualVenueExploreClientCache();
  let calls = 0;
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const fetcher = async () => {
    calls += 1;
    await gate;
    return { markets: [{ id: "c" }] };
  };
  const ac1 = new AbortController();
  const p1 = fetchDualVenueExploreCached("feed=abort", { fetcher, signal: ac1.signal, ttlMs: 60_000 });
  const p2 = fetchDualVenueExploreCached("feed=abort", { fetcher, ttlMs: 60_000 });
  ac1.abort();
  await assert.rejects(p1, (err) => err?.name === "AbortError");
  release();
  const body = await p2;
  assert.equal(calls, 1);
  assert.equal(body.markets[0].id, "c");
}

console.log("dualVenueExploreClientCache.node.test.js: ok");
