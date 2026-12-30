import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { capabilityResultSchema } from "../contract/result.js";

export function dataResult(fields) {
  return capabilityResultSchema.parse({
    schemaVersion: JARVIS_CONTRACT_VERSION,
    refs: [],
    sources: [],
    ...fields,
  });
}

export function unavailableResult({ capabilityId, operationId, explanation, errorCode = "unavailable", followUp, data }) {
  return dataResult({
    status: "unavailable",
    capabilityId,
    operationId,
    explanation,
    errorCode,
    ...(followUp ? { followUp } : {}),
    ...(data !== undefined ? { data } : {}),
  });
}

export function errorResult({ capabilityId, operationId, explanation, errorCode = "error", followUp }) {
  return dataResult({
    status: "error",
    capabilityId,
    operationId,
    explanation,
    errorCode,
    ...(followUp ? { followUp } : {}),
  });
}
