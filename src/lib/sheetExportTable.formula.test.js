import assert from "node:assert/strict";
import test from "node:test";
import * as XLSX from "xlsx";
import { chartSheetSummary } from "./chartSources.js";
import { formatCalculationDisplay } from "./calculationSheet.js";
import { sheetCsvBody, sheetExportTableFromDocument, sheetJsonBody } from "./sheetExportTable.js";

test("sheet export writes formula results the grid shows", () => {
  const block = {
    id: "block-formula",
    type: "sheet",
    title: "Data sheet",
    columns: [
      { id: "col-0", title: "A" },
      { id: "col-1", title: "B" },
      { id: "col-2", title: "C" },
    ],
    cells: {
      "0,0": "2026-01-01",
      "1,0": "10",
      "2,0": "=#col-1[1]*2",
      "0,1": "2026-01-02",
      "1,1": "20",
      "2,1": "=#col-1[2]*2",
      "0,3": "2026-01-04",
      "1,3": "15",
      "2,3": "=#col-1[4]*2",
    },
  };
  const table = sheetExportTableFromDocument(block);
  assert.deepEqual(table.rows[0].slice(0, 3), ["2026-01-01", "10", 20]);
  assert.deepEqual(table.rows[1].slice(0, 3), ["2026-01-02", "20", 40]);
  assert.deepEqual(table.rows[3].slice(0, 3), ["2026-01-04", "15", 30]);
  const csv = sheetCsvBody(table.headers, table.rows);
  assert.match(csv, /2026-01-01,10,20/);
  assert.match(csv, /2026-01-02,20,40/);
  assert.match(csv, /2026-01-04,15,30/);
  assert.equal(csv.includes("=#col-1"), false);
  assert.equal(block.cells["2,0"], "=#col-1[1]*2");
});

test("exports keep source precision for compact, tiny, negative, blank, and error cells", () => {
  const block = {
    id: "block-precision",
    type: "sheet",
    title: "Precision",
    columns: [
      { id: "col-0", title: "A" },
      { id: "col-1", title: "B" },
    ],
    cells: {
      "0,0": "12345",
      "1,0": "=A1",
      "0,1": "12346",
      "1,1": "=A2",
      "0,2": "0.0000004",
      "1,2": "=A3",
      "0,3": "-12345",
      "1,3": "=A4",
      "0,4": "",
      "1,4": "=NOPE()",
      "0,5": "12 USD",
      "1,5": "=A6",
    },
  };
  assert.equal(formatCalculationDisplay(12345), "12.35K");
  assert.equal(formatCalculationDisplay(12346), "12.35K");
  assert.equal(formatCalculationDisplay(0.0000004), "0");

  const table = sheetExportTableFromDocument(block);
  assert.equal(table.rows[0][1], 12345);
  assert.equal(table.rows[1][1], 12346);
  assert.equal(table.rows[2][1], 0.0000004);
  assert.equal(table.rows[3][1], -12345);
  assert.equal(table.rows[4][0], "");
  assert.equal(table.rows[4][1], "Function NOPE isn't available yet.");
  assert.notEqual(table.rows[4][1], 0);
  assert.equal(block.cells["1,0"], "=A1");

  const csv = sheetCsvBody(table.headers, table.rows);
  assert.match(csv, /12345,12345/);
  assert.match(csv, /12346,12346/);
  assert.match(csv, /0\.0000004,0\.0000004/);
  assert.match(csv, /-12345,-12345/);
  assert.equal(csv.includes("12.35K"), false);

  const json = JSON.parse(sheetJsonBody(table.headers, table.rows));
  assert.equal(json[0].B, 12345);
  assert.equal(json[1].B, 12346);
  assert.equal(json[2].B, 0.0000004);
  assert.equal(json[3].B, -12345);

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([table.headers, ...table.rows]), "Precision");
  const sheet = workbook.Sheets.Precision;
  assert.equal(sheet.B2.v, 12345);
  assert.equal(sheet.B3.v, 12346);
  assert.equal(sheet.B4.v, 0.0000004);
  assert.equal(sheet.B5.v, -12345);

  const chart = chartSheetSummary(block);
  assert.equal(Number(chart.rows[0][1]), table.rows[0][1]);
  assert.equal(Number(chart.rows[1][1]), table.rows[1][1]);
  assert.equal(Number(chart.rows[2][1]), table.rows[2][1]);
  assert.equal(Number(chart.rows[3][1]), table.rows[3][1]);
  assert.deepEqual(chart.formulas.includes("=A1"), true);
});
