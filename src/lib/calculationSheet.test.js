import assert from "node:assert/strict";

import {
  createCalculationSheetFields,
  deriveSheetFormulaAlias,
  evaluateCalculationCell,
  formulaReferenceStable,
  formulaReferenceText,
  formulaSheetsFromBlocks,
  formulaSheetsFromDashboard,
  formulaToDisplayLabels,
  formulaToStableIds,
  insertFormulaSnippet,
  isCalculationSheet,
  isEquationDraft,
  offsetFormulaReferences,
  remapPastedFormulaValues,
  shouldCommitFormulaOnBlur,
} from "@/lib/calculationSheet.js";

const blank = createCalculationSheetFields();
assert.equal(blank.type, "sheet");
assert.equal(blank.role, "calculation");
assert.equal(isCalculationSheet(blank), true);
assert.equal(isCalculationSheet({ type: "sheet" }), false);

assert.equal(
  formulaReferenceText({ column: { title: "Size" }, row: null, sheetTitle: "Kalshi", sameSheet: false }),
  "Kalshi!Size",
);
assert.equal(
  formulaReferenceText({ column: { title: "Team" }, row: 1, sheetTitle: "Calculation", sameSheet: true }),
  "Team[1]",
);
assert.equal(
  formulaReferenceText({ column: { title: "B" }, row: 1, sheetTitle: "Calculation", sameSheet: true }),
  "B1",
);
assert.equal(
  formulaReferenceText({
    column: { title: "Count Fp" },
    row: null,
    sheetTitle: "Kalshi Trades",
    sameSheet: false,
  }),
  "'Kalshi Trades'!Count Fp",
);
assert.equal(
  formulaReferenceText({
    column: { title: "Size" },
    row: null,
    sheetTitle: "Polymarket · Trades · Polymarket Live 2",
    sheetAlias: "Trades",
    sameSheet: false,
  }),
  "Trades!Size",
);
assert.equal(
  deriveSheetFormulaAlias("Polymarket · Trades · Polymarket Live 2"),
  "Trades",
);
assert.equal(
  formulaReferenceStable({
    column: { id: "size", title: "Size" },
    row: null,
    sheetId: "sheet-poly",
    sameSheet: false,
  }),
  "#sheet-poly!#size",
);

assert.equal(isEquationDraft("= SUM("), true);
assert.equal(isEquationDraft("=SUM("), true);
assert.equal(isEquationDraft("  =SUM("), true);
assert.equal(isEquationDraft("SUM("), false);
assert.equal(shouldCommitFormulaOnBlur("= SUM("), false);
assert.equal(shouldCommitFormulaOnBlur("hello"), true);

const inserted = insertFormulaSnippet("= SUM(", 7, "'Kalshi Trades'!Count Fp");
assert.equal(inserted.text, "= SUM('Kalshi Trades'!Count Fp");
assert.equal(inserted.caret, "= SUM('Kalshi Trades'!Count Fp".length);
const mid = insertFormulaSnippet("=SUM()", 5, "Size");
assert.equal(mid.text, "=SUM(Size)");
assert.equal(mid.caret, 9);
// Selection + header click must not double-insert the same ref.
const dup = insertFormulaSnippet(
  "= SUM('Polymarket · Trades · Polymarket Live 2'!Size",
  "= SUM('Polymarket · Trades · Polymarket Live 2'!Size".length,
  "'Polymarket · Trades · Polymarket Live 2'!Size",
);
assert.equal(dup.text, "= SUM('Polymarket · Trades · Polymarket Live 2'!Size");
const shortDup = insertFormulaSnippet("=SUM(Trades!Size", "=SUM(Trades!Size".length, "Trades!Size");
assert.equal(shortDup.text, "=SUM(Trades!Size");

const kalshi = {
  id: "sheet-k",
  type: "sheet",
  title: "Kalshi",
  columns: [
    { id: "size", title: "Size", type: "number" },
    { id: "outcome", title: "TakerOutcome", type: "text" },
  ],
  records: [
    { size: 10, outcome: "G2" },
    { size: 5, outcome: "Legacy" },
    { size: 8, outcome: "G2" },
  ],
};
const calc = {
  id: "sheet-c",
  type: "sheet",
  role: "calculation",
  title: "Calculation",
  columns: [
    { id: "col-0", title: "A", width: 120 },
    { id: "col-1", title: "B", width: 120 },
    { id: "col-2", title: "C", width: 160 },
  ],
  cells: {
    "0,0": "Kalshi",
    "1,0": "G2",
    "2,0": "= SUM(Kalshi!Size WHERE Kalshi!TakerOutcome = B1)",
  },
};

const sheets = formulaSheetsFromBlocks([kalshi, calc]);
assert.equal(sheets.length, 2);
assert.equal(sheets[0].rows.length, 3);
assert.equal(sheets[1].rows[0]["col-1"], "G2");
assert.equal(sheets[0].alias, "Kalshi");

const result = evaluateCalculationCell(calc.cells["2,0"], {
  sheetId: calc.id,
  columns: calc.columns,
  cells: calc.cells,
  sheets,
});
assert.equal(result.error, "");
assert.equal(result.value, 18);

