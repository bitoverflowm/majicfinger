import assert from "node:assert/strict";
import {
  CROSS_VENUE_SUMMARY_COLUMNS,
  crossVenueSummaryMarketFromParts,
  marketFromSummarySheet,
  marketStatsMetaFromSummary,
  summaryRowFromMarket,
} from "./crossVenueMarketSummaryData.js";
import { normalizeTradeRowForShadcnLine } from "./sheetTradeLineNormalize.js";
import { chartSpecsForSheet, isMarketCardSheet, presentationForRunSheet } from "@/lib/visualizations/sheetCharts.js";
import { sanitizeWorkspaceDashboard } from "@/lib/workspaceDashboardDocument.js";

const kalshi = crossVenueSummaryMarketFromParts({
  venue: "kalshi",
  kalshiMeta: {
    ticker: "KXPRES-26-DJT",
    title: "Will Trump win?",
    yes_sub_title: "Yes",
    no_sub_title: "No",
    last_price_dollars: 0.55,
    yes_bid_dollars: 0.54,
    yes_ask_dollars: 0.56,
    volume_24h: 12000,
    volume: 90000,
    liquidity_dollars: 35000,
    open_time: "2026-11-01T08:00:00Z",
    close_time: "2028-11-04T00:00:00Z",
    status: "active",
    image_url: "/landing/logos/kalshi.png",
  },
});
assert.equal(kalshi.venue, "kalshi");
assert.equal(kalshi.ticker, "KXPRES-26-DJT");
assert.equal(kalshi.price, 0.55);
assert.equal(kalshi.bestBid, 0.54);
assert.equal(kalshi.bestAsk, 0.56);
assert.equal(kalshi.status, "open");
assert.ok(Number.isFinite(kalshi.openMs));
assert.ok(Number.isFinite(kalshi.closeMs));

const kalshiStats = marketStatsMetaFromSummary(kalshi);
assert.equal(kalshiStats.title, "Will Trump win?");
assert.equal(kalshiStats.slug, "KXPRES-26-DJT");
assert.equal(kalshiStats.bestBid, 0.54);
assert.equal(kalshiStats.bestAsk, 0.56);
assert.equal(kalshiStats.volume24h, 12000);
assert.equal(kalshiStats.volume, 90000);
assert.equal(kalshiStats.liquidity, 35000);
assert.equal(kalshiStats.volumeUnit, "contracts");
assert.equal(kalshiStats.liquidityUnit, "usd");
assert.equal(kalshi.volumeUnit, "contracts");

{
  const contractsOnly = crossVenueSummaryMarketFromParts({
    venue: "kalshi",
    kalshiMeta: {
      ticker: "KXELONMARS-99",
      title: "Will Elon Musk visit Mars before Aug 1, 2099?",
      volume_fp: "129410.00",
      volume_24h_fp: "30.91",
      open_interest_fp: "39961.39",
      last_price_dollars: 0.1,
      status: "active",
    },
  });
  assert.equal(contractsOnly.volume, 129410);
  assert.equal(contractsOnly.volume24h, 30.91);
  assert.equal(contractsOnly.openInterest, 39961.39);
  assert.equal(contractsOnly.liquidity, null);
  assert.equal(contractsOnly.volumeUnit, "contracts");
  const stats = marketStatsMetaFromSummary(contractsOnly);
  assert.equal(stats.volumeUnit, "contracts");
  assert.equal(stats.liquidity, null);
  assert.equal(stats.openInterest, 39961.39);
  assert.equal(stats.volume24h, 30.91);
}

{
  const missing = marketStatsMetaFromSummary({
    venue: "polymarket",
    title: "Missing volume",
    outcomes: ["Yes", "No"],
    prices: [0.4, 0.6],
  });
  assert.equal(missing.volume, null);
  assert.equal(missing.volume24h, null);
  assert.equal(missing.liquidity, null);
}
assert.equal(kalshiStats.status, "open");
assert.deepEqual(kalshiStats.outcomes, ["Yes", "No"]);
assert.equal(kalshiStats.prices[0], 0.55);

// Prefer concrete selected/complement labels over bare Yes/No when present.
{
  const sports = crossVenueSummaryMarketFromParts({
    venue: "kalshi",
    kalshiMeta: {
      ticker: "KXCS2-MOUZ",
      title: "Will MOUZ win?",
      yes_sub_title: "Yes",
      no_sub_title: "No",
      outcomes: ["MOUZ", "100 Thieves"],
      eventTitle: "MOUZ vs 100 Thieves BO3",
      last_price_dollars: 0.7,
      status: "active",
    },
  });
  assert.deepEqual(sports.outcomes, ["MOUZ", "100 Thieves"]);

  // Canvas reload must re-derive concrete labels (not stuck on stamped Yes/No).
  const stamped = summaryRowFromMarket(sports);
  stamped.first_outcome = "Yes";
  stamped.second_outcome = "No";
  stamped.yes_sub_title = "Yes";
  stamped.no_sub_title = "No";
  const fromSheet = marketFromSummarySheet({
    title: "Kalshi · MOUZ",
    records: [stamped],
    pull: { venue: "kalshi", chartView: "market-summary" },
  });
  assert.deepEqual(fromSheet.outcomes, ["MOUZ", "100 Thieves"]);
}

