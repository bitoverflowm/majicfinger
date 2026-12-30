import { capabilityIsWorking, isUiCommandControl } from "./availability.js";

export class ParityExecutionError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/**
 * Decide whether a capability result may be treated as success.
 * Unwired capabilities and UI commands without an active-client ack cannot succeed.
 */
export function evaluateCapabilitySuccess({
  capability,
  control,
  result,
  authorization,
  metering,
  readback,
  uiAck,
} = {}) {
  if (!capability) {
    throw new ParityExecutionError("unwired_capability", "No registered capability was provided");
  }
  if (!capabilityIsWorking(capability)) {
    if (result?.status === "success") {
      throw new ParityExecutionError(
        "unwired_capability",
        `Capability ${capability.id} is not wired with a working executor and cannot report success`,
      );
    }
    throw new ParityExecutionError(
      "unwired_capability",
      `Capability ${capability.id} is registered, contract-only, unavailable, or missing a working executor`,
    );
  }
  if (!authorization?.checked || authorization.allowed !== true) {
    throw new ParityExecutionError(
      "missing_authorization",
      `Capability ${capability.id} execution did not prove authorization`,
    );
  }
  if (!metering?.checked || metering.settled !== true) {
    throw new ParityExecutionError(
      "missing_metering_proof",
      `Capability ${capability.id} execution did not prove metering`,
    );
  }
  if (!readback?.checked || readback.matched !== true) {
    throw new ParityExecutionError(
      "missing_state_readback",
      `Capability ${capability.id} execution did not read back actual state`,
    );
  }
  if (isUiCommandControl(control, capability)) {
    const acknowledged =
      uiAck &&
      uiAck.type === "ui.ack" &&
      uiAck.applied === true &&
      Boolean(uiAck.clientId) &&
      uiAck.commandId === result?.operationId;
    if (result?.status === "success" && !acknowledged) {
      throw new ParityExecutionError(
        "missing_ui_ack",
        `UI capability ${capability.id} claimed success without acknowledgment from the active client`,
      );
    }
    if (!acknowledged) {
      throw new ParityExecutionError(
        "missing_ui_ack",
        `UI capability ${capability.id} has no acknowledgment from the active client`,
      );
    }
  }
  if (result?.status !== "success") {
    throw new ParityExecutionError(
      "execution_failed",
      `Capability ${capability.id} did not succeed`,
    );
  }
  return { ok: true, capabilityId: capability.id };
}
