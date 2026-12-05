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
 * Sheet titles referenced via click-as-pointer / Excel style (`'Trades'!Size`, `Kalshi!A1`).
 * Skips double-quoted string literals. Used to gate the live-feed modal.
 *
 * @param {unknown} formula
 * @returns {string[]}
 */
export function extractFormulaSheetTitles(formula) {
  const text = String(formula || "");
  /** @type {string[]} */
  const titles = [];
  const seen = new Set();
  const add = (raw) => {
    const title = String(raw || "").trim();
    if (!title) return;
    const key = title.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    titles.push(title);
  };
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '"') {
      i += 1;
      while (i < text.length && text[i] !== '"') i += text[i] === "\\" ? 2 : 1;
      i += 1;
      continue;
    }
    if (ch === "'") {
      const end = text.indexOf("'", i + 1);
      if (end > i && text[end + 1] === "!") {
        add(text.slice(i + 1, end));
        i = end + 2;
        continue;
      }
    }
    // Stable id refs: `#sheetId!#colId`
    if (ch === "#" && (i === 0 || !/[A-Za-z0-9_]/.test(text[i - 1] || ""))) {
      let j = i + 1;
      while (/[A-Za-z0-9_.:-]/.test(text[j] || "")) j += 1;
      let k = j;
      while (text[k] === " ") k += 1;
      if (j > i + 1 && text[k] === "!") {
        add(text.slice(i + 1, j));
        i = k + 1;
        continue;
      }
    }
    if (/[A-Za-z_]/.test(ch) && (i === 0 || !/[A-Za-z0-9_]/.test(text[i - 1] || ""))) {
      let j = i + 1;
      while (/[A-Za-z0-9_]/.test(text[j] || "")) j += 1;
      let k = j;
      while (text[k] === " ") k += 1;
      if (text[k] === "!") {
        add(text.slice(i, j));
        i = k + 1;
        continue;
      }
    }
    i += 1;
  }
  return titles;
}

/**
 * True when the formula names at least one sheet whose title is in `liveSheetTitles`
 * (case-insensitive). Titles should be the uniquified workbook titles users insert.
 *
 * @param {unknown} formula
 * @param {Iterable<string> | null | undefined} liveSheetTitles
 */
export function formulaTouchesLiveFeed(formula, liveSheetTitles) {
  const live = new Set(
    [...(liveSheetTitles || [])].map((title) => String(title || "").trim().toLowerCase()).filter(Boolean),
  );
  if (!live.size) return false;
  return extractFormulaSheetTitles(formula).some((title) => live.has(title.toLowerCase()));
}

/**
 * Decide how to set formulaModes on commit — no UI.
 *
 * - clear: not a Formualizer formula (or WHERE sugar)
 * - keep: mode already set — do not nag
 * - silent: static refs only — default live without a modal
 * - prompt: references a live feed and mode is unset — show Update | Snapshot
 *
 * @param {{
 *   formula?: unknown,
 *   existingMode?: unknown,
 *   touchesLiveFeed?: boolean,
 * }} [options]
 * @returns {
 *   | { action: "clear" }
 *   | { action: "keep", mode: FormulaRecalcMode }
 *   | { action: "silent", mode: FormulaRecalcMode }
 *   | { action: "prompt" }
 * }
 */
export function resolveFormulaRecalcModeChoice(options = {}) {
  const trimmed = String(options.formula ?? "").trim();
  if (!trimmed.startsWith("=") || formulaHasWhereSugar(trimmed)) {
    return { action: "clear" };
  }
  const existing = parseFormulaRecalcMode(options.existingMode);
  if (existing) return { action: "keep", mode: existing };
  if (!options.touchesLiveFeed) return { action: "silent", mode: FORMULA_RECALC_LIVE };
  return { action: "prompt" };
}

/**
 * Legacy sync prompt (tests / non-UI). Product UI uses the live-feed modal instead.
 * Returns null when the environment has no prompt (SSR) — caller should default.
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
