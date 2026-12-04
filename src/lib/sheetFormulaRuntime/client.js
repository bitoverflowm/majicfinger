/**
 * Browser-safe sheetFormulaRuntime surface for Glide / dashboard UI.
 * Import this from client components so webpack never walks the Node Formualizer entry.
 */

export {
  isSheetFormulaRuntimeEnabled,
  isSheetFormulaShadowEnabled,
  SHEET_FORMULA_RUNTIME_FLAG,
  SHEET_FORMULA_SHADOW_FLAG,
  envFlag,
} from "./flag.js";

export {
  scheduleSheetFormulaShadow,
  resetSheetFormulaShadowForTests,
  sheetsForShadowCompare,
  formatShadowMismatch,
  logShadowMismatches,
} from "./shadow.js";
