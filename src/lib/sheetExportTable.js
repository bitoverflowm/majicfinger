/**
 * Sheet rows the existing export path uses, without browser download helpers.
 * Historical full-trade memory stays in the client exporter; saved records and
 * cells are what a server export can read from the canonical document.
 */

import { asDate } from "@/components/dashboardComposer/integrationRunSheets";
import { evaluateCalculationCell } from "@/lib/calculationSheet";

function columnLetter(index) {
  let name = "";
  let n = index + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

/**
 * Formula cells export the evaluated value at source precision.
 * Compact display stays on the sheet. Errors export the error text.
 * The stored formula is left unchanged on the sheet document.
 */
function displayedSheetValue(value, block) {
  const raw = value == null ? "" : String(value);
  if (!raw.trim().startsWith("=")) return value;
  try {
    const evaluated = evaluateCalculationCell(raw, {
      sheetId: block?.id,
      columns: block?.columns,
      cells: block?.cells,
      rows: Array.isArray(block?.records) ? block.records : undefined,
    });
    if (evaluated?.error) return evaluated.error;
    if (evaluated?.value == null || evaluated.value === "") return "";
    if (typeof evaluated.value === "string" && evaluated.value.trim().startsWith("=")) return raw;
    return evaluated.value;
  } catch {
    return raw;
  }
}

function exportValue(value, column) {
  if (value == null || value === "") return "";
  if (column?.type === "date") {
    const date = asDate(value);
    return date ? date.toISOString() : String(value);
  }
  if (column?.type === "number" || typeof value === "number") {
    const n = Number(value);
    return Number.isFinite(n) ? n : String(value);
  }
  if (typeof value === "boolean") return value;
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

/** Headers and rows the way the sheet grid shows them from records, then typed cells. */
export function sheetExportTableFromDocument(block) {
  const columns = Array.isArray(block?.columns) ? block.columns : [];
  const titles = columns.map((column, index) => String(column?.title || "").trim() || columnLetter(index));

  if (Array.isArray(block?.records) && block.records.length) {
    return {
      headers: titles,
      rows: block.records.map((record) => columns.map((column) => exportValue(displayedSheetValue(record?.[String(column?.id || column?.name || "").trim()], block), column))),
      rowCount: Math.max(block.records.length, Number(block?.rowCount) || 0),
    };
  }

  const cells = block?.cells || {};
  let maxCol = titles.length - 1;
  let maxRow = -1;
  for (const key of Object.keys(cells)) {
    if (cells[key] == null || cells[key] === "") continue;
    const [col, row] = String(key).split(",").map(Number);
    if (!Number.isFinite(col) || !Number.isFinite(row)) continue;
    maxCol = Math.max(maxCol, col);
    maxRow = Math.max(maxRow, row);
  }
  const headers = Array.from({ length: maxCol + 1 }, (_, index) => titles[index] || columnLetter(index));
  const rows = Array.from({ length: maxRow + 1 }, (_, row) =>
    headers.map((_, col) => {
      const shown = displayedSheetValue(cells[`${col},${row}`] ?? "", block);
      return typeof shown === "number" && Number.isFinite(shown) ? shown : shown;
    }),
  );
  return { headers, rows, rowCount: rows.length };
}

const CSV_FORMULA_PREFIX = /^[=+\-@\t\r]/;
const CSV_NUMERIC_CELL = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

function csvSourceText(value) {
  if (typeof value === "number" && Number.isFinite(value)) {
    const raw = String(value);
    if (!/[eE]/.test(raw)) return raw;
    return value.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 20 });
  }
  return value == null ? "" : String(value);
}

export function csvField(value) {
  const raw = csvSourceText(value);
  const text = CSV_FORMULA_PREFIX.test(raw) && !CSV_NUMERIC_CELL.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function uniqueKeys(headers) {
  const seen = new Map();
  return headers.map((header, index) => {
    const base = String(header || "").trim() || columnLetter(index);
    const count = seen.get(base) || 0;
    seen.set(base, count + 1);
    return count ? `${base} (${count + 1})` : base;
  });
}

export function sheetCsvBody(headers, rows) {
  return `\ufeff${[headers, ...rows].map((line) => line.map(csvField).join(",")).join("\r\n")}`;
}

export function sheetJsonBody(headers, rows) {
  const keys = uniqueKeys(headers);
  const list = rows.map((row) => Object.fromEntries(keys.map((key, index) => [key, row[index] ?? ""])));
  return JSON.stringify(list, null, 2);
}
