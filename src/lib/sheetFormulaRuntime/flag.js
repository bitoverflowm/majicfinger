/**
 * Sheet formula runtime flags.
 *
 * Formualizer is always on for product paths (display, eval, MCP). No env required.
 * Optional shadow dual-run: NEXT_PUBLIC_SHEET_FORMULA_SHADOW=1 (or true/on/yes).
 *
 * SHEET_FORMULA_RUNTIME_FLAG is kept as a legacy name for docs/tests; it no longer
 * gates construction or display — unset env still uses Formualizer.
 */

function readEnv(name) {
  if (typeof process === "undefined" || !process.env) return "";
  const raw = process.env[name];
  return raw == null ? "" : String(raw).trim();
}

/**
 * @param {string} name
 * @param {boolean} defaultOn
 */
export function envFlag(name, defaultOn = false) {
  const raw = readEnv(name).toLowerCase();
  if (!raw) return defaultOn;
  if (["0", "false", "off", "no"].includes(raw)) return false;
  if (["1", "true", "on", "yes"].includes(raw)) return true;
  return defaultOn;
}

/** Legacy public env name (no longer required; Formualizer is always enabled). */
export const SHEET_FORMULA_RUNTIME_FLAG = "NEXT_PUBLIC_SHEET_FORMULA_RUNTIME";

/** Dedicated shadow dual-run flag (P1). Opt-in only — not tied to runtime. */
export const SHEET_FORMULA_SHADOW_FLAG = "NEXT_PUBLIC_SHEET_FORMULA_SHADOW";

/** Formualizer adapter is always available for product paths. */
export function isSheetFormulaRuntimeEnabled() {
  return true;
}

/**
 * Whether to dual-run Formualizer vs columnFormula and log mismatches.
 * Opt-in via SHEET_FORMULA_SHADOW only (runtime is always on).
 */
export function isSheetFormulaShadowEnabled() {
  return envFlag(SHEET_FORMULA_SHADOW_FLAG, false);
}
