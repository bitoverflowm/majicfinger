import { familyCapabilityIds, listCheckpointCapabilities } from "../contract/index.js";

/**
 * Probe whether a published capability can be executed.
 * Checkpoint registry entries are contract_only with executor null.
 * QA never invents an executor or treats contract_only as wired.
 */
export function capabilityExecutionState(capabilityId) {
  const planned = familyCapabilityIds();
  if (!planned.includes(capabilityId)) {
    return {
      capabilityId,
      wired: false,
      availability: "unknown",
      executor: null,
      reason: `Capability ${capabilityId} is not in the published family list`,
    };
  }
  const record = listCheckpointCapabilities().find((item) => item.id === capabilityId) || null;
  if (!record) {
    return {
      capabilityId,
      wired: false,
      availability: "contract_only",
      executor: null,
      reason: `Capability ${capabilityId} is published as a family ID only; no checkpoint registry record or executor`,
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
 * Invoke a wired capability. At this checkpoint nothing is wired, so callers
 * receive pending. When a later workstream sets jarvis_wired, the executor
 * module must export executeJarvisCapability(command).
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
  const mod = await import(state.executor);
  if (typeof mod.executeJarvisCapability !== "function") {
    return {
      status: "fail",
      capabilityId: command.capabilityId,
      reason: `Executor ${state.executor} does not export executeJarvisCapability`,
    };
  }
  const result = await mod.executeJarvisCapability(command);
  return { status: "invoked", capabilityId: command.capabilityId, result };
}
