/**
 * Feature flags for the Formualizer sheet formula runtime (P0+).
 * Default off — existing columnFormula.js remains the display path when unset.
 *
 * Flip runtime on: NEXT_PUBLIC_SHEET_FORMULA_RUNTIME=1 (or true/on/yes)
 *   → P2: Function-dock / blank Add-data sheets paint Formualizer display values.
 * Flip shadow on:  NEXT_PUBLIC_SHEET_FORMULA_SHADOW=1 (or true/on/yes)
 * Shadow also runs when the runtime flag is on (dual-run mismatch logging).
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

/** Public env name used by browser + Node. */
export const SHEET_FORMULA_RUNTIME_FLAG = "NEXT_PUBLIC_SHEET_FORMULA_RUNTIME";

/** Dedicated shadow dual-run flag (P1). */
export const SHEET_FORMULA_SHADOW_FLAG = "NEXT_PUBLIC_SHEET_FORMULA_SHADOW";

/** Whether the Formualizer adapter may be constructed for product paths. */
export function isSheetFormulaRuntimeEnabled() {
  return envFlag(SHEET_FORMULA_RUNTIME_FLAG, false);
}

/**
 * Whether to dual-run Formualizer vs columnFormula and log mismatches.
 * On when either the shadow flag or the runtime flag is enabled.
 */
export function isSheetFormulaShadowEnabled() {
  return envFlag(SHEET_FORMULA_SHADOW_FLAG, false) || isSheetFormulaRuntimeEnabled();
}
