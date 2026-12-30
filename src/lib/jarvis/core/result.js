import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { capabilityResultSchema } from "../contract/result.js";

export function makeResult({
  status,
  capabilityId,
  operationId,
  explanation,
  refs = [],
  revision,
  sources = [],
  counts,
  cost,
  data,
  followUp,
  errorCode,
}) {
  const result = {
    schemaVersion: JARVIS_CONTRACT_VERSION,
    status,
    capabilityId,
    operationId,
    explanation,
    refs,
    sources,
  };
  if (revision != null) result.revision = revision;
  if (counts) result.counts = counts;
  if (cost) result.cost = cost;
  if (data !== undefined) result.data = data;
  if (followUp) result.followUp = followUp;
  if (errorCode) result.errorCode = errorCode;
  return capabilityResultSchema.parse(result);
}
