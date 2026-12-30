import { capabilityRecordSchema } from "../contract/registry.js";
import { listPlatformCapabilityRecords } from "./catalog.js";

export function listIntegratedCapabilities() {
  return listPlatformCapabilityRecords().map((record) => capabilityRecordSchema.parse(record));
}
