import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { describePreferences, parsePreferenceUtterance } from "./preferences.js";
import { loadPulsePreferences, savePulsePreferences } from "./store.js";

export async function executePulseCapability(command) {
  const capabilityId = command.capabilityId;
  const actor = command.actor;
  const args = command.args || {};
  if (!actor?.userId) {
    return {
      schemaVersion: JARVIS_CONTRACT_VERSION,
      capabilityId,
      operationId: command.commandId || "pulse",
      status: "permission_required",
      explanation: "Sign in to use Pulse preferences.",
      errorCode: "SIGNED_OUT",
      refs: [],
      sources: [],
    };
  }
  if (capabilityId === "pulse.read_preferences") {
    const preferences = await loadPulsePreferences(actor.userId);
    return {
      schemaVersion: JARVIS_CONTRACT_VERSION,
      capabilityId,
      operationId: command.commandId || "pulse-read",
      status: "success",
      explanation: describePreferences(preferences),
      refs: [],
      sources: [],
      data: { preferences, summary: describePreferences(preferences) },
    };
  }
  if (capabilityId === "pulse.write_preferences") {
    const utterance = args.utterance ? parsePreferenceUtterance(args.utterance) : null;
    const patch = utterance || {
      enabled: args.enabled,
      defaultLanding: args.defaultLanding,
      exchanges: args.exchanges,
      categories: args.categories,
      excludedTopics: args.excludedTopics,
      insightTypes: args.insightTypes,
      locations: args.locations,
    };
    const preferences = await savePulsePreferences(actor.userId, patch);
    return {
      schemaVersion: JARVIS_CONTRACT_VERSION,
      capabilityId,
      operationId: command.commandId || "pulse-write",
      status: "success",
      explanation: describePreferences(preferences),
      refs: [],
      sources: [],
      data: { preferences, summary: describePreferences(preferences) },
    };
  }
  return {
    schemaVersion: JARVIS_CONTRACT_VERSION,
    capabilityId,
    operationId: command.commandId || "pulse",
    status: "unavailable",
    explanation: `No Pulse executor for ${capabilityId}.`,
    errorCode: "unsupported_capability",
    refs: [],
    sources: [],
  };
}
