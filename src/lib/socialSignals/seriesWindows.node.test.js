import assert from "node:assert/strict";
import {
  contractLifecycle,
  equivalentSeriesContract,
  nextSeriesWindow,
  normalizePolymarketSeries,
  seriesCadenceLabel,
} from "./seriesWindows.js";

assert.equal(
  normalizePolymarketSeries({
    seriesSlug: "btc-up-or-down-15m",
    slug: "btc-updown-15m-1797844500",
  }),
  null,
);
assert.deepEqual(
  normalizePolymarketSeries({
    series: [{ id: "10192", slug: "btc-up-or-down-15m", title: "BTC Up or Down 15m", recurrence: "15m" }],
  }),
  { id: "10192", slug: "btc-up-or-down-15m", title: "BTC Up or Down 15m", recurrence: "15m" },
);
assert.equal(seriesCadenceLabel("fifteen_min"), "15-minute");
assert.equal(seriesCadenceLabel("15m"), "15-minute");
assert.equal(seriesCadenceLabel(""), "");

const now = Date.parse("2026-12-21T09:20:00Z");
assert.equal(
  contractLifecycle(
    { venue: "kalshi", tradingStatus: "active", closeAt: "2026-12-21T09:30:00Z", openAt: "2026-12-21T09:15:00Z", yesPrice: 0.99 },
    now,
  ).phase,
  "open",
);
assert.equal(
  contractLifecycle(
    { venue: "kalshi", tradingStatus: "closed", closeAt: "2026-12-21T09:15:00Z", result: "", yesPrice: 0.99 },
    Date.parse("2026-12-21T09:16:00Z"),
  ).phase,
  "awaiting",
);
assert.equal(
  contractLifecycle(
    { venue: "kalshi", tradingStatus: "finalized", closeAt: "2026-12-21T09:15:00Z", result: "yes", yesPrice: 0.2 },
    Date.parse("2026-12-21T09:16:00Z"),
  ).result,
  "yes",
);
assert.equal(
  contractLifecycle(
    { venue: "polymarket", tradingStatus: "closed", closed: true, closeAt: "2026-12-21T09:15:00Z", yesPrice: 1 },
    Date.parse("2026-12-21T09:16:00Z"),
  ).awaitingResolution,
  true,
);

const windows = [
  { eventId: "a", startAt: "2026-12-21T09:00:00Z", endAt: "2026-12-21T09:15:00Z" },
  { eventId: "b", startAt: "2026-12-21T09:15:00Z", endAt: "2026-12-21T09:30:00Z" },
  { eventId: "c", startAt: "2026-12-21T09:45:00Z", endAt: "2026-12-21T10:00:00Z" },
  { eventId: "d", startAt: "2026-12-21T09:30:00Z", endAt: "2026-12-21T09:45:00Z" },
];
assert.equal(nextSeriesWindow(windows, { eventId: "b", startAt: "2026-12-21T09:15:00Z" }).eventId, "d");
assert.equal(nextSeriesWindow(windows, { eventId: "c", startAt: "2026-12-21T09:45:00Z" }), null);

assert.equal(equivalentSeriesContract({ floorStrike: 100 }, [{ ticker: "only" }]).ticker, "only");
assert.equal(
  equivalentSeriesContract(
    { floorStrike: 100, strikeType: "greater" },
    [
      { ticker: "low", floorStrike: 90, strikeType: "greater" },
      { ticker: "high", floorStrike: 100, strikeType: "greater" },
    ],
  ).ticker,
  "high",
);
assert.equal(
  equivalentSeriesContract({ question: "current" }, [{ ticker: "one" }, { ticker: "two" }]),
  null,
);

console.log("seriesWindows tests passed");
