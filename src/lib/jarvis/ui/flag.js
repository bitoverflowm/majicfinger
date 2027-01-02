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
 * Jarvis UI is on unless JARVIS_FULL_PLATFORM_ENABLED is explicitly disabled.
 * No NEXT_PUBLIC secrets. Preview switch is a non-secret boolean only.
 */
export function isJarvisUiEnabled(env = process.env) {
  if (falsy(env?.[JARVIS_FULL_PLATFORM_FLAG])) return false;
  if (truthy(env?.[JARVIS_FULL_PLATFORM_FLAG])) return true;
  if (truthy(env?.JARVIS_UI_PREVIEW)) return true;
  return JARVIS_FULL_PLATFORM_DEFAULT;
}

export function isJarvisFixtureTransport(env = process.env) {
  if (truthy(env?.JARVIS_FIXTURE_TRANSPORT)) return true;
  return false;
}

/** Public marketing homepage and the visualization gallery. Research workspace keeps Jarvis. */
export function isJarvisPublicHiddenPath(pathname) {
  const path = String(pathname || "");
  return path === "/" || path === "/visualizations" || path.startsWith("/visualizations/");
}

/**
 * Jarvis chrome is allowed on research surfaces. Unknown path keeps the current
 * mount so the authenticated workspace does not flash closed.
 * @param {string | null | undefined} pathname
 */
export function isJarvisUiSurface(pathname) {
  if (!pathname) return true;
  return !isJarvisPublicHiddenPath(pathname);
}
