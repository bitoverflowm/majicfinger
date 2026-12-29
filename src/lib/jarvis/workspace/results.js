import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { capabilityResultSchema } from "../contract/result.js";

export function workspaceResult({
  status,
  capabilityId,
  operationId,
  explanation,
  refs = [],
  revision,
  sources = [],
  counts,
  data,
  followUp,
  errorCode,
}) {
  return capabilityResultSchema.parse({
    schemaVersion: JARVIS_CONTRACT_VERSION,
    status,
    capabilityId,
    operationId,
    explanation,
    refs,
    ...(revision != null ? { revision } : {}),
    sources,
    ...(counts ? { counts } : {}),
    ...(data !== undefined ? { data } : {}),
    ...(followUp ? { followUp } : {}),
    ...(errorCode ? { errorCode } : {}),
  });
}

export function errorResult(command, explanation, errorCode, extra = {}) {
  return workspaceResult({
    status: extra.status || "error",
    capabilityId: command.capabilityId,
    operationId: command.commandId,
    explanation,
    errorCode,
    revision: extra.revision,
    refs: extra.refs || [],
    followUp: extra.followUp,
    data: extra.data,
  });
}
