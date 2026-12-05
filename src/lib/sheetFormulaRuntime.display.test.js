/**
 * P2 display cutover + live/snapshot formulaModes storage tests.
 * Run: npm run test:sheet-formula-display
 */
import assert from "node:assert/strict";

import { cleanFormulaModes } from "@/lib/sheetFormulaRuntime/formulaModes.js";
import {
  FORMULA_RECALC_LIVE,
  FORMULA_RECALC_SNAPSHOT,
  applyFormulaDisplayEntries,
  buildSheetFormulaDisplayMap,
  extractFormulaSheetTitles,
  formulaHasWhereSugar,
  formulaTouchesLiveFeed,
  getCachedFormulaDisplay,
  getCellFormulaRecalcMode,
  normalizeFormulaRecalcMode,
  promptFormulaRecalcMode,
  resetSheetFormulaDisplayForTests,
  resolveFormulaRecalcModeChoice,
  setCellFormulaRecalcMode,
  shouldUseSheetFormulaDisplay,
  SHEET_FORMULA_RUNTIME_FLAG,
} from "@/lib/sheetFormulaRuntime/index.js";

// Unset env — Formualizer display path must still be on.
const prevRuntime = process.env[SHEET_FORMULA_RUNTIME_FLAG];
delete process.env[SHEET_FORMULA_RUNTIME_FLAG];

assert.equal(
  shouldUseSheetFormulaDisplay({ type: "sheet", role: "calculation", cells: {} }),
  true,
  "calc sheets cut over with no env flag",
);
assert.equal(
  shouldUseSheetFormulaDisplay({ type: "sheet", cells: {}, columns: [{ id: "col-0", title: "A" }] }),
  true,
  "blank Add-data sheets cut over with no env flag",
);
assert.equal(
  shouldUseSheetFormulaDisplay({
    type: "sheet",
    role: "calculation",
    records: [{ a: 1 }],
  }),
  false,
  "records/live sheets stay off the P2 display cutover",
);

assert.equal(normalizeFormulaRecalcMode("LIVE"), FORMULA_RECALC_LIVE);
assert.equal(normalizeFormulaRecalcMode("static"), FORMULA_RECALC_SNAPSHOT);
assert.equal(normalizeFormulaRecalcMode("hot"), FORMULA_RECALC_LIVE);
assert.equal(normalizeFormulaRecalcMode("nope", FORMULA_RECALC_SNAPSHOT), FORMULA_RECALC_SNAPSHOT);

assert.equal(getCellFormulaRecalcMode({ "1,2": "snapshot" }, 1, 2), FORMULA_RECALC_SNAPSHOT);
assert.equal(getCellFormulaRecalcMode({}, 0, 0), FORMULA_RECALC_LIVE);

const modes = setCellFormulaRecalcMode({ "0,0": "live" }, 1, 0, "snapshot");
assert.deepEqual(modes, { "0,0": "live", "1,0": "snapshot" });
assert.deepEqual(setCellFormulaRecalcMode(modes, 0, 0, null), { "1,0": "snapshot" });

const cleaned = cleanFormulaModes({
  "0,0": "live",
  "1,0": "SNAPSHOT",
  bad: "live",
  "2,0": "nope",
});
assert.deepEqual(cleaned, { "0,0": "live", "1,0": "snapshot" });
assert.equal(cleanFormulaModes(null), null);

assert.equal(formulaHasWhereSugar("=SUM(Size WHERE Outcome = B1)"), true);
assert.equal(formulaHasWhereSugar("=SUM(A1:A3)"), false);

const prompted = promptFormulaRecalcMode({
  existing: "live",
  promptFn: () => "snapshot",
});
assert.equal(prompted, FORMULA_RECALC_SNAPSHOT);
assert.equal(
  promptFormulaRecalcMode({ existing: "snapshot", promptFn: () => null }),
  FORMULA_RECALC_SNAPSHOT,
  "cancel keeps existing mode",
);

assert.deepEqual(
  extractFormulaSheetTitles(`=SUMIF('Polymarket trades'!Outcome,"yes",'Polymarket trades'!Size)`),
  ["Polymarket trades"],
);
assert.deepEqual(extractFormulaSheetTitles("=Kalshi!Size + A1"), ["Kalshi"]);
assert.deepEqual(
  extractFormulaSheetTitles('=SUMIF(A1:A3,"x",B1:B3)'),
  [],
  "no sheet bang → no titles",
);
assert.equal(
  formulaTouchesLiveFeed("=SUMIF('Kalshi trades'!Size,1,'Kalshi trades'!Size)", ["Kalshi trades"]),
  true,
);
assert.equal(
  formulaTouchesLiveFeed("=A1*2", ["Kalshi trades"]),
  false,
  "static same-sheet formula does not touch live feed",
);

