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

/** Build a sheet-scoped formula reference for the existing equations editor. */
export function formulaReferenceText({ column, row, sheetTitle, sameSheet }) {
  const title = String(column?.title || "").trim();
  if (!title) return "";
  const cell = row == null ? title : `${title}[${row}]`;
  if (sameSheet) return cell;
  const name = String(sheetTitle || "Sheet").trim() || "Sheet";
  const quoted = /[^A-Za-z0-9_]/.test(name);
  return `${quoted ? `'${name}'` : name}!${cell}`;
}

/** True while the draft is an Excel-like equation (`=…`) — keep mode across pick clicks. */
export function isEquationDraft(text) {
  return String(text ?? "").trim().startsWith("=");
}

/**
 * Insert a click-as-pointer snippet at the caret inside an in-progress formula.
 * Used by formulaSession / formula bar so local and cross-sheet picks share one path.
 */
export function insertFormulaSnippet(text, caret, snippet) {
  const base = String(text ?? "");
  const piece = String(snippet ?? "");
  if (!piece) {
    const at = Number.isInteger(caret) ? Math.max(0, Math.min(base.length, caret)) : base.length;
    return { text: base, caret: at };
  }
  const at = Number.isInteger(caret) ? Math.max(0, Math.min(base.length, caret)) : base.length;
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

/**
 * One sheet block → formula-sheet shape. Shares `usedTitles` so dashboard-wide
 * uniquification stays stable across tabs (P3 cross-tab workbook).
 * @param {object} block
 * @param {Set<string>} usedTitles
 * @param {{ tabId?: string }} [options]
 */
function formulaSheetFromBlock(block, usedTitles, options = {}) {
  const columns = columnsForBlock(block);
  const rows = Array.isArray(block.records) && block.records.length
    ? block.records
    : rowsFromCells(columns, block.cells);
  const base = String(block.title || (isCalculationSheet(block) ? "Calculation" : "Data sheet")).trim()
    || (isCalculationSheet(block) ? "Calculation" : "Data sheet");
  return {
    id: block.id,
    title: uniqueSheetTitle(base, usedTitles),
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
 * @param {{ usedTitles?: Set<string>, tabId?: string }} [options]
 */
export function formulaSheetsFromBlocks(blocks, options = {}) {
  const used = options.usedTitles instanceof Set ? options.usedTitles : new Set();
  return (blocks || [])
    .filter((block) => block?.type === "sheet")
    .map((block) => formulaSheetFromBlock(block, used, { tabId: options.tabId }));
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
      sheets.push(formulaSheetFromBlock(block, used, { tabId }));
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
