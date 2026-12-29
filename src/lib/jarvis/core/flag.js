import {
  JARVIS_FULL_PLATFORM_DEFAULT,
  JARVIS_FULL_PLATFORM_FLAG,
} from "../contract/version.js";

/**
 * Production stays off unless the owner sets JARVIS_FULL_PLATFORM_ENABLED.
 * Tests inject `enabled` on the runtime instead of mutating process env.
 */
export function isJarvisFullPlatformEnabled(env = process.env) {
  const raw = String(env[JARVIS_FULL_PLATFORM_FLAG] ?? "").trim().toLowerCase();
  if (!raw) return JARVIS_FULL_PLATFORM_DEFAULT;
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on";
}

export { JARVIS_FULL_PLATFORM_FLAG, JARVIS_FULL_PLATFORM_DEFAULT };