assert.deepEqual(
  resolveFormulaRecalcModeChoice({ formula: "=A1*2", touchesLiveFeed: false }),
  { action: "silent", mode: FORMULA_RECALC_LIVE },
);
assert.deepEqual(
  resolveFormulaRecalcModeChoice({
    formula: "=SUMIF('Trades'!Size,1,'Trades'!Size)",
    touchesLiveFeed: true,
  }),
  { action: "prompt" },
);
assert.deepEqual(
  resolveFormulaRecalcModeChoice({
    formula: "=SUMIF('Trades'!Size,1,'Trades'!Size)",
    existingMode: "snapshot",
    touchesLiveFeed: true,
  }),
  { action: "keep", mode: FORMULA_RECALC_SNAPSHOT },
  "do not nag when mode already set",
);
assert.deepEqual(
  resolveFormulaRecalcModeChoice({ formula: "=SUM(Size WHERE Outcome = B1)", touchesLiveFeed: true }),
  { action: "clear" },
);

await resetSheetFormulaDisplayForTests();

const calcSheet = {
  id: "calc-1",
  title: "Calculation",
  role: "calculation",
  columns: [
    { id: "col-0", title: "A" },
    { id: "col-1", title: "B" },
    { id: "col-2", title: "C" },
  ],
  rows: [
    { "col-0": 10, "col-1": "=A1*2", "col-2": "=B1" },
  ],
};

const first = await buildSheetFormulaDisplayMap({
  sheets: [calcSheet],
  sheetIds: ["calc-1"],
  formulaModesBySheetId: {
    "calc-1": { "1,0": "live", "2,0": "snapshot" },
  },
  mode: "node",
});
assert.equal(first.enabled, true);
assert.equal(first.skippedWhere, 0);
assert.ok(first.liveCount >= 1);
assert.ok(first.snapshotCount >= 1);

const byKey = Object.fromEntries(
  first.entries.map((entry) => [`${entry.col},${entry.row}`, entry]),
);
assert.equal(byKey["1,0"].value, 20, "Formualizer display path evaluates =A1*2");
assert.equal(byKey["2,0"].value, 20, "same-sheet refs use computed values");
assert.equal(byKey["1,0"].mode, FORMULA_RECALC_LIVE);
assert.equal(byKey["2,0"].mode, FORMULA_RECALC_SNAPSHOT);

const firstApply = applyFormulaDisplayEntries(first.entries);
assert.equal(getCachedFormulaDisplay("calc-1", 1, 0)?.display, "20");
assert.equal(getCachedFormulaDisplay("calc-1", 2, 0)?.mode, FORMULA_RECALC_SNAPSHOT);
assert.ok(
  firstApply.every((cell) => cell.appeared && !cell.displayChanged),
  "first cache fill marks appeared, not displayChanged",
);

const liveRefresh = applyFormulaDisplayEntries([
  {
    sheetId: "calc-1",
    col: 1,
    row: 0,
    value: 100,
    display: "100",
    error: "",
    formula: "=A1*2",
    mode: FORMULA_RECALC_LIVE,
  },
  {
    sheetId: "calc-1",
    col: 2,
    row: 0,
    value: 20,
    display: "20",
    error: "",
    formula: "=B1",
    mode: FORMULA_RECALC_SNAPSHOT,
  },
]);
const liveCell = liveRefresh.find((cell) => cell.col === 1 && cell.row === 0);
const snapCell = liveRefresh.find((cell) => cell.col === 2 && cell.row === 0);
assert.equal(liveCell?.displayChanged, true, "live display change sets displayChanged");
assert.equal(liveCell?.appeared, false);
assert.equal(
  snapCell,
  undefined,
  "unchanged snapshot display is omitted from updated",
);

// Snapshot must not follow live dirtying of A1 when formula text is unchanged.
const mutated = {
  ...calcSheet,
  rows: [{ "col-0": 50, "col-1": "=A1*2", "col-2": "=B1" }],
};
const second = await buildSheetFormulaDisplayMap({
  sheets: [mutated],
  sheetIds: ["calc-1"],
  formulaModesBySheetId: {
    "calc-1": { "1,0": "live", "2,0": "snapshot" },
  },
  mode: "node",
  priorCache: new Map([
    [
      "calc-1:2,0",
      {
        value: 20,
        display: "20",
        error: "",
        formula: "=B1",
        mode: FORMULA_RECALC_SNAPSHOT,
      },
    ],
  ]),
});
const secondByKey = Object.fromEntries(
  second.entries.map((entry) => [`${entry.col},${entry.row}`, entry]),
);
assert.equal(secondByKey["1,0"].value, 100, "live cell refreshes when source changes");
assert.equal(
  secondByKey["2,0"].value,
  20,
  "snapshot cell keeps prior computed value when formula text is unchanged",
);

// WHERE stays off Formualizer display path.
const whereSheet = {
  id: "calc-where",
  title: "CalcWhere",
  role: "calculation",
  columns: [
    { id: "col-0", title: "A" },
    { id: "col-1", title: "B" },
  ],
  rows: [{ "col-0": "yes", "col-1": "=SUM(A1 WHERE A1 = B1)" }],
};
const whereReport = await buildSheetFormulaDisplayMap({
  sheets: [whereSheet],
  sheetIds: ["calc-where"],
  mode: "node",
});
assert.equal(whereReport.skippedWhere, 1);
assert.equal(whereReport.entries.length, 0);

await resetSheetFormulaDisplayForTests();

if (prevRuntime == null) delete process.env[SHEET_FORMULA_RUNTIME_FLAG];
else process.env[SHEET_FORMULA_RUNTIME_FLAG] = prevRuntime;

console.log("sheetFormulaRuntime.display.test.js: ok");
