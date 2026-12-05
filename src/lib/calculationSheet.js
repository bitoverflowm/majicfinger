import { evaluateCellFormula, listFormulaReferences } from "@/lib/columnFormula";

export const CALCULATION_ROLE = "calculation";

export const CALCULATION_COLUMNS = [
  { id: "col-0", title: "A", width: 120 },
  { id: "col-1", title: "B", width: 120 },
  { id: "col-2", title: "C", width: 160 },
  { id: "col-3", title: "D", width: 160 },
];

export function isCalculationSheet(block) {
  return block?.type === "sheet" && block?.role === CALCULATION_ROLE;
}

export function createCalculationSheetFields() {
  return {
    type: "sheet",
    role: CALCULATION_ROLE,
    title: "Calculation",
    columns: CALCULATION_COLUMNS.map((column) => ({ ...column })),
    cells: {},
  };
}

const TABLEISH_ALIAS = /^(trades|markets|orderbook|holders|positions|events|fills|books|calculation)$/i;
const EXCEL_ERROR_IDS = /^(REF|VALUE|NAME|N\/A|NULL|NUM|DIV\/0|GETTING_DATA)$/i;

/**
 * Short formula-bar label from a long sheet title
 * (`Polymarket · Trades · Polymarket Live 2` → `Trades`).
 */
export function deriveSheetFormulaAlias(title) {
  const raw = String(title || "").trim() || "Sheet";
  const parts = raw.split(/\s*·\s*/).map((part) => part.trim()).filter(Boolean);
  if (parts.length >= 2) {
    const table = parts.find((part) => TABLEISH_ALIAS.test(part));
    if (table) return table;
    if (parts.length >= 3) return parts[1];
    return parts[0].length <= parts[1].length ? parts[0] : parts[1];
  }
  if (raw.length <= 20) return raw;
  const word = raw.split(/[\s|/]+/).find((part) => part.length >= 3) || raw;
  return word.length <= 20 ? word : raw.slice(0, 18);
}

function quoteFormulaSheetName(name) {
  const text = String(name || "Sheet").trim() || "Sheet";
  return /[^A-Za-z0-9_]/.test(text) ? `'${text}'` : text;
}

/** Build a sheet-scoped formula reference for the formula bar (short alias + column title). */
export function formulaReferenceText({ column, row, sheetTitle, sheetAlias, sameSheet }) {
  const title = String(column?.title || "").trim();
  if (!title) return "";
  // Single-letter calc columns use Excel A1 (`B1`); named columns keep `Size[2]`.
  const cell =
    row == null ? title : /^[A-Za-z]$/.test(title) ? `${title}${row}` : `${title}[${row}]`;
  if (sameSheet) return cell;
  const name = String(sheetAlias || sheetTitle || "Sheet").trim() || "Sheet";
  return `${quoteFormulaSheetName(name)}!${cell}`;
}

/**
 * Stable persisted reference using sheet/column ids so renames do not break formulas.
 * Same-sheet: `#colId` / `#colId[2]`. Cross-sheet: `#sheetId!#colId`.
 */
export function formulaReferenceStable({ column, row, sheetId, sameSheet }) {
  const colId = String(column?.id || "").trim();
  if (!colId) return "";
  const cell = row == null ? `#${colId}` : `#${colId}[${row}]`;
  if (sameSheet) return cell;
  const id = String(sheetId || "").trim();
  if (!id) return cell;
  return `#${id}!${cell}`;
}

/** True while the draft is an Excel-like equation (`=…`) — keep mode across pick clicks. */
export function isEquationDraft(text) {
  return String(text ?? "").trim().startsWith("=");
}

/**
 * Insert a click-as-pointer snippet at the caret inside an in-progress formula.
 * Used by formulaSession / formula bar so local and cross-sheet picks share one path.
 * Identical snippet already before the caret is a no-op (selection + header double-fire).
 */
export function insertFormulaSnippet(text, caret, snippet) {
  const base = String(text ?? "");
  const piece = String(snippet ?? "");
  const at = Number.isInteger(caret) ? Math.max(0, Math.min(base.length, caret)) : base.length;
  if (!piece) return { text: base, caret: at };
  if (at >= piece.length && base.slice(at - piece.length, at) === piece) {
    return { text: base, caret: at };
  }
  return {
    text: `${base.slice(0, at)}${piece}${base.slice(at)}`,
    caret: at + piece.length,
  };
}

/**
 * Blur must not end equation mode — column/cell picks steal focus briefly.
 * Commit only on Enter / explicit complete; cancel on Escape.
 */
