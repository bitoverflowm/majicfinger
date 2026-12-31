/**
 * Native function-column persistence.
 * Manual integration function columns store computed values and keep the
 * equation on enrichment.detail.formula. This helper applies the same model.
 */

import { evaluateColumnFormula } from "@/lib/columnFormula";

export function functionColumnBinding(sheet) {
  const enrichment = sheet?.enrichment;
  if (!enrichment || enrichment.operation !== "function") return null;
  const formula = String(enrichment.detail?.formula || "").trim();
  const columnId = String(enrichment.detail?.columnId || "").trim();
  if (!formula || !columnId) return null;
  return {
    formula,
    columnId,
    placement: enrichment.detail?.placement || "",
    recalc: enrichment.detail?.recalc || "snapshot",
    parentSheetId: sheet.provenance?.parentSheetId || enrichment.detail?.parentSheetId || "",
  };
}

export function applyFunctionColumn({ columns, rows, formula, columnId, title, sheets, sheetId }) {
  const nextColumns = [...(columns || [])];
  if (!nextColumns.some((column) => String(column.id) === String(columnId))) {
    nextColumns.push({ id: columnId, title: title || columnId, width: 120, type: "number" });
  }
  const evaluated = evaluateColumnFormula(formula, nextColumns, rows || [], {
    sheets: sheets || [{ id: sheetId, title: title || columnId, columns: nextColumns, rows: rows || [] }],
    sheetId,
  });
  if (evaluated.error) {
    return { error: evaluated.error, columns: nextColumns, rows: rows || [], values: evaluated.values, references: evaluated.references || [] };
  }
  const type = evaluated.type === "text" ? "text" : "number";
  const columnsWithType = nextColumns.map((column) => (String(column.id) === String(columnId) ? { ...column, type } : column));
  return {
    error: "",
    columns: columnsWithType,
    rows: (rows || []).map((row, index) => ({ ...row, [columnId]: evaluated.values[index] ?? null })),
    values: evaluated.values,
    references: evaluated.references || [],
    type,
  };
}

export function recomputeFunctionColumn(sheet, options = {}) {
  const binding = functionColumnBinding(sheet);
  if (!binding || !Array.isArray(sheet?.records)) return sheet;
  const applied = applyFunctionColumn({
    columns: sheet.columns,
    rows: sheet.records,
    formula: binding.formula,
    columnId: binding.columnId,
    title: sheet.columns?.find((column) => column.id === binding.columnId)?.title,
    sheets: options.sheets,
    sheetId: sheet.id,
  });
  if (applied.error) return sheet;
  return {
    ...sheet,
    columns: applied.columns,
    records: applied.rows,
    rowCount: applied.rows.length,
  };
}
