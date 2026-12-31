import assert from "node:assert/strict";
import test from "node:test";
import { sheetCsvBody, sheetExportTableFromDocument } from "./sheetExportTable.js";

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
  assert.deepEqual(table.rows[0].slice(0, 3), ["2026-01-01", "10", "20"]);
  assert.deepEqual(table.rows[1].slice(0, 3), ["2026-01-02", "20", "40"]);
  assert.deepEqual(table.rows[3].slice(0, 3), ["2026-01-04", "15", "30"]);
  const csv = sheetCsvBody(table.headers, table.rows);
  assert.match(csv, /2026-01-01,10,20/);
  assert.match(csv, /2026-01-02,20,40/);
  assert.match(csv, /2026-01-04,15,30/);
  assert.equal(csv.includes("=#col-1"), false);
});
