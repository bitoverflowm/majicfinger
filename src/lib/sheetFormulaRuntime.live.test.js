/**
 * P4 live incremental dirty-on-append + snapshot skip tests.
 * Run: npm run test:sheet-formula-live
 */
import assert from "node:assert/strict";

import {
  FORMULA_RECALC_LIVE,
  FORMULA_RECALC_SNAPSHOT,
  SHEET_FORMULA_RUNTIME_FLAG,
  applyLiveIncrementalRecalc,
  applyLiveSheetRowPatch,
  classifyLiveRecordMutation,
  createSheetFormulaRuntime,
  liveRecordsFingerprint,
  overlayLiveRecordsOntoFormulaSheets,
  recordsToValueGrid,
  refreshLiveFormulaDisplays,
  resetLiveFormulaIncrementalForTests,
} from "@/lib/sheetFormulaRuntime/index.js";

await resetLiveFormulaIncrementalForTests();

// --- classify append / prepend / replace ---
assert.equal(classifyLiveRecordMutation([], []).kind, "noop");
assert.equal(
  classifyLiveRecordMutation([{ id: "a" }], [{ id: "a" }, { id: "b" }]).kind,
  "append",
);
assert.deepEqual(classifyLiveRecordMutation([{ id: "a" }], [{ id: "a" }, { id: "b" }]), {
  kind: "append",
  addedCount: 1,
  startRow: 1,
  previousCount: 1,
  nextCount: 2,
});
assert.equal(
  classifyLiveRecordMutation([{ id: "a" }], [{ id: "b" }, { id: "a" }]).kind,
  "prepend",
);
assert.equal(
  classifyLiveRecordMutation([{ id: "a" }], [{ id: "z" }]).kind,
  "replace",
);

assert.ok(liveRecordsFingerprint([{ trade_id: "t1", size: 2 }]).startsWith("1:"));
assert.deepEqual(
  recordsToValueGrid([{ id: "outcome" }, { id: "size" }], [{ outcome: "yes", size: 10 }]),
  [["yes", 10]],
);

const overlaid = overlayLiveRecordsOntoFormulaSheets(
  [
    { id: "trades", title: "Trades", columns: [{ id: "size" }], rows: [{ size: 1 }] },
    { id: "calc", title: "Calc", columns: [{ id: "a" }], rows: [{ a: "=1" }] },
  ],
  {
    "tab:trades": { liveRecords: [{ size: 9 }, { size: 8 }] },
  },
);
assert.equal(overlaid[0].rows.length, 2);
assert.equal(overlaid[0].rows[0].size, 9);
assert.equal(overlaid[1].rows[0].a, "=1");

// --- dirty-on-append: SUMIF yes contracts update when a live row arrives ---
const runtime = await createSheetFormulaRuntime({ mode: "node" });

const tradesSheet = {
  id: "sheet-trades",
  title: "Kalshi trades",
  columns: [
    { id: "outcome", title: "Outcome" },
    { id: "size", title: "Size" },
  ],
  rows: [
    { outcome: "yes", size: 10 },
    { outcome: "no", size: 5 },
    { outcome: "yes", size: 7 },
  ],
};

const calcSheet = {
  id: "sheet-calc",
  title: "Calculation",
  role: "calculation",
  columns: [
    { id: "col-0", title: "A" },
    { id: "col-1", title: "B" },
  ],
  rows: [
    {
      // Lychee pointer refs (P3) — expand to Excel A1 before Formualizer.
      "col-0": "=SUMIF('Kalshi trades'!Outcome,\"yes\",'Kalshi trades'!Size)",
      "col-1": "=SUMIF('Kalshi trades'!Outcome,\"yes\",'Kalshi trades'!Size)",
    },
  ],
};

await runtime.loadFromSheets([tradesSheet, calcSheet]);

const liveBefore = await runtime.evaluateCell({ sheetId: "sheet-calc", col: 0, row: 0 });
assert.equal(liveBefore.error, "");
assert.equal(liveBefore.value, 17, "initial SUMIF yes size");

const snapshotBefore = await runtime.evaluateCell({ sheetId: "sheet-calc", col: 1, row: 0 });
assert.equal(snapshotBefore.value, 17);

const appended = [
  ...tradesSheet.rows,
  { outcome: "yes", size: 3 },
];
const mutation = await applyLiveSheetRowPatch(runtime, {
  sheetId: "sheet-trades",
  columns: tradesSheet.columns,
  previousRows: tradesSheet.rows,
  nextRows: appended,
});
assert.equal(mutation.kind, "append");
assert.equal(mutation.addedCount, 1);
assert.equal(mutation.startRow, 3);
assert.ok(mutation.wroteCells >= 1);
assert.equal(mutation.fullSheetRewrite, false, "append must not rewrite the whole live sheet");