export function shouldCommitFormulaOnBlur(text) {
  return !isEquationDraft(text);
}

function uniqueSheetTitle(base, used) {
  let title = base;
  let n = 2;
  while (used.has(title.toLowerCase())) {
    title = `${base} ${n}`;
    n += 1;
  }
  used.add(title.toLowerCase());
  return title;
}

function columnsForBlock(block) {
  const list = Array.isArray(block?.columns) ? block.columns : [];
  if (list.length) {
    return list.map((column, index) => {
      const id = String(column?.id || column?.name || `col-${index}`).trim() || `col-${index}`;
      return {
        id,
        title: String(column?.title || "").trim() || `Column ${index + 1}`,
        type: column?.type || "text",
        ...(column?.scale ? { scale: column.scale } : {}),
      };
    });
  }
  return CALCULATION_COLUMNS.map((column) => ({ ...column, type: "text" }));
}

function rowsFromCells(columns, cells) {
  let maxRow = -1;
  for (const key of Object.keys(cells || {})) {
    const row = Number(String(key).split(",")[1]);
    if (Number.isFinite(row)) maxRow = Math.max(maxRow, row);
  }
  if (maxRow < 0) return [];
  return Array.from({ length: maxRow + 1 }, (_, row) => {
    const record = {};
    columns.forEach((column, col) => {
      const value = cells?.[`${col},${row}`];
      if (value != null && value !== "") record[column.id] = value;
    });
    return record;
  });
}

function titlesMatchLocal(input, index, title) {
  if (!title || input.length < index + title.length) return false;
  if (input.slice(index, index + title.length).toLowerCase() !== title.toLowerCase()) return false;
  const prev = index > 0 ? input[index - 1] : "";
  const next = input[index + title.length] || "";
  if (/[A-Za-z0-9_]/.test(prev)) return false;
  if (next && next !== "!" && next !== "[" && /[A-Za-z0-9_]/.test(next)) {
    if (/^[A-Za-z]+$/.test(title) && /[0-9]/.test(next)) {
      let k = index + title.length;
      while (/[0-9]/.test(input[k] || "")) k += 1;
      if (k > index + title.length && !/[A-Za-z_]/.test(input[k] || "")) return true;
    }
    return false;
  }
  return true;
}

function readStableIdToken(input, index) {
  if (input[index] !== "#") return null;
  let j = index + 1;
  while (/[A-Za-z0-9_.:-]/.test(input[j] || "")) j += 1;
  if (j === index + 1) return null;
  const id = input.slice(index + 1, j);
  if (EXCEL_ERROR_IDS.test(id)) return null;
  return { id, next: j };
}

function readCellRowLocal(input, index) {
  if (input[index] === "[") {
    const end = input.indexOf("]", index + 1);
    if (end < 0) return { row: null, next: index };
    const row = Number(input.slice(index + 1, end).trim());
    if (!Number.isInteger(row) || row < 1) return { row: null, next: index };
    return { row, next: end + 1 };
  }
  if (/[0-9]/.test(input[index] || "")) {
    let j = index;
    while (/[0-9]/.test(input[j] || "")) j += 1;
    const row = Number(input.slice(index, j));
    if (Number.isInteger(row) && row >= 1) return { row, next: j };
  }
  return { row: null, next: index };
}

function resolveSheetAt(input, index, sheets) {
  const idHit = readStableIdToken(input, index);
  if (idHit && input[idHit.next] === "!") {
    const sheet = (sheets || []).find((item) => String(item?.id || "") === idHit.id);
    if (sheet) return { sheet, next: idHit.next + 1 };
  }
  if (input[index] === "'") {
    const end = input.indexOf("'", index + 1);
    if (end < 0 || input[end + 1] !== "!") return null;
    const name = input.slice(index + 1, end);
    const sheet = (sheets || []).find(
      (item) =>
        String(item?.alias || "").toLowerCase() === name.toLowerCase() ||
        String(item?.title || "").toLowerCase() === name.toLowerCase(),
    );
    if (!sheet) return null;
    return { sheet, next: end + 2 };
  }
  const ranked = (sheets || [])
    .flatMap((sheet) => [
      { sheet, label: String(sheet?.alias || "") },
      { sheet, label: String(sheet?.title || "") },
    ])
    .filter((item) => item.label)
    .sort((a, b) => b.label.length - a.label.length);
  for (const item of ranked) {
    if (!titlesMatchLocal(input, index, item.label)) continue;
    if (input[index + item.label.length] !== "!") continue;
    return { sheet: item.sheet, next: index + item.label.length + 1 };
  }
  return null;
}

