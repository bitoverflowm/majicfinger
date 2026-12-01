import assert from "node:assert/strict";
import { stampRunSheets } from "./integrationProvenance.js";
import { chartSpecsForSheet } from "@/lib/visualizations/sheetCharts.js";
import { layoutRunCharts, layoutRunSheets, recordsFromRows } from "./integrationRunSheets.js";

const polyCols = ["timestamp", "outcome", "price", "size", "transactionHash"].map((id) => ({ id, title: id }));
const kalshiCols = ["created_time", "ticker", "taker_outcome_side", "yes_price_dollars", "no_price_dollars", "count_fp"].map(
  (id) => ({ id, title: id }),
);
const polyRows = [
  { timestamp: "1700000000", outcome: "Yes", price: 0.55, size: 10, transactionHash: "a" },
  { timestamp: "1700000060", outcome: "No", price: 0.45, size: 5, transactionHash: "b" },
];
const kalshiRows = [
  {
    created_time: Date.now() - 60_000,
    ticker: "KXCSGO-NEMIGA",
    taker_outcome_side: "yes",
    yes_price_dollars: 0.62,
    no_price_dollars: 0.38,
    count_fp: "5",
  },
  {
    created_time: Date.now(),
    ticker: "KXCSGO-NEMIGA",
    taker_outcome_side: "no",
    yes_price_dollars: 0.6,
    no_price_dollars: 0.4,
    count_fp: "3",
  },
];

const crossVenue = [
  {
    id: "run-xvenue-getTradesByMarket-poly",
    title: "Polymarket · Trades · Nemiga",
    span: "half",
    table: "getTradesByMarket",
    integrationId: "polymarket",
    columns: polyCols,
    rows: polyRows,
    rowCount: polyRows.length,
    keepAllRows: true,
    pull: { table: "getTradesByMarket", ticker: "nemiga" },
    enrichment: { operation: "kalshiVsPolymarket", detail: { tradeVenue: "polymarket" } },
  },
  {
    id: "run-xvenue-trades-kalshi",
    title: "Kalshi · Trades · MIBR",
    span: "half",
    table: "trades",
    integrationId: "kalshiLive",
    columns: kalshiCols,
    rows: kalshiRows,
    rowCount: kalshiRows.length,
    keepAllRows: true,
    pull: { table: "trades", ticker: "KXCSGO-NEMIGA" },
    enrichment: { operation: "kalshiVsPolymarket", detail: { tradeVenue: "kalshi" } },
  },
];

// place_sheets used to overwrite every sheet with the seed workspace venue.
for (const seed of ["polymarket", "kalshiLive"]) {
  const stamped = stampRunSheets(crossVenue, { integrationId: seed });
  assert.equal(stamped[0].integrationId, "polymarket", `poly keeps venue when seed=${seed}`);
  assert.equal(stamped[1].integrationId, "kalshiLive", `kalshi keeps venue when seed=${seed}`);

  const placed = layoutRunSheets(stamped);
  const chartsBySheet = new Map();
  for (const block of placed) {
    const specs = chartSpecsForSheet(block);
    assert.ok(specs.length, `${block.title} must open a chart after stamp (seed=${seed})`);
    chartsBySheet.set(
      block.id,
      specs.map((spec) => ({
        id: `chart-${block.id}-${spec.chartView || "view"}`,
        type: "chart",
        source: "sheet-chart",
        sourceSheetId: block.id,
        ...spec,
      })),
    );
  }
  const laid = layoutRunCharts(placed, chartsBySheet);
  assert.equal(laid.charts.length, 2, `both venue charts survive place_sheets stamp (seed=${seed})`);
  assert.equal(laid.charts[0].y, laid.charts[1].y, `SideBySide charts share a row (seed=${seed})`);
}

// Workspace default still fills sheets that omit integrationId.
const bare = stampRunSheets(
  [{ id: "run-markets", title: "Markets", table: "markets", columns: [{ id: "title" }], rows: [{ title: "A" }], keepAllRows: true }],
  { integrationId: "polymarket" },
);
assert.equal(bare[0].integrationId, "polymarket");

console.log("integrationProvenance cross-venue stamp ok");