await runtime.recalc({ all: false });
const liveAfterPatch = await runtime.evaluateCell({ sheetId: "sheet-calc", col: 0, row: 0 });
assert.equal(liveAfterPatch.value, 20, "SUMIF updates after live append");

// --- full incremental path honors formulaModes live vs snapshot ---
const priorCache = new Map([
  [
    "sheet-calc:0,0",
    {
      value: 17,
      display: "17",
      error: "",
      formula: calcSheet.rows[0]["col-0"],
      mode: FORMULA_RECALC_LIVE,
    },
  ],
  [
    "sheet-calc:1,0",
    {
      value: 17,
      display: "17",
      error: "",
      formula: calcSheet.rows[0]["col-1"],
      mode: FORMULA_RECALC_SNAPSHOT,
    },
  ],
]);

const sheetsAfter = [
  { ...tradesSheet, rows: appended },
  calcSheet,
];

const report = await applyLiveIncrementalRecalc({
  runtime,
  previousSheets: [tradesSheet, calcSheet],
  sheets: sheetsAfter,
  sheetIds: ["sheet-calc"],
  formulaModesBySheetId: {
    "sheet-calc": {
      "0,0": FORMULA_RECALC_LIVE,
      "1,0": FORMULA_RECALC_SNAPSHOT,
    },
  },
  priorCache,
});

assert.equal(report.incremental, true);
assert.equal(report.patchedSheets, 1);
assert.equal(report.mutations[0]?.kind, "append");
assert.ok(report.liveCount >= 1);
assert.ok(report.snapshotSkipped >= 1);

const byKey = Object.fromEntries(report.entries.map((e) => [`${e.col},${e.row}`, e]));
assert.equal(byKey["0,0"].value, 20, "live cell follows append");
assert.equal(byKey["0,0"].mode, FORMULA_RECALC_LIVE);
assert.equal(byKey["1,0"].value, 17, "snapshot cell skips hot recalc");
assert.equal(byKey["1,0"].mode, FORMULA_RECALC_SNAPSHOT);

// --- Polymarket-style prepend also dirties dependents ---
const prepended = [{ outcome: "yes", size: 100 }, ...appended];
const prependMutation = await applyLiveSheetRowPatch(runtime, {
  sheetId: "sheet-trades",
  columns: tradesSheet.columns,
  previousRows: appended,
  nextRows: prepended,
});
assert.equal(prependMutation.kind, "prepend");
assert.equal(prependMutation.fullSheetRewrite, true);

const prependRefresh = await refreshLiveFormulaDisplays({
  runtime,
  sheets: [
    { ...tradesSheet, rows: prepended },
    calcSheet,
  ],
  sheetIds: ["sheet-calc"],
  formulaModesBySheetId: {
    "sheet-calc": {
      "0,0": FORMULA_RECALC_LIVE,
      "1,0": FORMULA_RECALC_SNAPSHOT,
    },
  },
  priorCache: new Map([
    [
      "sheet-calc:1,0",
      {
        value: 17,
        display: "17",
        error: "",
        formula: calcSheet.rows[0]["col-1"],
        mode: FORMULA_RECALC_SNAPSHOT,
      },
    ],
  ]),
});
const prependByKey = Object.fromEntries(prependRefresh.entries.map((e) => [`${e.col},${e.row}`, e]));
assert.equal(prependByKey["0,0"].value, 120, "live SUMIF follows prepend");
assert.equal(prependByKey["1,0"].value, 17, "snapshot still skipped after prepend");

// Unset env must not disable live incremental scheduling.
const previous = process.env[SHEET_FORMULA_RUNTIME_FLAG];
delete process.env[SHEET_FORMULA_RUNTIME_FLAG];
const { scheduleLiveFormulaIncremental } = await import("@/lib/sheetFormulaRuntime/index.js");
const scheduled = scheduleLiveFormulaIncremental({
  sheets: sheetsAfter,
  debounceMs: 0,
  force: true,
});
assert.doesNotMatch(String(scheduled.reason || ""), /SHEET_FORMULA_RUNTIME/i);
if (previous == null) delete process.env[SHEET_FORMULA_RUNTIME_FLAG];
else process.env[SHEET_FORMULA_RUNTIME_FLAG] = previous;

await runtime.dispose();
await resetLiveFormulaIncrementalForTests();

console.log("sheetFormulaRuntime.live.test.js: ok");
