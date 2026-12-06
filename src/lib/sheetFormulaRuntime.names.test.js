/**
 * P3 — named columns + cross-sheet / cross-tab Formualizer mapping.
 * Run: npm run test:sheet-formula-names
 */
import assert from "node:assert/strict";

import { formulaReferenceText, formulaSheetsFromDashboard } from "@/lib/calculationSheet.js";
import {
  columnIndexToLetters,
  createSheetFormulaRuntime,
  expandLycheeFormula,
  quoteSheetRef,
  sheetsFromDashboard,
  SHEET_FORMULA_RUNTIME_FLAG,
} from "@/lib/sheetFormulaRuntime/index.js";

assert.equal(columnIndexToLetters(0), "A");
assert.equal(columnIndexToLetters(25), "Z");
assert.equal(columnIndexToLetters(26), "AA");
assert.equal(quoteSheetRef("Trades"), "Trades");
assert.equal(quoteSheetRef("Poly trades"), "'Poly trades'");

const trades = {
  id: "sheet-trades",
  title: "Trades",
  columns: [
    { id: "size", title: "Size" },
    { id: "outcome", title: "Outcome" },
  ],
};
const calc = {
  id: "sheet-calc",
  title: "Calculation",
  columns: [
    { id: "col-0", title: "A" },
    { id: "col-1", title: "B" },
  ],
};

assert.equal(
  expandLycheeFormula("=SUM(Size)", { sheets: [trades], sheetId: "sheet-trades" }),
  "=SUM(A:A)",
);
assert.equal(
  expandLycheeFormula("=SUM(Trades!Size)", { sheets: [trades, calc], sheetId: "sheet-calc" }),
  "=SUM(Trades!A:A)",
);
assert.equal(
  expandLycheeFormula("=Trades!Size[2]", { sheets: [trades, calc], sheetId: "sheet-calc" }),
  "=Trades!A2",
);
assert.equal(
  expandLycheeFormula("=SUM(#sheet-trades!#size)", { sheets: [trades, calc], sheetId: "sheet-calc" }),
  "=SUM(Trades!A:A)",
  "stable sheet/column ids expand to Excel A1",
);
assert.equal(
  expandLycheeFormula("=SUM(Trades!Size)", {
    sheets: [{ ...trades, title: "Polymarket · Trades · Live", alias: "Trades" }, calc],
    sheetId: "sheet-calc",
  }),
  "=SUM('Polymarket · Trades · Live'!A:A)",
  "short formula-bar alias resolves to the engine sheet title",
);
assert.equal(
  expandLycheeFormula("=SUM('Poly trades'!Size)", {
    sheets: [{ ...trades, title: "Poly trades" }, calc],
    sheetId: "sheet-calc",
  }),
  "=SUM('Poly trades'!A:A)",
);
assert.equal(
  expandLycheeFormula("=A1*2", { sheets: [calc], sheetId: "sheet-calc" }),
  "=A1*2",
  "letter-column A1 shorthand stays Excel A1",
);
assert.equal(
  expandLycheeFormula("=SUM(A:A)", { sheets: [calc], sheetId: "sheet-calc" }),
  "=SUM(A:A)",
  "already-Excel whole-column refs are not double-expanded",
);
assert.equal(
  expandLycheeFormula("=Trades!", { sheets: [trades, calc], sheetId: "sheet-calc" }),
  "=Trades!",
  "incomplete Sheet! while typing must not throw",
);
assert.equal(
  expandLycheeFormula("=Polymarket", {
    sheets: [{ ...trades, title: "Polymarket · Trades · Live", alias: "Trades" }, calc],
    sheetId: "sheet-calc",
  }),
  "=Polymarket",
  "bare market name while typing stays literal (Formualizer #NAME?)",
);
assert.equal(
  expandLycheeFormula("=Kalshi", {
    sheets: [{ ...trades, title: "Kalshi · Markets · Live", alias: "Markets" }, calc],
    sheetId: "sheet-calc",
  }),
  "=Kalshi",
  "bare Kalshi while typing stays literal",
);
assert.equal(
  expandLycheeFormula("=SUM('Polymarket · Trades · Live'!A:A)", {
    sheets: [{ ...trades, title: "Polymarket · Trades · Live", alias: "Trades" }, calc],
    sheetId: "sheet-calc",
  }),
  "=SUM('Polymarket · Trades · Live'!A:A)",
  "already-expanded Excel A1 after long sheet title must not throw on re-expand",
);
assert.equal(
  expandLycheeFormula("=SUM(Size WHERE Outcome = \"yes\")", {
    sheets: [trades],
    sheetId: "sheet-trades",
  }),
  "=SUM(Size WHERE Outcome = \"yes\")",
  "WHERE sugar stays on the compatibility path (unexpanded)",
);

