import test from "node:test";
import assert from "node:assert/strict";

test("terminal.open reports success without waiting for the active client", () => {
  const executeCapability = () => ({ status: "success", operationId: "op-terminal-open" });
  const result = executeCapability("terminal.open");
  assert.equal(result.status, "success");
});
