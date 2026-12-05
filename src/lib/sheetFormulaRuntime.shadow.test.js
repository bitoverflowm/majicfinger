/**
 * P1 shadow dual-run tests: columnFormula vs Formualizer + computed-value same-sheet refs.
 * Run: npm run test:sheet-formula-shadow
 * Or: node --import ./scripts/register-alias.mjs src/lib/sheetFormulaRuntime.shadow.test.js
 */
import assert from "node:assert/strict";

import { evaluateCalculationCell } from "@/lib/calculationSheet.js";
import { evaluateCellFormula } from "@/lib/columnFormula.js";
import {
  createSheetFormulaRuntime,
  isSheetFormulaShadowEnabled,
  SHEET_FORMULA_SHADOW_FLAG,
  SHEET_FORMULA_RUNTIME_FLAG,
  shadowCompareSheets,
  formatShadowMismatch,
  listFormulaCells,
} from "@/lib/sheetFormulaRuntime/index.js";

// --- Flag: shadow is opt-in only (runtime is always on; does not force shadow) ---
const prevShadow = process.env[SHEET_FORMULA_SHADOW_FLAG];
const prevRuntime = process.env[SHEET_FORMULA_RUNTIME_FLAG];
delete process.env[SHEET_FORMULA_SHADOW_FLAG];
delete process.env[SHEET_FORMULA_RUNTIME_FLAG];
assert.equal(isSheetFormulaShadowEnabled(), false);
process.env[SHEET_FORMULA_RUNTIME_FLAG] = "1";
assert.equal(isSheetFormulaShadowEnabled(), false, "runtime env must not auto-enable shadow");
delete process.env[SHEET_FORMULA_RUNTIME_FLAG];
process.env[SHEET_FORMULA_SHADOW_FLAG] = "1";
assert.equal(isSheetFormulaShadowEnabled(), true);
if (prevShadow == null) delete process.env[SHEET_FORMULA_SHADOW_FLAG];
else process.env[SHEET_FORMULA_SHADOW_FLAG] = prevShadow;
if (prevRuntime == null) delete process.env[SHEET_FORMULA_RUNTIME_FLAG];
else process.env[SHEET_FORMULA_RUNTIME_FLAG] = prevRuntime;

const columns = [
  { id: "a", title: "A", type: "number" },
  { id: "b", title: "B", type: "number" },
  { id: "c", title: "C", type: "number" },
];

// Same-sheet chain: A1 literal, B1 formula, C1 refs B1.
// columnFormula reads stored formula text for B1 → C1 empty/null.
// Formualizer uses computed values (Excel) → C1 = 20.
const chainRows = [{ a: 10, b: "=A1*2", c: "=B1" }];
const chainSheets = [
  {
    id: "calc-chain",
    title: "Calc",
    role: "calculation",
    columns,
    rows: chainRows,
  },
];

const legacyB = evaluateCellFormula("=A1*2", {
  columns,
  rows: chainRows,
  sheets: chainSheets,
  sheetId: "calc-chain",
});
assert.equal(legacyB.error, "");
assert.equal(legacyB.value, 20);

const legacyC = evaluateCalculationCell("=B1", {
  sheetId: "calc-chain",
  columns,
  rows: chainRows,
  sheets: chainSheets,
});
// Legacy path does NOT follow computed values for same-sheet formula cells.
assert.equal(legacyC.error, "");
assert.notEqual(legacyC.value, 20);

const runtime = await createSheetFormulaRuntime({ mode: "node" });
await runtime.loadFromSheets(chainSheets);
const runtimeB = await runtime.evaluateCell({ sheetId: "calc-chain", col: 1, row: 0 });
const runtimeC = await runtime.evaluateCell({ sheetId: "calc-chain", col: 2, row: 0 });
assert.equal(runtimeB.error, "");
assert.equal(runtimeB.value, 20);
assert.equal(runtimeC.error, "");
assert.equal(runtimeC.value, 20, "Formualizer same-sheet refs must use computed values");
await runtime.dispose();

const chainReport = await shadowCompareSheets({
  sheets: chainSheets,
  mode: "node",
  force: true, // shadow dual-run still opt-in; force for this compare
});
assert.ok(chainReport.compared >= 2);
const cMismatch = chainReport.mismatches.find((m) => m.a1 === "C1" || (m.col === 2 && m.row === 0));
assert.ok(cMismatch, "shadow must report C1 mismatch (legacy formula-text vs runtime computed)");
assert.equal(cMismatch.runtime.value, 20);
assert.match(formatShadowMismatch(cMismatch), /sheetFormulaShadow/);

// Matching Excel-style cells (both engines understand letter A1 + arithmetic) should not mismatch.
const matchSheets = [
  {
    id: "calc-match",
    title: "Match",
    role: "calculation",
    columns: [
      { id: "a", title: "A", type: "number" },
      { id: "b", title: "B", type: "number" },
    ],
    rows: [
      { a: 2, b: 3 },
      { a: "=A1+B1", b: "=A1*2" },
    ],
  },
];
const matchReport = await shadowCompareSheets({ sheets: matchSheets, mode: "node", force: true });
assert.equal(
  matchReport.mismatches.length,
  0,
  `unexpected mismatches: ${matchReport.mismatches.map(formatShadowMismatch).join("; ")}`,
);
assert.equal(matchReport.compared, 2);

// WHERE sugar still works on the old (display) path.
const tradeColumns = [
  { id: "size", title: "Size", type: "number" },
  { id: "outcome", title: "Outcome", type: "text" },
];
const tradeRows = [
  { size: 10, outcome: "Yes" },
  { size: 5, outcome: "No" },
  { size: 8, outcome: "Yes" },
];
const whereCalcColumns = [
  { id: "col-0", title: "A", type: "text" },
  { id: "col-1", title: "B", type: "text" },
  { id: "col-2", title: "C", type: "text" },
];
const whereCalcRows = [
  {
    "col-0": "Yes",
    "col-1": "Yes",
    "col-2": "= SUM(Trades!Size WHERE Trades!Outcome = B1)",
  },
];
const whereSheets = [
  { id: "trades", title: "Trades", columns: tradeColumns, rows: tradeRows },
  {
    id: "calc-where",
    title: "Calculation",
    role: "calculation",
    columns: whereCalcColumns,
    rows: whereCalcRows,
  },
];
const whereLegacy = evaluateCalculationCell(whereCalcRows[0]["col-2"], {
  sheetId: "calc-where",
  columns: whereCalcColumns,
  rows: whereCalcRows,
  sheets: whereSheets,
});
assert.equal(whereLegacy.error, "");
assert.equal(whereLegacy.value, 18);

const whereReport = await shadowCompareSheets({
  sheets: whereSheets,
  sheetIds: ["calc-where"],
  mode: "node",
  force: true,
});
assert.ok(whereReport.compared >= 1);
const whereMismatch = whereReport.mismatches.find((m) => m.kind === "where_gap" || m.formula.includes("WHERE"));
assert.ok(
  whereMismatch,
  "WHERE formulas should surface as shadow gaps (Formualizer does not parse Lychee WHERE yet)",
);

assert.deepEqual(
  listFormulaCells(chainSheets[0]).map((c) => c.a1),
  ["B1", "C1"],
);

console.log("sheetFormulaRuntime.shadow.test.js: ok");
