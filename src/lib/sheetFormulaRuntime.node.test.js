/**
 * Node smoke tests for sheetFormulaRuntime + Formualizer (SUM, SUMIF, IF, arithmetic).
 * Run: node --import ./scripts/register-alias.mjs src/lib/sheetFormulaRuntime.node.test.js
 * Or: npm run test:sheet-formula
 */
import assert from "node:assert/strict";

import {
  createSheetFormulaRuntime,
  isSheetFormulaRuntimeEnabled,
  SHEET_FORMULA_RUNTIME_FLAG,
} from "@/lib/sheetFormulaRuntime/index.js";

assert.equal(
  typeof isSheetFormulaRuntimeEnabled(),
  "boolean",
  "feature flag helper should return a boolean",
);
assert.equal(SHEET_FORMULA_RUNTIME_FLAG, "NEXT_PUBLIC_SHEET_FORMULA_RUNTIME");

const runtime = await createSheetFormulaRuntime({ mode: "node", force: true });
assert.equal(runtime.mode, "node");

const sheets = [
  {
    id: "sheet-trades",
    title: "Trades",
    columns: [
      { id: "a", title: "A" },
      { id: "b", title: "B" },
      { id: "c", title: "C" },
      { id: "d", title: "D" },
    ],
    rows: [
      { a: 10, b: "=SUM(A1:A3)", c: "yes", d: 5 },
      { a: 20, b: '=IF(B1>50,"big","small")', c: "no", d: 7 },
      { a: 30, b: "=A1+A2*2", c: "yes", d: 11 },
      { a: null, b: '=SUMIF(C1:C3,"yes",D1:D3)', c: null, d: null },
    ],
  },
];

await runtime.loadFromSheets(sheets);

const sum = await runtime.evaluateCell({ sheetId: "sheet-trades", col: 1, row: 0 });
assert.equal(sum.error, "");
assert.equal(sum.value, 60);

const iff = await runtime.evaluateCell({ sheetId: "sheet-trades", col: 1, row: 1 });
assert.equal(iff.error, "");
assert.equal(iff.value, "big");

const arith = await runtime.evaluateCell({ sheetId: "sheet-trades", col: 1, row: 2 });
assert.equal(arith.error, "");
assert.equal(arith.value, 50);

const sumif = await runtime.evaluateCell({ sheetId: "sheet-trades", col: 1, row: 3 });
assert.equal(sumif.error, "");
assert.equal(sumif.value, 16);

const range = await runtime.evaluateRange({
  sheetId: "sheet-trades",
  startCol: 1,
  startRow: 0,
  endCol: 1,
  endRow: 3,
});
assert.equal(range.values.length, 4);
assert.equal(range.values[0][0].value, 60);
assert.equal(range.values[3][0].value, 16);

// Dirty / recalc hooks (P0 runtime surface for live vs snapshot UX later).
runtime.markDirty({ sheetId: "sheet-trades", col: 0, row: 0 });
assert.equal(runtime.getDirtyCount(), 1);
await runtime.setValue({ sheetId: "sheet-trades", col: 0, row: 0, value: 100 });
await runtime.recalc();
assert.equal(runtime.getDirtyCount(), 0);
const sumAfter = await runtime.evaluateCell({ sheetId: "sheet-trades", col: 1, row: 0 });
assert.equal(sumAfter.value, 150);

// Flag-gated constructor (without force) must refuse when env is off.
const previous = process.env[SHEET_FORMULA_RUNTIME_FLAG];
delete process.env[SHEET_FORMULA_RUNTIME_FLAG];
await assert.rejects(
  () => createSheetFormulaRuntime({ mode: "node" }),
  /disabled/i,
);
process.env[SHEET_FORMULA_RUNTIME_FLAG] = "1";
const flagged = await createSheetFormulaRuntime({ mode: "node" });
assert.equal(flagged.mode, "node");
await flagged.dispose();
if (previous == null) delete process.env[SHEET_FORMULA_RUNTIME_FLAG];
else process.env[SHEET_FORMULA_RUNTIME_FLAG] = previous;

// Sparse dashboard cells hydrate through the same adapter.
const fromBlocks = await createSheetFormulaRuntime({ mode: "node", force: true });
await fromBlocks.loadFromBlocks([
  {
    id: "calc-1",
    type: "sheet",
    role: "calculation",
    title: "Calc",
    columns: [
      { id: "col-0", title: "A" },
      { id: "col-1", title: "B" },
    ],
    cells: {
      "0,0": 2,
      "0,1": 3,
      "1,0": "=A1*A2",
    },
  },
]);
const product = await fromBlocks.evaluateCell({ sheetId: "calc-1", col: 1, row: 0 });
assert.equal(product.error, "");
assert.equal(product.value, 6);
await fromBlocks.dispose();

await runtime.dispose();

console.log("sheetFormulaRuntime.node.test.js: ok");
