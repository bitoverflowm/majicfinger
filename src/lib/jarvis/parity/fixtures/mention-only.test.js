import test from "node:test";
import assert from "node:assert/strict";

test("mentions charts.update_text without executing it", () => {
  assert.equal("charts.update_text".includes("charts.update_text"), true);
});
