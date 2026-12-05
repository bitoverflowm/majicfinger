/**
 * Raw numeric precision for Formualizer hydrate + columnFormula.
 * Run: node --import ./scripts/register-alias.mjs ./src/lib/sheetFormulaRuntime.normalize.test.js
 */
import assert from "node:assert/strict";

import { evaluateCellFormula } from "@/lib/columnFormula.js";
import { formulaSheetsFromBlocks } from "@/lib/calculationSheet.js";
import {
  coerceLycheeCellInput,
  isCompactDisplayNumber,
  parseFormulaNumber,
  writeOpsForSheet,
} from "@/lib/sheetFormulaRuntime/index.js";

assert.equal(parseFormulaNumber(381214.5678), 381214.5678);
assert.equal(parseFormulaNumber("381,214.5678"), 381214.5678);
assert.equal(parseFormulaNumber("1.5e3"), 1500);
assert.equal(parseFormulaNumber("381.21K"), null, "compact display must not round into calc");
assert.equal(parseFormulaNumber("$1,200.5"), 1200.5);
assert.equal(isCompactDisplayNumber("381.21K"), true);
assert.equal(isCompactDisplayNumber(381214.5678), false);

assert.deepEqual(coerceLycheeCellInput(381214.5678), { kind: "value", value: 381214.5678 });
assert.deepEqual(coerceLycheeCellInput("381,214.5678"), { kind: "value", value: 381214.5678 });
assert.deepEqual(coerceLycheeCellInput("381.21K"), { kind: "empty" });
assert.deepEqual(coerceLycheeCellInput({ raw: 381214.5678, display: "381.21K" }), {
  kind: "value",
  value: 381214.5678,
});

// Prefer records (raw) over cells (compact display) when building formula sheets.
const sheets = formulaSheetsFromBlocks([
  {
    id: "trades",
    type: "sheet",
    title: "Trades",
    columns: [
      { id: "size", title: "Size", type: "number" },
      { id: "outcome", title: "Outcome" },
    ],
    cells: { "0,0": "381.21K", "1,0": "yes" },
    records: [{ size: 381214.5678, outcome: "yes" }],
  },
]);
assert.equal(sheets[0].rows[0].size, 381214.5678);
const ops = writeOpsForSheet(sheets[0]);
const sizeOp = ops.find((op) => op.op === "setValue" && op.col === 1 && op.row === 1);
assert.equal(sizeOp?.value, 381214.5678);

// columnFormula SUM uses raw number from records, not compact cell label.
const sum = evaluateCellFormula("=SUM(Size)", {
  columns: sheets[0].columns,
  rows: sheets[0].rows,
  sheets,
  sheetId: "trades",
});
assert.equal(sum.error, "");
assert.equal(sum.value, 381214.5678);

// Compact-only rows stay out of math (no silent 381210 rounding).
const compactOnly = evaluateCellFormula("=SUM(Size)", {
  columns: [{ id: "size", title: "Size", type: "number" }],
  rows: [{ size: "381.21K" }, { size: 100 }],
  sheets: [],
  sheetId: "t",
});
assert.equal(compactOnly.value, 100);

console.log("sheetFormulaRuntime.normalize.test.js: ok");
