import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { capabilityResultSchema } from "../contract/result.js";
import { executeTerminalCapability } from "../terminals/execute.js";

function result(partial) {
  return capabilityResultSchema.parse({
    schemaVersion: JARVIS_CONTRACT_VERSION,
    refs: [],
    sources: [],
    ...partial,
  });
}

function alertSurface(capabilityId, args) {
  if (capabilityId.startsWith("watch.")) return args.surface || "markets";
  return args.surface || "markets";
}

/**
 * Alerts and watches reuse the existing terminal pause/resume controls.
 * Create/list/update/delete stay explicit when the product has no standalone store.
 */
export function executeAlertOrWatch(capabilityId, args = {}) {
  const surface = alertSurface(capabilityId, args);
  if (capabilityId === "alerts.pause" || capabilityId === "watch.pause") {
    return executeTerminalCapability("terminal.apply_controls", {
      ...args,
      surface,
      control: args.control || "pause_alerts",
      value: true,
      paused: true,
    });
  }
  if (capabilityId === "alerts.resume" || capabilityId === "watch.resume") {
    return executeTerminalCapability("terminal.apply_controls", {
      ...args,
      surface,
      control: args.control || "pause_alerts",
      value: false,
      paused: false,
    });
  }
  if (capabilityId === "alerts.list" || capabilityId === "watch.list") {
    const state = executeTerminalCapability("terminal.read_state", { ...args, surface });
    return result({
      status: state.status === "success" || state.status === "partial" ? state.status : "unavailable",
      capabilityId,
      operationId: state.operationId,
      explanation:
        state.status === "success" || state.status === "partial"
          ? "Read alert state from the active terminal surface."
          : state.explanation,
      data: state.data,
      errorCode: state.errorCode,
    });
  }
  return result({
    status: "unavailable",
    capabilityId,
    operationId: args.operationId || "alert-unavailable",
    explanation:
      "Lychee exposes pause and resume on the live terminal surfaces. There is no separate durable alert or watch editor for this operation.",
    errorCode: "alert_operation_unavailable",
  });
}
