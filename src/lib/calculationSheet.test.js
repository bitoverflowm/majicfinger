import assert from "node:assert/strict";

import {
  createCalculationSheetFields,
  evaluateCalculationCell,
  formulaReferenceText,
  formulaSheetsFromBlocks,
  formulaSheetsFromDashboard,
  insertFormulaSnippet,
  isCalculationSheet,
  isEquationDraft,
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
  formulaReferenceText({
    column: { title: "Count Fp" },
    row: null,
    sheetTitle: "Kalshi Trades",
    sameSheet: false,
  }),
  "'Kalshi Trades'!Count Fp",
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

const result = evaluateCalculationCell(calc.cells["2,0"], {
  sheetId: calc.id,
  columns: calc.columns,
  cells: calc.cells,
  sheets,
});
assert.equal(result.error, "");
assert.equal(result.value, 18);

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

console.log("calculationSheet.test.js ok");
