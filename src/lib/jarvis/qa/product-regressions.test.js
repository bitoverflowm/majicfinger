import test from "node:test";
import assert from "node:assert/strict";
import { evaluateProductRegressions } from "./product-regressions.js";

test("existing product security and honesty regressions hold without claiming Jarvis gates pass", () => {
  const rows = evaluateProductRegressions();
  const byId = Object.fromEntries(rows.map((row) => [row.id, row]));
  for (const row of rows) {
    if (row.id === "product.csv-formula-escape-observation") {
      assert.equal(row.status, "pending");
      continue;
    }
    assert.equal(row.status, "pass", `${row.id}: ${row.reason || row.detail}`);
  }
  assert.equal(byId["product.rain-radar-unavailable"].status, "pass");
  assert.equal(byId["product.x-replies-paused"].status, "pass");
  assert.equal(byId["product.mcp-signed-out-denied"].status, "pass");
  assert.equal(byId["product.project-lookup-scoped-to-session-user"].status, "pass");
});