const poly = {
  id: "sheet-poly",
  type: "sheet",
  title: "Polymarket · Trades · Polymarket Live 2",
  columns: [
    { id: "size", title: "Size", type: "number" },
    { id: "outcome", title: "Outcome", type: "text" },
  ],
  records: [
    { size: 2, outcome: "yes" },
    { size: 3, outcome: "yes" },
  ],
};
const polySheets = formulaSheetsFromBlocks([poly, calc]);
assert.equal(polySheets[0].alias, "Trades");
assert.equal(
  formulaToDisplayLabels("=#sheet-poly!#size", polySheets, { sheetId: calc.id }),
  "=Trades!Size",
);
assert.equal(
  formulaToStableIds("=SUM(Trades!Size)", polySheets, { sheetId: calc.id }),
  "=SUM(#sheet-poly!#size)",
);
const stableEval = evaluateCalculationCell("=SUM(#sheet-poly!#size)", {
  sheetId: calc.id,
  columns: calc.columns,
  cells: {},
  sheets: polySheets,
});
assert.equal(stableEval.error, "");
assert.equal(stableEval.value, 5);

const dash = formulaSheetsFromDashboard(
  {
    "tab-1": [kalshi],
    "tab-2": [{ ...calc, id: "sheet-c2", title: "Kalshi" }],
  },
  { tabOrder: ["tab-1", "tab-2"] },
);
assert.equal(dash[0].title, "Kalshi");
assert.equal(dash[1].title, "Kalshi 2");
assert.equal(dash[1].tabId, "tab-2");
assert.equal(dash[0].alias, "Kalshi");
assert.equal(dash[1].alias, "Kalshi 2");

// Multi-sheet alias collision: two · Trades · sheets → Trades / Trades 2 (ids stay unique).
const twoTrades = formulaSheetsFromDashboard(
  {
    "tab-a": [
      {
        id: "poly-1",
        type: "sheet",
        title: "Polymarket · Trades · Live A",
        columns: [{ id: "size", title: "Size" }],
        records: [],
      },
    ],
    "tab-b": [
      {
        id: "poly-2",
        type: "sheet",
        title: "Polymarket · Trades · Live B",
        columns: [{ id: "size", title: "Size" }],
        records: [],
      },
    ],
  },
  { tabOrder: ["tab-a", "tab-b"] },
);
assert.equal(twoTrades[0].alias, "Trades");
assert.equal(twoTrades[1].alias, "Trades 2");
assert.equal(twoTrades[0].id, "poly-1");
assert.equal(twoTrades[1].id, "poly-2");
assert.equal(
  formulaToStableIds("=SUM(Trades!Size)+SUM('Trades 2'!Size)", twoTrades),
  "=SUM(#poly-1!#size)+SUM(#poly-2!#size)",
);

// Relative paste: copy C1 `=B1` → paste C2 shifts row (B1→B2); column stays B.
assert.equal(
  offsetFormulaReferences("=B1", {
    rowDelta: 1,
    colDelta: 0,
    sheets,
    sheetId: calc.id,
  }),
  "=#col-1[2]",
);
assert.equal(
  offsetFormulaReferences("=#col-1[1]", {
    rowDelta: 1,
    colDelta: 0,
    sheets,
    sheetId: calc.id,
  }),
  "=#col-1[2]",
);
// Horizontal: C1 `=B1` → D1 shifts column (B→C); row stays 1.
assert.equal(
  offsetFormulaReferences("=B1", {
    rowDelta: 0,
    colDelta: 1,
    sheets,
    sheetId: calc.id,
  }),
  "=#col-2[1]",
);
// Cross-sheet id refs keep `#sheetId` and only shift the cell address.
assert.equal(
  offsetFormulaReferences("=#sheet-poly!#size[1]", {
    rowDelta: 2,
    colDelta: 0,
    sheets: polySheets,
    sheetId: calc.id,
  }),
  "=#sheet-poly!#size[3]",
);
// Column-only refs ignore row deltas; col deltas remaps the column id.
assert.equal(
  offsetFormulaReferences("=SUM(B)", {
    rowDelta: 3,
    colDelta: 0,
    sheets,
    sheetId: calc.id,
  }),
  "=SUM(#col-1)",
);
assert.equal(
  offsetFormulaReferences("=SUM(B)", {
    rowDelta: 0,
    colDelta: 1,
    sheets,
    sheetId: calc.id,
  }),
  "=SUM(#col-2)",
);
assert.equal(
  offsetFormulaReferences("=B1", {
    rowDelta: -1,
    colDelta: 0,
    sheets,
    sheetId: calc.id,
  }),
  "=#REF!",
);
assert.deepEqual(
  remapPastedFormulaValues([["=B1", "hello"], ["=#col-0[1]"]], {
    rowDelta: 1,
    colDelta: 0,
    sheets,
    sheetId: calc.id,
  }),
  [["=#col-1[2]", "hello"], ["=#col-0[2]"]],
);

console.log("calculationSheet.test.js ok");