function resolveColumnAt(input, index, columns) {
  const idHit = readStableIdToken(input, index);
  if (idHit) {
    const colIndex = (columns || []).findIndex((column) => String(column?.id || "") === idHit.id);
    if (colIndex >= 0) {
      return { column: columns[colIndex], colIndex, next: idHit.next };
    }
  }
  const sorted = (columns || [])
    .map((column, colIndex) => ({ column, colIndex }))
    .filter((item) => item.column?.title)
    .sort((a, b) => String(b.column.title).length - String(a.column.title).length);
  for (const item of sorted) {
    const title = String(item.column.title);
    if (!titlesMatchLocal(input, index, title)) continue;
    return { ...item, next: index + title.length };
  }
  return null;
}

/**
 * Walk formula refs and rewrite each hit via `formatRef`.
 * Keeps string literals intact. Used for display ↔ stable id mapping.
 * @param {string} formula
 * @param {Array<{ id?: string, title?: string, alias?: string, columns?: Array<{ id?: string, title?: string }> }>} sheets
 * @param {(hit: { sheet: object | null, column: object, colIndex: number, row: number | null, sameSheet: boolean }) => string} formatRef
 * @param {{ sheetId?: string }} [options]
 */
export function mapFormulaReferences(formula, sheets, formatRef, options = {}) {
  const raw = String(formula ?? "");
  if (!raw.trim().startsWith("=")) return raw;
  const list = Array.isArray(sheets) ? sheets : [];
  const selfId = String(options.sheetId || "").trim();
  const self = selfId ? list.find((sheet) => String(sheet?.id || "") === selfId) || null : null;
  const selfColumns = Array.isArray(self?.columns) ? self.columns : [];
  let out = "";
  let i = 0;
  while (i < raw.length) {
    if (raw[i] === '"') {
      let j = i + 1;
      while (j < raw.length && raw[j] !== '"') j += raw[j] === "\\" ? 2 : 1;
      out += raw.slice(i, Math.min(raw.length, j + 1));
      i = j + 1;
      continue;
    }
    const sheetHit = resolveSheetAt(raw, i, list);
    let cursor = sheetHit ? sheetHit.next : i;
    if (sheetHit) while (raw[cursor] === " ") cursor += 1;
    const pool = sheetHit ? sheetHit.sheet.columns : selfColumns;
    const columnHit = resolveColumnAt(raw, cursor, pool || []);
    if (sheetHit && columnHit) {
      const cell = readCellRowLocal(raw, columnHit.next);
      out += formatRef({
        sheet: sheetHit.sheet,
        column: columnHit.column,
        colIndex: columnHit.colIndex,
        row: cell.row,
        sameSheet: false,
      });
      i = cell.next;
      continue;
    }
    if (!sheetHit && columnHit) {
      const cell = readCellRowLocal(raw, columnHit.next);
      out += formatRef({
        sheet: self,
        column: columnHit.column,
        colIndex: columnHit.colIndex,
        row: cell.row,
        sameSheet: true,
      });
      i = cell.next;
      continue;
    }
    out += raw[i];
    i += 1;
  }
  return out;
}

/**
 * Excel/Sheets-style relative paste: shift same- and cross-sheet cell refs by
 * row/col deltas. Column-only refs (`Size`, `#colId`) shift columns only.
 * Absolute `$A$1` is not supported yet — refs stay relative by default.
 * Emits stable `#sheetId!#colId` tokens so Formualizer id refs stay valid.
 *
 * @param {string} formula
 * @param {{
 *   rowDelta?: number,
 *   colDelta?: number,
 *   sheets?: Array<{ id?: string, title?: string, alias?: string, columns?: Array<{ id?: string, title?: string }> }>,
 *   sheetId?: string,
 * }} [options]
 * @returns {string}
 */
