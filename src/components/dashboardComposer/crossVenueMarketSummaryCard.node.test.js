import assert from "node:assert/strict";
import {
  CROSS_VENUE_SUMMARY_COLUMNS,
  crossVenueSummaryMarketFromParts,
  marketFromSummarySheet,
  summaryRowFromMarket,
} from "./crossVenueMarketSummaryData.js";
import { normalizeTradeRowForShadcnLine } from "./sheetTradeLineNormalize.js";
import { chartSpecsForSheet } from "@/lib/visualizations/sheetCharts.js";

const kalshi = crossVenueSummaryMarketFromParts({
  venue: "kalshi",
  kalshiMeta: {
    ticker: "KXPRES-26-DJT",
    title: "Will Trump win?",
    yes_sub_title: "Yes",
    no_sub_title: "No",
    last_price_dollars: 0.55,
    volume_24h: 12000,
    volume: 90000,
    close_time: "2026-11-04T00:00:00Z",
  },
});
assert.equal(kalshi.venue, "kalshi");
assert.equal(kalshi.ticker, "KXPRES-26-DJT");
assert.equal(kalshi.price, 0.55);

const poly = crossVenueSummaryMarketFromParts({
  venue: "polymarket",
  polyPick: {
    title: "Will Trump win the 2026 election?",
    slug: "trump-2026",
    conditionId: "0xabc",
    outcomes: ["Yes", "No"],
    volume24h: 44000,
    endDate: "2026-11-04T00:00:00Z",
  },
});
assert.equal(poly.venue, "polymarket");
assert.equal(poly.slug, "trump-2026");

const row = summaryRowFromMarket(kalshi);
assert.equal(row.venue, "kalshi");
assert.equal(row.ticker, "KXPRES-26-DJT");
assert.equal(CROSS_VENUE_SUMMARY_COLUMNS[0].id, "venue");

const fromSheet = marketFromSummarySheet({
  title: "Kalshi · Will Trump win?",
  records: [row],
  pull: { venue: "kalshi", chartView: "market-summary" },
});
assert.equal(fromSheet.venue, "kalshi");
assert.equal(fromSheet.price, 0.55);

assert.deepEqual(
  chartSpecsForSheet({
    title: "Kalshi summary",
    presentation: "market-card",
    pull: { chartView: "market-summary" },
    columns: CROSS_VENUE_SUMMARY_COLUMNS,
    records: [row],
  }),
  [],
  "summary cards stay on the sheet body",
);

assert.deepEqual(
  chartSpecsForSheet({
    title: "Polymarket Trades",
    table: "getTradesByMarket",
    pull: { chartView: "trade-line" },
    columns: [{ id: "timestamp" }, { id: "price" }, { id: "size" }],
  }).map((chart) => chart.chartView),
  ["trade-line"],
);

const polyTrade = normalizeTradeRowForShadcnLine({
  timestamp: "1730000000",
  price: 0.61,
  size: 12,
});
assert.equal(polyTrade.created_time, 1730000000 * 1000);
assert.equal(polyTrade.yes_price_dollars, 0.61);

const polyObserved = normalizeTradeRowForShadcnLine({
  timestamp: "1730000000",
  observed_at: "2024-10-27T00:53:20.000Z",
  price: "0.55",
});
// Prefer ISO observed_at over bare unix timestamp string.
assert.equal(polyObserved.created_time, Date.parse("2024-10-27T00:53:20.000Z"));
assert.equal(polyObserved.yes_price_dollars, 0.55);

const kalshiTrade = normalizeTradeRowForShadcnLine({
  created_time: "2026-01-01T00:00:00Z",
  yes_price_dollars: 0.44,
});
assert.equal(kalshiTrade.created_time, Date.parse("2026-01-01T00:00:00Z"));
assert.equal(kalshiTrade.yes_price_dollars, 0.44);

const kalshiNanos = normalizeTradeRowForShadcnLine({
  created_time: "1790812800000000000",
  yes_price: "62",
});
assert.equal(kalshiNanos.created_time, Math.floor(1790812800000000000 / 1e6));
assert.equal(kalshiNanos.yes_price, 62);

console.log("crossVenueMarketSummaryCard.node.test.js: ok");