const poly = crossVenueSummaryMarketFromParts({
  venue: "polymarket",
  polyPick: {
    title: "Will Trump win the 2026 election?",
    slug: "trump-2026",
    conditionId: "0xabc",
    outcomes: ["Yes", "No"],
    prices: [0.415, 0.585],
    bestBid: 0.41,
    bestAsk: 0.42,
    volume24h: 44000,
    volume: 175600,
    liquidity: 35100,
    icon: "https://example.com/icon.png",
    startDate: "2026-11-23T08:49:00Z",
    endDate: "2028-02-01T10:44:00Z",
    status: "open",
  },
});
assert.equal(poly.venue, "polymarket");
assert.equal(poly.slug, "trump-2026");
assert.equal(poly.bestBid, 0.41);
assert.equal(poly.bestAsk, 0.42);
assert.equal(poly.liquidity, 35100);

const polyStats = marketStatsMetaFromSummary(poly);
assert.equal(polyStats.title, "Will Trump win the 2026 election?");
assert.equal(polyStats.bestBid, 0.41);
assert.equal(polyStats.bestAsk, 0.42);
assert.equal(polyStats.volume, 175600);
assert.equal(polyStats.status, "open");
assert.ok(Number.isFinite(polyStats.openMs));
assert.ok(Number.isFinite(polyStats.closeMs));

// Gamma event rows expose outcomePrices (JSON string) + bestBid, not `prices`.
// Missing prices must not become 0¢ via Number(null) while Bid/Ask stay real.
{
  const fromGamma = crossVenueSummaryMarketFromParts({
    venue: "polymarket",
    polyPick: {
      title: "Counter-Strike: BetBoom Team vs Legacy (BO3) - PGL Major Singapore Stage 3",
      outcomes: ["BetBoom Team", "Legacy"],
      outcomePrices: '["0.585","0.415"]',
      bestBid: 0.58,
      bestAsk: 0.59,
      conditionId: "0xbo3",
    },
  });
  assert.deepEqual(fromGamma.prices, [0.585, 0.415]);
  assert.equal(fromGamma.bestBid, 0.58);
  const stats = marketStatsMetaFromSummary(fromGamma);
  assert.deepEqual(stats.prices, [0.585, 0.415]);
  assert.notEqual(stats.prices[0], 0);
  assert.notEqual(stats.prices[1], 0);

  const missing = marketStatsMetaFromSummary(
    crossVenueSummaryMarketFromParts({
      venue: "polymarket",
      polyPick: {
        title: "No prices yet",
        outcomes: ["BetBoom Team", "Legacy"],
        bestBid: 0.55,
        bestAsk: 0.56,
      },
    }),
  );
  assert.equal(missing.prices[0], null);
  assert.equal(missing.prices[1], null);
  assert.equal(missing.bestBid, 0.55);
}

const row = summaryRowFromMarket(kalshi);
assert.equal(row.venue, "kalshi");
assert.equal(row.ticker, "KXPRES-26-DJT");
assert.equal(row.best_bid, 0.54);
assert.equal(row.open_ms, kalshi.openMs);
assert.equal(CROSS_VENUE_SUMMARY_COLUMNS[0].id, "venue");

const fromSheet = marketFromSummarySheet({
  title: "Kalshi · Will Trump win?",
  records: [row],
  pull: { venue: "kalshi", chartView: "market-summary" },
});
assert.equal(fromSheet.venue, "kalshi");
assert.equal(fromSheet.price, 0.55);
assert.equal(fromSheet.bestBid, 0.54);
assert.equal(fromSheet.status, "open");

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

assert.equal(
  isMarketCardSheet({ presentation: "market-card", table: "market-summary" }),
  true,
);
assert.equal(
  isMarketCardSheet({ pull: { chartView: "market-summary", table: "market-summary", ticker: "KX" } }),
  true,
  "pull.chartView alone still marks a summary card",
);
assert.equal(presentationForRunSheet({ table: "market-summary" }), "market-card");
assert.equal(presentationForRunSheet({ presentation: "visual", table: "trades" }), "visual");

// Dashboard sanitize used to drop presentation: "market-card" → Glide on reload.
{
  const saved = sanitizeWorkspaceDashboard({
    tabs: [{ id: "welcome", name: "Welcome" }],
    blocks: {
      welcome: [
        {
          id: "run-xvenue-summary-kalshi",
          type: "sheet",
          title: "Kalshi · Will Trump win?",
          presentation: "market-card",
          table: "market-summary",
          integrationId: "kalshiLive",
          columns: CROSS_VENUE_SUMMARY_COLUMNS,
          records: [row],
          pull: {
            table: "market-summary",
            ticker: "KXPRES-26-DJT",
            chartView: "market-summary",
            venue: "kalshi",
          },
        },
      ],
    },
  });
  const block = saved.blocks.welcome[0];
  assert.equal(block.presentation, "market-card");
  assert.equal(block.pull.chartView, "market-summary");
  assert.equal(block.pull.venue, "kalshi");
  assert.equal(isMarketCardSheet(block), true);
}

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
