import { familyCapabilityIds, listRegisteredCapabilities } from "../contract/index.js";
import { executeJarvisCapability } from "../platform/execute.js";

/**
 * Probe whether a published capability can be executed.
 * QA never invents an executor or treats contract_only as wired.
 */
export function capabilityExecutionState(capabilityId) {
  const planned = familyCapabilityIds();
  if (!planned.includes(capabilityId) && capabilityId !== "workspace.undo" && capabilityId !== "layout.set_margins") {
    const extra = listRegisteredCapabilities().some((item) => item.id === capabilityId);
    if (!extra) {
      return {
        capabilityId,
        wired: false,
        availability: "unknown",
        executor: null,
        reason: `Capability ${capabilityId} is not in the published family list`,
      };
    }
  }
  const record = listRegisteredCapabilities().find((item) => item.id === capabilityId) || null;
  if (!record) {
    return {
      capabilityId,
      wired: false,
      availability: "contract_only",
      executor: null,
      reason: `Capability ${capabilityId} is published as a family ID only; no registry record or executor`,
    };
  }
  const wired = record.availability === "jarvis_wired" && Boolean(record.executor);
  return {
    capabilityId,
    wired,
    availability: record.availability,
    executor: record.executor,
    reason: wired
      ? null
      : `Capability ${capabilityId} is ${record.availability} with executor ${record.executor}`,
  };
}

export function allRequiredCapabilitiesWired(capabilityIds) {
  const states = capabilityIds.map((id) => capabilityExecutionState(id));
  const missing = states.filter((state) => !state.wired);
  return {
    wired: missing.length === 0,
    states,
    missing,
    reason:
      missing.length === 0
        ? null
        : missing.map((state) => state.reason).join("; "),
  };
}

/**
 * Invoke a wired capability through the shared product executor.
 */
export async function invokeCapability(command) {
  const state = capabilityExecutionState(command.capabilityId);
  if (!state.wired) {
    return {
      status: "pending",
      capabilityId: command.capabilityId,
      reason: state.reason,
    };
  }
  const result = await executeJarvisCapability(command, { meteredByCore: false });
  return { status: "invoked", capabilityId: command.capabilityId, result };
}
