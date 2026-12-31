/**
 * Jarvis architecture checkpoint version.
 * Parallel workstreams branch from this contract. Bump only with a coordinated
 * schema change; do not silently rename fields.
 */
export const JARVIS_CONTRACT_VERSION = "1.0.0";
export const JARVIS_CONTRACT_ID = "lychee.jarvis.contract";
export const JARVIS_CONTRACT_CHECKPOINT = "architecture-1";

/** On unless JARVIS_FULL_PLATFORM_ENABLED is explicitly disabled. */
export const JARVIS_FULL_PLATFORM_FLAG = "JARVIS_FULL_PLATFORM_ENABLED";
export const JARVIS_FULL_PLATFORM_DEFAULT = true;