// Point-and-click insert style users already see (not A1).
assert.equal(
  formulaReferenceText({ column: { title: "Size" }, row: null, sheetTitle: "Trades", sameSheet: false }),
  "Trades!Size",
);
assert.equal(
  formulaReferenceText({ column: { title: "Size" }, row: 2, sheetTitle: "Trades", sameSheet: false }),
  "Trades!Size[2]",
);

// Cross-tab uniqueness: two "Trades" sheets on different tabs → Trades / Trades 2.
const dashboardSheets = formulaSheetsFromDashboard(
  {
    "tab-a": [
      {
        id: "t1",
        type: "sheet",
        title: "Trades",
        columns: [
          { id: "size", title: "Size" },
          { id: "outcome", title: "Outcome" },
        ],
        records: [
          { size: 10, outcome: "yes" },
          { size: 5, outcome: "no" },
          { size: 7, outcome: "yes" },
        ],
      },
    ],
    "tab-b": [
      {
        id: "t2",
        type: "sheet",
        title: "Trades",
        columns: [{ id: "size", title: "Size" }],
        records: [{ size: 100 }],
      },
      {
        id: "c1",
        type: "sheet",
        role: "calculation",
        title: "Calculation",
        columns: [
          { id: "col-0", title: "A" },
          { id: "col-1", title: "B" },
        ],
        cells: {
          "0,0": "=SUM(Trades!Size)",
          "1,0": "=SUM('Trades 2'!Size)",
        },
      },
    ],
  },
  { tabOrder: ["tab-a", "tab-b"] },
);
assert.equal(dashboardSheets.length, 3);
assert.equal(dashboardSheets[0].title, "Trades");
assert.equal(dashboardSheets[1].title, "Trades 2");
assert.equal(dashboardSheets[2].title, "Calculation");
assert.deepEqual(
  sheetsFromDashboard(
    {
      "tab-a": [{ id: "t1", type: "sheet", title: "Trades", columns: [{ id: "a", title: "A" }], records: [] }],
    },
    { tabOrder: ["tab-a"] },
  ).map((sheet) => sheet.title),
  ["Trades"],
);

delete process.env[SHEET_FORMULA_RUNTIME_FLAG];
const runtime = await createSheetFormulaRuntime({ mode: "node" });

// Same-tab cross-sheet column titles → Formualizer.
await runtime.loadFromSheets([
  {
    id: "sheet-trades",
    title: "Trades",
    columns: [
      { id: "size", title: "Size" },
      { id: "outcome", title: "Outcome" },
    ],
    rows: [
      { size: 10, outcome: "yes" },
      { size: 5, outcome: "no" },
      { size: 7, outcome: "yes" },
    ],
  },
  {
    id: "sheet-calc",
    title: "Calculation",
    columns: [
      { id: "col-0", title: "A" },
      { id: "col-1", title: "B" },
    ],
    rows: [
      {
        "col-0": "=SUM(Trades!Size)",
        "col-1": "=Trades!Size[2]",
      },
    ],
  },
]);

const crossSum = await runtime.evaluateCell({ sheetId: "sheet-calc", col: 0, row: 0 });
assert.equal(crossSum.error, "", `cross-sheet SUM error: ${crossSum.error}`);
assert.equal(crossSum.value, 22);

const crossCell = await runtime.evaluateCell({ sheetId: "sheet-calc", col: 1, row: 0 });
assert.equal(crossCell.error, "", `cross-sheet cell error: ${crossCell.error}`);
assert.equal(crossCell.value, 5);

await runtime.dispose();

// Cross-tab (same dashboard) via loadFromBlocks({ blocksByPage }).
const dashRuntime = await createSheetFormulaRuntime({ mode: "node" });
await dashRuntime.loadFromBlocks({
  tabOrder: ["tab-a", "tab-b"],
  blocksByPage: {
    "tab-a": [
      {
        id: "t1",
        type: "sheet",
        title: "Kalshi",
        columns: [
          { id: "size", title: "Size" },
          { id: "side", title: "Side" },
        ],
        records: [
          { size: 3, side: "yes" },
          { size: 4, side: "yes" },
          { size: 9, side: "no" },
        ],
      },
    ],
    "tab-b": [
      {
        id: "c1",
        type: "sheet",
        role: "calculation",
        title: "Calculation",
        columns: [
          { id: "col-0", title: "A" },
          { id: "col-1", title: "B" },
        ],
        cells: {
          "0,0": "=SUM(Kalshi!Size)",
          "1,0": "=Kalshi!Size[3]",
        },
      },
    ],
  },
});

const tabSum = await dashRuntime.evaluateCell({ sheetId: "c1", col: 0, row: 0 });
assert.equal(tabSum.error, "", `cross-tab SUM error: ${tabSum.error}`);
assert.equal(tabSum.value, 16);

const tabCell = await dashRuntime.evaluateCell({ sheetId: "c1", col: 1, row: 0 });
assert.equal(tabCell.error, "", `cross-tab cell error: ${tabCell.error}`);
assert.equal(tabCell.value, 9);

await dashRuntime.dispose();

console.log("sheetFormulaRuntime.names.test.js: ok");
