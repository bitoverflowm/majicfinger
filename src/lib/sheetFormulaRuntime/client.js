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
  FORMULA_RECALC_LIVE,
  FORMULA_RECALC_SNAPSHOT,
  parseFormulaRecalcMode,
  normalizeFormulaRecalcMode,
  getCellFormulaRecalcMode,
  setCellFormulaRecalcMode,
  cleanFormulaModes,
  extractFormulaSheetTitles,
  formulaTouchesLiveFeed,
  resolveFormulaRecalcModeChoice,
  promptFormulaRecalcMode,
  formulaHasWhereSugar,
} from "./formulaModes.js";

export {
  shouldUseSheetFormulaDisplay,
  getCachedFormulaDisplay,
  clearCachedFormulaDisplay,
  scheduleSheetFormulaDisplay,
  resetSheetFormulaDisplayForTests,
} from "./display.js";

export {
  liveRecordsFingerprint,
  overlayLiveRecordsOntoFormulaSheets,
  scheduleLiveFormulaIncremental,
  resetLiveFormulaIncrementalForTests,
} from "./liveIncremental.js";

export {
  scheduleSheetFormulaShadow,
  resetSheetFormulaShadowForTests,
  sheetsForShadowCompare,
  formatShadowMismatch,
  logShadowMismatches,
} from "./shadow.js";
