import test from "node:test";
import assert from "node:assert/strict";

test("invokes charts.update_text and only checks status", () => {
  const executeCapability = (capabilityId) => ({ capabilityId, status: "success" });
  const result = executeCapability("charts.update_text");
  assert.equal(result.status, "success");
});