export function offsetFormulaReferences(formula, options = {}) {
  const raw = String(formula ?? "");
  if (!raw.trim().startsWith("=")) return raw;
  const rowDelta = Number(options.rowDelta) || 0;
  const colDelta = Number(options.colDelta) || 0;
  if (!rowDelta && !colDelta) return raw;
  const sheets = Array.isArray(options.sheets) ? options.sheets : [];

  return mapFormulaReferences(
    raw,
    sheets,
    ({ sheet, column, colIndex, row, sameSheet }) => {
      const pool = Array.isArray(sheet?.columns) ? sheet.columns : [];
      const fromIndex = Number.isInteger(colIndex)
        ? colIndex
        : pool.findIndex((item) => String(item?.id || "") === String(column?.id || ""));
      const nextColIndex = fromIndex + colDelta;
      const nextRow = row == null ? null : row + rowDelta;

      if (nextRow != null && nextRow < 1) return "#REF!";
      if (fromIndex < 0 || nextColIndex < 0 || nextColIndex >= pool.length) return "#REF!";

      const nextColumn = pool[nextColIndex] || column;
      return formulaReferenceStable({
        column: nextColumn,
        row: nextRow,
        sheetId: sheet?.id,
        sameSheet: sameSheet || !sheet?.id,
      });
    },
    { sheetId: options.sheetId },
  );
}

/**
 * Remap a Glide paste grid of formula/literal strings by a copy→paste origin delta.
 * Non-formula cells pass through unchanged.
 *
 * @param {readonly (readonly string[])[]} values
 * @param {{
 *   rowDelta?: number,
 *   colDelta?: number,
 *   sheets?: Array<object>,
 *   sheetId?: string,
 * }} [options]
 * @returns {string[][]}
 */
export function remapPastedFormulaValues(values, options = {}) {
  const rows = Array.isArray(values) ? values : [];
  const rowDelta = Number(options.rowDelta) || 0;
  const colDelta = Number(options.colDelta) || 0;
  return rows.map((line) =>
    (Array.isArray(line) ? line : []).map((cell) => {
      const text = String(cell ?? "");
      if (!text.trim().startsWith("=") || (!rowDelta && !colDelta)) return text;
      return offsetFormulaReferences(text, {
        rowDelta,
        colDelta,
        sheets: options.sheets,
        sheetId: options.sheetId,
      });
    }),
  );
}

/** Persist formula-bar text as stable `#sheetId!#colId` refs. */
export function formulaToStableIds(formula, sheets, options = {}) {
  return mapFormulaReferences(
    formula,
    sheets,
    ({ sheet, column, row, sameSheet }) =>
      formulaReferenceStable({
        column,
        row,
        sheetId: sheet?.id,
        sameSheet: sameSheet || !sheet?.id,
      }),
    options,
  );
}

/** Show short alias + column titles in the formula bar. */
export function formulaToDisplayLabels(formula, sheets, options = {}) {
  return mapFormulaReferences(
    formula,
    sheets,
    ({ sheet, column, row, sameSheet }) =>
      formulaReferenceText({
        column,
        row,
        sheetTitle: sheet?.title,
        sheetAlias: sheet?.alias || deriveSheetFormulaAlias(sheet?.title),
        sameSheet: sameSheet || !sheet?.id,
      }),
    options,
  );
}

/**
 * One sheet block → formula-sheet shape. Shares `usedTitles` / `usedAliases` so
 * dashboard-wide uniquification stays stable across tabs (P3 cross-tab workbook).
 * @param {object} block
 * @param {Set<string>} usedTitles
 * @param {{ tabId?: string, usedAliases?: Set<string> }} [options]
 */
function formulaSheetFromBlock(block, usedTitles, options = {}) {
  const columns = columnsForBlock(block);
  const rows = Array.isArray(block.records) && block.records.length
    ? block.records
    : rowsFromCells(columns, block.cells);
  const base = String(block.title || (isCalculationSheet(block) ? "Calculation" : "Data sheet")).trim()
    || (isCalculationSheet(block) ? "Calculation" : "Data sheet");
  const usedAliases = options.usedAliases instanceof Set ? options.usedAliases : usedTitles;
  const aliasBase =
    String(block.formulaAlias || "").trim() || deriveSheetFormulaAlias(base);
  return {
    id: block.id,
    title: uniqueSheetTitle(base, usedTitles),
    alias: uniqueSheetTitle(aliasBase, usedAliases),
    columns,
    rows,
    role: block.role || "",
    ...(options.tabId ? { tabId: String(options.tabId) } : {}),
  };
}

/**
 * Current-tab sheets for formula evaluation / point-and-click.
 * Prefer live `records` when present; otherwise sparse `cells`.
 * @param {unknown[]} blocks
 * @param {{ usedTitles?: Set<string>, usedAliases?: Set<string>, tabId?: string }} [options]
 */
