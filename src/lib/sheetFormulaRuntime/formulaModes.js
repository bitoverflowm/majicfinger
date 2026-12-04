/**
 * Live vs snapshot formula recalc modes (P2).
 *
 * Stored on sheet JSON as formulaModes: { "col,row": "live" | "snapshot" }
 * so P4 incremental dirty can honor the choice.
 */

export const FORMULA_RECALC_LIVE = "live";
export const FORMULA_RECALC_SNAPSHOT = "snapshot";

/** @typedef {"live" | "snapshot"} FormulaRecalcMode */

/**
 * @param {unknown} value
 * @returns {FormulaRecalcMode | ""}
 */
export function parseFormulaRecalcMode(value) {
  const raw = String(value ?? "")
    .trim()
    .toLowerCase();
  if (raw === FORMULA_RECALC_LIVE || raw === "hot") return FORMULA_RECALC_LIVE;
  if (raw === FORMULA_RECALC_SNAPSHOT || raw === "static") return FORMULA_RECALC_SNAPSHOT;
  return "";
}

/**
 * @param {unknown} value
 * @param {FormulaRecalcMode} [fallback]
 * @returns {FormulaRecalcMode}
 */
export function normalizeFormulaRecalcMode(value, fallback = FORMULA_RECALC_LIVE) {
  const parsed = parseFormulaRecalcMode(value);
  if (parsed) return parsed;
  return fallback === FORMULA_RECALC_SNAPSHOT ? FORMULA_RECALC_SNAPSHOT : FORMULA_RECALC_LIVE;
}

/**
 * @param {unknown} modes
 * @param {number} col
 * @param {number} row
 * @param {FormulaRecalcMode} [fallback]
 * @returns {FormulaRecalcMode}
 */
export function getCellFormulaRecalcMode(modes, col, row, fallback = FORMULA_RECALC_LIVE) {
  if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || row < 0) {
    return normalizeFormulaRecalcMode(fallback);
  }
  const key = `${col},${row}`;
  const map = modes && typeof modes === "object" && !Array.isArray(modes) ? modes : null;
  return normalizeFormulaRecalcMode(map?.[key], fallback);
}

/**
 * @param {unknown} modes
 * @param {number} col
 * @param {number} row
 * @param {FormulaRecalcMode | null | undefined} mode — null/undefined removes the entry
 * @returns {Record<string, FormulaRecalcMode>}
 */
export function setCellFormulaRecalcMode(modes, col, row, mode) {
  /** @type {Record<string, FormulaRecalcMode>} */
  const next = {};
  const map = modes && typeof modes === "object" && !Array.isArray(modes) ? modes : {};
  for (const [key, value] of Object.entries(map)) {
    if (!/^\d+,\d+$/.test(key)) continue;
    const normalized = parseFormulaRecalcMode(value);
    if (!normalized) continue;
    next[key] = normalized;
  }
  if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || row < 0) return next;
  const key = `${col},${row}`;
  if (mode == null || mode === "") {
    delete next[key];
    return next;
  }
  next[key] = normalizeFormulaRecalcMode(mode);
  return next;
}

/**
 * Persist-safe map of cell → live|snapshot.
 * @param {unknown} modes
 * @param {number} [max]
 * @returns {Record<string, FormulaRecalcMode> | null}
 */
export function cleanFormulaModes(modes, max = 4000) {
  if (!modes || typeof modes !== "object" || Array.isArray(modes)) return null;
  /** @type {Record<string, FormulaRecalcMode>} */
  const out = {};
  let count = 0;
  for (const [key, value] of Object.entries(modes)) {
    if (count >= max) break;
    if (!/^\d+,\d+$/.test(key)) continue;
    const mode = parseFormulaRecalcMode(value);
    if (!mode) continue;
    out[key] = mode;
    count += 1;
  }
  return count ? out : null;
}

/**
 * Ask the user for live vs snapshot when committing a formula.
 * Returns null when the environment has no prompt (tests / SSR) — caller should default.
 *
 * @param {{ existing?: FormulaRecalcMode, promptFn?: typeof window.prompt }} [options]
 * @returns {FormulaRecalcMode | null}
 */
export function promptFormulaRecalcMode(options = {}) {
  const existing = normalizeFormulaRecalcMode(options.existing, FORMULA_RECALC_LIVE);
  const promptFn =
    options.promptFn ||
    (typeof window !== "undefined" && typeof window.prompt === "function" ? window.prompt.bind(window) : null);
  if (!promptFn) return null;
  const answer = promptFn(
    'How should this formula update?\n\nType "live" for hot recalc when source data changes,\nor "snapshot" to keep a static computed value.',
    existing,
  );
  if (answer == null) return existing;
  return normalizeFormulaRecalcMode(answer, existing);
}

/**
 * Whether a formula uses Lychee WHERE sugar (stays on columnFormula compatibility path).
 * @param {unknown} formula
 */
export function formulaHasWhereSugar(formula) {
  return /\bWHERE\b/i.test(String(formula || ""));
}
