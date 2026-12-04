import assert from "node:assert/strict";

import { evaluateCellFormula, evaluateColumnFormula } from "@/lib/columnFormula.js";

const columns = [
  { id: "size", title: "Size", type: "number" },
  { id: "yes", title: "Yes price", type: "number" },
];
const rows = [
  { size: 10, yes: 63 },
  { size: 25, yes: 48 },
  { size: 5, yes: 22 },
];
const sheets = [{ id: "markets", title: "Trades", columns, rows }];

const sum = evaluateCellFormula("= SUM(Size)", { columns, rows, sheets, sheetId: "markets" });
assert.equal(sum.error, "");
assert.equal(sum.value, 40);

const average = evaluateCellFormula("=AVERAGE(Yes price)", { columns, rows, sheets, sheetId: "markets" });
assert.equal(average.error, "");
assert.equal(average.value, (63 + 48 + 22) / 3);

const one = evaluateCellFormula("= Size[2]", { columns, rows, sheets, sheetId: "markets" });
assert.equal(one.value, 25);

const bare = evaluateCellFormula("= Size", { columns, rows, sheets, sheetId: "markets" });
assert.match(bare.error, /SUM/);

const label = evaluateCellFormula("Total size", { columns, rows, sheets, sheetId: "markets" });
assert.equal(label.value, "Total size");

const other = evaluateCellFormula("= SUM(Trades!Size)", { columns: [], rows: [], sheets, sheetId: "summary" });
assert.equal(other.value, 40);

const buckets = [
  { id: "buckets", title: "Buckets", columns: [{ id: "count", title: "Count", type: "number" }], rows: [{ count: 4 }, { count: 3 }, { count: 3 }] },
];
const bucketSum = evaluateCellFormula("= SUM(Buckets!Count)", { columns, rows, sheets: [...sheets, ...buckets], sheetId: "markets" });
assert.equal(bucketSum.error, "");
assert.equal(bucketSum.value, 10);

const perRow = evaluateColumnFormula("= SUM(Yes price, Size)", columns, rows, { sheets, sheetId: "markets" });
assert.deepEqual(perRow.values, [73, 73, 27]);
assert.equal(perRow.error, "");

const tradeColumns = [
  { id: "size", title: "Size", type: "number" },
  { id: "price", title: "DirectionalPrice", type: "number" },
  { id: "outcome", title: "TakerOutcome", type: "text" },
  { id: "side", title: "Side", type: "text" },
];
const tradeRows = [
  { size: 10, price: 0.4, outcome: "G2", side: "BUY" },
  { size: 5, price: 0.5, outcome: "Legacy", side: "BUY" },
  { size: 2, price: 0.6, outcome: "G2", side: "SELL" },
  { size: 8, price: 0.55, outcome: "G2", side: "BUY" },
];
const calcColumns = [
  { id: "a", title: "A", type: "text" },
  { id: "b", title: "B", type: "text" },
];
const calcRows = [{ a: "Kalshi", b: "G2" }, { a: "Kalshi", b: "Legacy" }];
const tradeSheets = [
  { id: "kalshi", title: "Kalshi", columns: tradeColumns, rows: tradeRows },
  { id: "calc", title: "Calculation", columns: calcColumns, rows: calcRows },
];

// Glide row markers are 1-based on data rows (B1 = first team cell).
const filteredSum = evaluateCellFormula("= SUM(Kalshi!Size WHERE Kalshi!TakerOutcome = B1)", {
  columns: calcColumns,
  rows: calcRows,
  sheets: tradeSheets,
  sheetId: "calc",
});
assert.equal(filteredSum.error, "");
assert.equal(filteredSum.value, 20);

const dollar = evaluateCellFormula("= SUM(Kalshi!DirectionalPrice * Kalshi!Size WHERE Kalshi!TakerOutcome = B1)", {
  columns: calcColumns,
  rows: calcRows,
  sheets: tradeSheets,
  sheetId: "calc",
});
assert.equal(dollar.error, "");
assert.equal(dollar.value, 0.4 * 10 + 0.6 * 2 + 0.55 * 8);

const andFilter = evaluateCellFormula(
  '= SUM(Kalshi!Size WHERE Kalshi!TakerOutcome = B1 AND Kalshi!Side = "BUY")',
  { columns: calcColumns, rows: calcRows, sheets: tradeSheets, sheetId: "calc" },
);
assert.equal(andFilter.error, "");
assert.equal(andFilter.value, 18);

const legacy = evaluateCellFormula("= SUM(Kalshi!Size WHERE Kalshi!TakerOutcome = B2)", {
  columns: calcColumns,
  rows: calcRows,
  sheets: tradeSheets,
  sheetId: "calc",
});
assert.equal(legacy.error, "");
assert.equal(legacy.value, 5);

console.log("columnFormula.summary.test.js ok");