export function formulaSheetsFromBlocks(blocks, options = {}) {
  const used = options.usedTitles instanceof Set ? options.usedTitles : new Set();
  const usedAliases = options.usedAliases instanceof Set ? options.usedAliases : new Set();
  return (blocks || [])
    .filter((block) => block?.type === "sheet")
    .map((block) => formulaSheetFromBlock(block, used, { tabId: options.tabId, usedAliases }));
}

/**
 * Whole-dashboard workbook sheets (same project, all tabs). Titles are unique
 * across tabs so click-as-pointer refs and Formualizer sheet names match.
 * Not cross-project / cross-dashboard.
 *
 * @param {Record<string, unknown[]> | null | undefined} blocksByPage
 * @param {{ tabOrder?: string[] }} [options]
 */
export function formulaSheetsFromDashboard(blocksByPage, options = {}) {
  const pages = blocksByPage && typeof blocksByPage === "object" ? blocksByPage : {};
  const listed = Array.isArray(options.tabOrder) ? options.tabOrder.map(String).filter(Boolean) : [];
  const rest = Object.keys(pages).filter((id) => !listed.includes(id));
  const tabOrder = [...listed, ...rest];
  const used = new Set();
  const usedAliases = new Set();
  const seenIds = new Set();
  /** @type {ReturnType<typeof formulaSheetFromBlock>[]} */
  const sheets = [];
  for (const tabId of tabOrder) {
    const blocks = Array.isArray(pages[tabId]) ? pages[tabId] : [];
    for (const block of blocks) {
      if (block?.type !== "sheet") continue;
      const id = String(block?.id || "").trim();
      if (!id || seenIds.has(id)) continue;
      seenIds.add(id);
      sheets.push(formulaSheetFromBlock(block, used, { tabId, usedAliases }));
    }
  }
  return sheets;
}

export function formatCalculationDisplay(value) {
  if (value == null || value === "") return "";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "";
    if (Math.abs(value) >= 1000) {
      return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 2 }).format(value);
    }
    const rounded = Math.round(value * 1e6) / 1e6;
    return String(rounded);
  }
  return String(value);
}

function selfRowsForFormula({ columns, cells, rows }) {
  const selfColumns = columnsForBlock({ columns });
  if (Array.isArray(rows)) return { selfColumns, selfRows: rows };
  return { selfColumns, selfRows: rowsFromCells(selfColumns, cells) };
}

/**
 * Evaluate one sheet cell formula. Same-sheet cell refs read stored values
 * (literals / other formulas as text) so filters like `= B1` stay stable.
 * Shared by every Glide dashboard sheet — not Calculation-role-only.
 */
export function evaluateCalculationCell(formula, { sheetId, columns, cells, rows, sheets }) {
  const raw = String(formula ?? "");
  if (!raw.trim().startsWith("=")) {
    return { value: raw, display: raw, error: "", references: [] };
  }
  const { selfColumns, selfRows } = selfRowsForFormula({ columns, cells, rows });
  const tabSheets = (sheets || []).map((sheet) =>
    sheet.id === sheetId ? { ...sheet, columns: selfColumns, rows: selfRows } : sheet,
  );
  if (!tabSheets.some((sheet) => sheet.id === sheetId)) {
    tabSheets.unshift({ id: sheetId, title: "Sheet", columns: selfColumns, rows: selfRows });
  }
  const result = evaluateCellFormula(raw, {
    columns: selfColumns,
    rows: selfRows,
    sheets: tabSheets,
    sheetId,
  });
  return {
    value: result.value,
    display: result.error ? raw : formatCalculationDisplay(result.value),
    error: result.error || "",
    references: result.references || [],
  };
}

export function calculationCellReferences(formula, { sheetId, columns, cells, rows, sheets }) {
  const raw = String(formula ?? "");
  if (!raw.trim().startsWith("=")) return [];
  const { selfColumns, selfRows } = selfRowsForFormula({ columns, cells, rows });
  const tabSheets = (sheets || []).map((sheet) =>
    sheet.id === sheetId ? { ...sheet, columns: selfColumns, rows: selfRows } : sheet,
  );
  return listFormulaReferences(raw, selfColumns, selfRows, {
    columns: selfColumns,
    rows: selfRows,
    sheets: tabSheets,
    sheetId,
  });
}

export const CALCULATION_FORMULA_EXAMPLES = [
  "= SUM(Size)",
  "= Price * Size",
  "= Size / SUM(Size)",
  "= SUMIF('Trades'!Outcome,\"yes\",'Trades'!Size)",
  "= SUM(Size WHERE Outcome = B1)",
  "= XLOOKUP(B1,'Trades'!Ticker,'Trades'!Size,\"\")",
];
