import { readFileSync } from "node:fs";
import { repoFileExists, repoPath } from "./repo.js";
import { isUiCommandControl } from "./availability.js";

const EXECUTE_PATTERN = /\b(executeCapability|runCapability|invokeCapability|runExecutor)\s*\(|\bevaluateCapabilitySuccess\s*\(/;
const AUTHORIZATION_PATTERN = /\bauthorization\s*[.:]|["']authorization["']\s*:/;
const METERING_PATTERN = /\bmetering\s*[.:]|["']metering["']\s*:/;
const READBACK_PATTERN = /\breadback\s*[.:]|["']readback["']\s*:|\bactualState\b/;
const UI_ACK_PATTERN = /\buiAck\s*[.:]|["']uiAck["']\s*:|\bui\.ack\b/;

export function inspectBehavioralCoverage({ capability, control, testPath }) {
  if (!testPath || !repoFileExists(testPath)) {
    return {
      ok: false,
      code: "missing_execution_test",
      message: `Capability ${capability.id} execution test is missing: ${testPath || "(none)"}`,
    };
  }
  const body = readFileSync(repoPath(testPath), "utf8");
  const mentionsId = body.includes(capability.id);
  const executes = EXECUTE_PATTERN.test(body);
  const authorizes = AUTHORIZATION_PATTERN.test(body);
  const meters = METERING_PATTERN.test(body);
  const readsBack = READBACK_PATTERN.test(body);
  const uiAck = UI_ACK_PATTERN.test(body);
  const uiRequired = isUiCommandControl(control, capability);

  if (!executes || !authorizes || !meters || !readsBack || (uiRequired && !uiAck)) {
    const mentionOnly = mentionsId && !executes;
    return {
      ok: false,
      code: mentionOnly ? "mention_only_test" : "missing_execution_test",
      message: mentionOnly
        ? `Capability ${capability.id} test ${testPath} only mentions the capability id and is not behavioral coverage`
        : `Capability ${capability.id} test ${testPath} is missing execution proof for authorization, metering, state readback${uiRequired ? ", or UI acknowledgment" : ""}`,
      details: { mentionsId, executes, authorizes, meters, readsBack, uiAck, uiRequired },
    };
  }

  return { ok: true, testPath };
}
