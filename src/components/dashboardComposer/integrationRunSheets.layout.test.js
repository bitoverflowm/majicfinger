import assert from "node:assert/strict";
import { claimSheetId, layoutRunCharts, layoutRunSheets } from "./integrationRunSheets.js";

const sheets = layoutRunSheets(
  [
    { id: "events", title: "Events", span: "full", columns: [{ id: "title" }], rows: [{ title: "A" }] },
    { id: "markets", title: "Markets", columns: [{ id: "title" }], rows: [{ title: "B" }] },
  ],
  { originY: 88 },
);
const charts = new Map([
  ["events", [{ id: "chart-events-treemap", type: "chart", sourceSheetId: "events", w: 540, h: 360 }]],
]);
const held = layoutRunCharts(sheets, charts, { holdSheetId: "events" });
assert.equal(held.charts.length, 0);
assert.equal(held.sheets[0].y, 88);

const shown = layoutRunCharts(sheets, charts);
assert.equal(shown.charts.length, 1);
assert.equal(shown.charts[0].x, 28);
assert.equal(shown.charts[0].y, 88 + 420 + 16);
assert.ok(shown.sheets[1].y > shown.charts[0].y);

const occupied = new Set(["run-series", "chart-run-series-treemap"]);
const claimed = new Map();
assert.equal(claimSheetId("run-series", occupied, claimed), "run-series-2");
assert.equal(claimSheetId("run-series", occupied, claimed), "run-series-2");
assert.equal(claimSheetId("run-events", occupied, claimed), "run-events");
occupied.add("run-series-2");
const again = new Map();
assert.equal(claimSheetId("run-series", occupied, again), "run-series-3");

// Cross-venue trades: two half sheets must keep charts SideBySide even when each
// outcome trade chart prefers an 820px width (which used to wrap Kalshi below).
const tradeSheets = layoutRunSheets(
  [
    {
      id: "run-xvenue-getTradesByMarket-poly",
      title: "Polymarket · Trades · Counter-Strike",
      span: "half",
      columns: [{ id: "price" }],
      rows: [{ price: 0.55 }],
    },
    {
      id: "run-xvenue-trades-kalshi",
      title: "Kalshi · Trades · Counter-Strike",
      span: "half",
      columns: [{ id: "yes_price_dollars" }],
      rows: [{ yes_price_dollars: 0.62 }],
    },
  ],
  { originY: 88 },
);
assert.equal(tradeSheets.length, 2);
assert.equal(tradeSheets[0].y, tradeSheets[1].y);
assert.ok(tradeSheets[1].x > tradeSheets[0].x);

const tradeCharts = new Map([
  [
    "run-xvenue-getTradesByMarket-poly",
    [{ id: "chart-poly-trade-price", type: "chart", sourceSheetId: "run-xvenue-getTradesByMarket-poly", w: 820, h: 500 }],
  ],
  [
    "run-xvenue-trades-kalshi",
    [{ id: "chart-kalshi-trade-price", type: "chart", sourceSheetId: "run-xvenue-trades-kalshi", w: 820, h: 500 }],
  ],
]);
const sideBySide = layoutRunCharts(tradeSheets, tradeCharts);
assert.equal(sideBySide.charts.length, 2, "both venue charts stay on the canvas");
assert.equal(sideBySide.charts[0].y, sideBySide.charts[1].y, "charts share one SideBySide row");
assert.equal(sideBySide.charts[0].x, tradeSheets[0].x);
assert.equal(sideBySide.charts[1].x, tradeSheets[1].x);
assert.equal(sideBySide.charts[0].w, tradeSheets[0].w);
assert.equal(sideBySide.charts[1].w, tradeSheets[1].w);

const holdKalshi = layoutRunCharts(tradeSheets, tradeCharts, { holdSheetId: "run-xvenue-trades-kalshi" });
assert.equal(holdKalshi.charts.length, 1);
assert.equal(holdKalshi.charts[0].sourceSheetId, "run-xvenue-getTradesByMarket-poly");
assert.equal(holdKalshi.charts[0].x, tradeSheets[0].x);
assert.equal(holdKalshi.charts[0].w, tradeSheets[0].w);

// Place polish: chartsFirst puts the trade-line band above the Glide sheets.
const chartsAbove = layoutRunCharts(tradeSheets, tradeCharts, { chartsFirst: true });
assert.equal(chartsAbove.charts.length, 2);
assert.equal(chartsAbove.charts[0].y, chartsAbove.charts[1].y, "chartsFirst keeps SideBySide charts");
assert.equal(chartsAbove.charts[0].y, tradeSheets[0].y, "charts sit on the original sheet row y");
assert.ok(chartsAbove.sheets[0].y > chartsAbove.charts[0].y, "sheets move below the chart band");
assert.equal(chartsAbove.sheets[0].y, chartsAbove.sheets[1].y);

const wide = layoutRunSheets(
  [
    { id: "a", title: "A", span: "half", columns: [{ id: "x" }], rows: [{ x: 1 }] },
    { id: "b", title: "B", span: "half", columns: [{ id: "x" }], rows: [{ x: 2 }] },
  ],
  { originY: 88, halfW: 720, halfH: 520, gap: 28, x0: 56 },
);
assert.equal(wide[0].w, 720);
assert.equal(wide[0].h, 520);
assert.equal(wide[0].x, 56);
assert.equal(wide[1].x, 56 + 720 + 28);

console.log("run chart layout ok");
