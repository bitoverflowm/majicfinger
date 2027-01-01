import test from "node:test";
import assert from "node:assert/strict";
import { chartSpecsForSheet } from "./sheetCharts.js";
import { identityFromDatasetRecord, nativeBlocksOverlap, placeNativeSheets, draftSheetFromDataset } from "./nativePlacement.js";
import { layoutRunSheets } from "@/components/dashboardComposer/integrationRunSheets";

test("rank dataset identity maps to the manual listMarkets descriptor", () => {
  const identity = identityFromDatasetRecord({
    catalogId: "research.rank_markets.polymarket",
    query: { venue: "polymarket", windowHours: 24, metric: "window_volume" },
  });
  assert.equal(identity.integrationId, "polymarket");
  assert.equal(identity.table, "getMarkets");
});

test("stored JSON trade queries still map Polymarket condition ids to the native trade chart", () => {
  const identity = identityFromDatasetRecord({
    catalogId: "historical.trades",
    query: JSON.stringify({
      catalogId: "historical.trades",
      condition_id: "0x2babfad04bfc361eb85f62620b5cab6ffc8a0164e5a2b1ded9338d2ad156460f",
      query: "0x2babfad04bfc361eb85f62620b5cab6ffc8a0164e5a2b1ded9338d2ad156460f",
    }),
  });
  assert.equal(identity.integrationId, "polymarket");
  assert.equal(identity.table, "getTradesByMarket");
});

test("historical trade datasets use the native Polymarket trade chart", () => {
  const identity = identityFromDatasetRecord({
    catalogId: "historical.trades",
    query: "0x2babfad04bfc361eb85f62620b5cab6ffc8a0164e5a2b1ded9338d2ad156460f",
  });
  assert.equal(identity.integrationId, "polymarket");
  assert.equal(identity.table, "getTradesByMarket");
  const draft = draftSheetFromDataset({
    record: {
      catalogId: "historical.trades",
      query: "0x2babfad04bfc361eb85f62620b5cab6ffc8a0164e5a2b1ded9338d2ad156460f",
      schema: [
        { id: "timestamp", type: "text" },
        { id: "condition_id", type: "text" },
        { id: "price", type: "number" },
        { id: "size", type: "number" },
        { id: "side", type: "text" },
      ],
    },
    rows: [
      { timestamp: "2027-01-01T12:00:00.000Z", price: 0.42, size: 10, side: "BUY" },
      { timestamp: "2027-01-01T12:01:00.000Z", price: 0.44, size: 12, side: "SELL" },
    ],
    title: "Recent trades",
    datasetId: "ds-historical-trades",
  });
  const placed = placeNativeSheets([draft], { chartsFirst: true });
  assert.equal(placed.charts[0]?.chartView, "trade-line");
  assert.equal(placed.sheets[0].columns.find((column) => column.id === "condition_id")?.hidden, true);
  assert.equal(placed.sheets[0].columns.find((column) => column.id === "price")?.title, "Price");
});

test("native placement stamps descriptor and default charts for Polymarket trades", () => {
  const rows = [
    { timestamp: 1, price: 0.42, size: 10, side: "BUY" },
    { timestamp: 2, price: 0.44, size: 12, side: "SELL" },
    { timestamp: 3, price: 0.41, size: 8, side: "BUY" },
  ];
  const draft = draftSheetFromDataset({
    record: {
      catalogId: "polymarket.getTradesByMarket",
      schema: [
        { id: "timestamp", type: "number" },
        { id: "price", type: "number" },
        { id: "size", type: "number" },
        { id: "side", type: "text" },
      ],
    },
    rows,
    title: "Fixture trades",
    datasetId: "ds-trades-fixture",
  });
  const placed = placeNativeSheets([draft], { chartsFirst: true });
  assert.equal(placed.sheets.length, 1);
  assert.equal(placed.sheets[0].table, "getTradesByMarket");
  assert.equal(placed.sheets[0].integrationId, "polymarket");
  assert.equal(placed.sheets[0].datasetId, "ds-trades-fixture");
  assert.ok(placed.sheets[0].dataset);
  assert.equal(placed.sheets[0].records.length, 3);
  const specs = chartSpecsForSheet(placed.sheets[0]);
  assert.equal(specs[0]?.chartView, "trade-line");
  assert.equal(placed.charts[0]?.chartView, "trade-line");
  assert.equal(placed.charts[0]?.sourceSheetId, placed.sheets[0].id);
  assert.equal(placed.charts[0]?.datasetId, "ds-trades-fixture");
  assert.equal(nativeBlocksOverlap(placed.blocks), false);
});

test("rank market rows stamp the markets descriptor and a native volume chart", () => {
  const rows = [
    { venue: "polymarket", marketId: "m1", title: "Fixture weather", volume24hr: 12000, conditionId: "" },
    { venue: "polymarket", marketId: "m2", title: "Fixture politics", volume24hr: 8000 },
  ];
  const draft = draftSheetFromDataset({
    record: {
      catalogId: "research.rank_markets.polymarket",
      schema: [
        { id: "title", type: "text" },
        { id: "marketId", type: "text" },
        { id: "volume24hr", type: "number" },
      ],
      query: { venue: "polymarket", windowHours: 24, metric: "window_volume" },
    },
    rows,
    title: "24h volume snapshot",
    datasetId: "ds-rank-fixture",
  });
  const placed = placeNativeSheets([draft], { chartsFirst: true });
  assert.equal(placed.sheets[0].table, "getMarkets");
  assert.equal(placed.sheets[0].integrationId, "polymarket");
  assert.equal(placed.sheets[0].dataset?.datasetType, "markets");
  assert.equal(placed.sheets[0].records.length, 2);
  assert.equal(placed.sheets[0].records[0].question, "Fixture weather");
  const specs = chartSpecsForSheet(placed.sheets[0]);
  assert.equal(specs[0]?.chartView, "treemap");
  assert.equal(placed.charts[0]?.chartView, "treemap");
  assert.equal(placed.charts[0]?.datasetId, "ds-rank-fixture");
  assert.equal(nativeBlocksOverlap(placed.blocks), false);
});

test("manual layoutRunSheets and shared placement stamp the same descriptor fields", () => {
  const sheet = {
    title: "Poly trades",
    integrationId: "polymarket",
    table: "getTradesByMarket",
    columns: [
      { id: "price", title: "price", type: "number" },
      { id: "size", title: "size", type: "number" },
    ],
    rows: [
      { price: 0.5, size: 4 },
      { price: 0.51, size: 5 },
    ],
    keepAllRows: true,
  };
  const manual = layoutRunSheets([sheet]);
  const shared = placeNativeSheets([sheet]);
  assert.equal(manual[0].dataset?.datasetType, shared.sheets[0].dataset?.datasetType);
  assert.equal(manual[0].table, shared.sheets[0].table);
  assert.equal(chartSpecsForSheet(manual[0])[0]?.chartView, chartSpecsForSheet(shared.sheets[0])[0]?.chartView);
});
