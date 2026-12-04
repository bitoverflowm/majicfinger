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
 * Current-tab sheets for formula evaluation / point-and-click.
 * Prefer live `records` when present; otherwise sparse `cells`.
 */
export function formulaSheetsFromBlocks(blocks) {
  const used = new Set();
  return (blocks || [])
    .filter((block) => block?.type === "sheet")
    .map((block) => {
      const columns = columnsForBlock(block);
      const rows = Array.isArray(block.records) && block.records.length
        ? block.records
        : rowsFromCells(columns, block.cells);
      const base = String(block.title || (isCalculationSheet(block) ? "Calculation" : "Data sheet")).trim()
        || (isCalculationSheet(block) ? "Calculation" : "Data sheet");
      return {
        id: block.id,
        title: uniqueSheetTitle(base, used),
        columns,
        rows,
        role: block.role || "",
      };
    });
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
  "= SUM(Size WHERE Outcome = B1)",
  "= SUM(Price * Size WHERE Outcome = B1)",
];
