/**
 * Fixture smoke for MCP formula primitives (no Mongo).
 * Run: node --import ./scripts/register-alias.mjs src/lib/mcp/sheetFormulas.test.js
 * Or: npm run test:mcp-sheet-formulas
 */
import assert from "node:assert/strict";

import {
  assertSheetFormulaMcpEnabled,
  evaluateFormulaAgainstBlocks,
  findSheetBlock,
  getRangeFromBlocks,
  listSheetFormulasFromBlocks,
  setCellFormulaOnBlocks,
  writeSheetCellValue,
} from "@/lib/mcp/sheetFormulas.js";
import { SHEET_FORMULA_RUNTIME_FLAG } from "@/lib/sheetFormulaRuntime/flag.js";

function fixtureBlocks() {
  return {
    research: [
      {
        id: "sheet-trades",
        type: "sheet",
        title: "Polymarket trades",
        columns: [
          { id: "outcome", title: "Outcome", type: "string" },
          { id: "size", title: "Size", type: "number" },
          { id: "venue", title: "Venue", type: "string" },
        ],
        records: [
          { outcome: "yes", size: 10, venue: "polymarket" },
          { outcome: "no", size: 4, venue: "polymarket" },
          { outcome: "yes", size: 6, venue: "kalshi" },
          { outcome: "yes", size: 3, venue: "kalshi" },
        ],
      },
      {
        id: "sheet-calc",
        type: "sheet",
        role: "calculation",
        title: "Calc",
        columns: [
          { id: "col-0", title: "A", type: "text" },
          { id: "col-1", title: "B", type: "text" },
        ],
        cells: {
          "0,0": '=SUMIF(\'Polymarket trades\'!Venue,"kalshi",\'Polymarket trades\'!Size)',
        },
        formulaModes: { "0,0": "live" },
      },
    ],
  };
}

// Flag gate
{
  const previous = process.env[SHEET_FORMULA_RUNTIME_FLAG];
  delete process.env[SHEET_FORMULA_RUNTIME_FLAG];
  try {
    assert.throws(() => assertSheetFormulaMcpEnabled(), /SHEET_FORMULA_RUNTIME/i);
  } finally {
    if (previous == null) delete process.env[SHEET_FORMULA_RUNTIME_FLAG];
    else process.env[SHEET_FORMULA_RUNTIME_FLAG] = previous;
  }
}
assertSheetFormulaMcpEnabled({ force: true });

const blocks = fixtureBlocks();
assert.equal(findSheetBlock(blocks, "sheet-calc")?.block.id, "sheet-calc");
assert.equal(findSheetBlock(blocks, "Calc")?.block.id, "sheet-calc");
assert.equal(findSheetBlock(blocks, "missing"), null);

// list_sheet_formulas
const listed = await listSheetFormulasFromBlocks(blocks, {
  sheet_id: "sheet-calc",
  force: true,
});
assert.equal(listed.formula_count, 1);
assert.equal(listed.formulas[0].recalc_mode, "live");
assert.equal(listed.formulas[0].error, "");
assert.equal(listed.formulas[0].value, 9);
assert.equal(listed.runtime, "sheetFormulaRuntime");
assert.equal(listed.engine, "formualizer");
assert.equal(listed.mode, "node");

// get_range
const range = await getRangeFromBlocks(blocks, {
  sheet_id: "sheet-calc",
  start_col: 0,
  start_row: 0,
  end_col: 0,
  end_row: 0,
  force: true,
});
assert.equal(range.values[0][0].value, 9);
assert.match(String(range.values[0][0].formula || ""), /SUMIF/i);

// evaluate_formula (ephemeral scratch — no JSON write of formula onto calc)
const beforeCells = JSON.stringify(blocks.research[1].cells);
const ephemeral = await evaluateFormulaAgainstBlocks(blocks, {
  formula: '=SUMIF(\'Polymarket trades\'!Outcome,"yes",\'Polymarket trades\'!Size)',
  force: true,
});
assert.equal(ephemeral.ephemeral, true);
assert.equal(ephemeral.persisted, false);
assert.equal(ephemeral.value, 19);
assert.equal(JSON.stringify(blocks.research[1].cells), beforeCells, "evaluate must not persist");

// evaluate_formula hosted on a sheet cell (runtime-only; JSON unchanged until set_cell_formula)
const hosted = await evaluateFormulaAgainstBlocks(blocks, {
  sheet_id: "sheet-calc",
  col: 1,
  row: 0,
  formula: "=2+3",
  force: true,
});
assert.equal(hosted.ephemeral, false);
assert.equal(hosted.value, 5);
assert.equal(blocks.research[1].cells["1,0"], undefined);

// set_cell_formula mutates JSON + returns Formualizer value
const yesSumFormula = '=SUMIF(\'Polymarket trades\'!Outcome,"yes",\'Polymarket trades\'!Size)';
const setResult = await setCellFormulaOnBlocks(blocks, {
  sheet_id: "sheet-calc",
  col: 1,
  row: 0,
  formula: yesSumFormula,
  recalc_mode: "snapshot",
  force: true,
});
assert.equal(setResult.value, 19);
assert.equal(setResult.recalc_mode, "snapshot");
assert.equal(blocks.research[1].cells["1,0"], yesSumFormula);
assert.equal(blocks.research[1].formulaModes["1,0"], "snapshot");

// WHERE sugar rejected (kept on columnFormula path)
await assert.rejects(
  () =>
    setCellFormulaOnBlocks(blocks, {
      sheet_id: "sheet-calc",
      col: 0,
      row: 1,
      formula: "=SUM(Size WHERE Outcome = \"yes\")",
      force: true,
    }),
  /WHERE sugar/i,
);

// writeSheetCellValue helper
const blank = {
  id: "blank",
  type: "sheet",
  title: "Blank",
  columns: [{ id: "col-0", title: "A" }],
  cells: {},
};
writeSheetCellValue(blank, { col: 0, row: 0, value: "=1+1" });
assert.equal(blank.cells["0,0"], "=1+1");

console.log("sheetFormulas.test.js: ok");
