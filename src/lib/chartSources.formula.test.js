import assert from "node:assert/strict";
import test from "node:test";
import { chartSheetSummary } from "./chartSources.js";
import { describeColumns } from "./chartDesign.js";

test("chart rows use formula results and keep the saved formula list", () => {
  const sheet = {
    id: "sheet-formula",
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
  const summary = chartSheetSummary(sheet);
  assert.deepEqual(summary.rows[0], ["2026-01-01", "10", "20"]);
  assert.deepEqual(summary.rows[1], ["2026-01-02", "20", "40"]);
  assert.deepEqual(summary.rows[3], ["2026-01-04", "15", "30"]);
  assert.deepEqual(summary.formulas, ["=#col-1[1]*2", "=#col-1[2]*2", "=#col-1[4]*2"]);
  const columns = describeColumns(summary);
  assert.equal(columns.find((column) => column.title === "C")?.type, "number");
});
