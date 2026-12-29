import {
  JARVIS_FULL_PLATFORM_DEFAULT,
  JARVIS_FULL_PLATFORM_FLAG,
} from "../contract/version.js";

function truthy(value) {
  const raw = String(value ?? "")
    .trim()
    .toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on";
}

function falsy(value) {
  const raw = String(value ?? "")
    .trim()
    .toLowerCase();
  return raw === "0" || raw === "false" || raw === "no" || raw === "off";
}

/**
 * Jarvis UI stays off unless the owner flag or an explicit preview switch is on.
 * No NEXT_PUBLIC secrets. Preview switch is a non-secret boolean only.
 */
export function isJarvisUiEnabled(env = process.env) {
  if (truthy(env?.[JARVIS_FULL_PLATFORM_FLAG])) return true;
  if (falsy(env?.[JARVIS_FULL_PLATFORM_FLAG])) return JARVIS_FULL_PLATFORM_DEFAULT;
  if (truthy(env?.JARVIS_UI_PREVIEW)) return true;
  return JARVIS_FULL_PLATFORM_DEFAULT;
}

export function isJarvisFixtureTransport(env = process.env) {
  if (truthy(env?.JARVIS_FIXTURE_TRANSPORT)) return true;
  return false;
}
