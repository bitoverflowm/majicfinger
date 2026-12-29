/** Data and chart export descriptors. Uses full sheet records, not preview caps. */

import { csvSafeCell } from "./safeText.js";
import { recordsOf } from "./document.js";
import { newWorkspaceId } from "./ids.js";

export const SHEET_EXPORT_FORMATS = ["csv", "json", "xlsx"];
export const CHART_EXPORT_FORMATS = ["png", "jpg", "svg", "mp4", "gif"];

function headersOf(block) {
  const columns = Array.isArray(block.columns) ? block.columns : [];
  return columns.map((column, index) => String(column.title || column.id || `Column ${index + 1}`));
}

export function fullSheetTable(block) {
  const columns = Array.isArray(block.columns) ? block.columns : [];
  const records = recordsOf(block);
  return {
    headers: headersOf(block),
    columnIds: columns.map((column, index) => String(column.id || index)),
    rows: records.map((record) => columns.map((column, index) => record?.[column.id || index] ?? "")),
    rowCount: Math.max(records.length, Number(block.rowCount) || 0),
  };
}

export function sheetExportPayload(block, format) {
  const table = fullSheetTable(block);
  if (format === "csv") {
    const lines = [table.headers, ...table.rows].map((line) =>
      line.map((cell) => {
        const safe = csvSafeCell(cell);
        const text = safe == null ? "" : String(safe);
        return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
      }).join(","),
    );
    return { format, mime: "text/csv", body: `\ufeff${lines.join("\r\n")}`, rowCount: table.rowCount, headers: table.headers };
  }
  if (format === "json") {
    const keys = table.headers;
    const list = table.rows.map((row) => Object.fromEntries(keys.map((key, index) => [key, row[index] ?? ""])));
    return { format, mime: "application/json", body: JSON.stringify(list), rowCount: table.rowCount, headers: table.headers };
  }
  if (format === "xlsx") {
    return {
      format,
      mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      body: null,
      table,
      rowCount: table.rowCount,
      headers: table.headers,
      renderer: "xlsx",
    };
  }
  return null;
}

export function chartExportDescriptor(block, { format, width, height }) {
  return {
    format,
    width: width || block.w,
    height: height || block.h,
    chartDesign: block.chartDesign || null,
    chartData: block.chartData || null,
    sourceSheetId: block.sourceSheetId || block.chartData?.selected?.id || "",
    renderer: ["mp4", "gif"].includes(format) ? "chartMotionExport" : "blockExport",
    sample: false,
  };
}

export function createExportRecord({ actor, projectId, blockId, payload }) {
  return {
    exportId: newWorkspaceId("export"),
    userId: actor.userId,
    projectId,
    blockId,
    createdAt: new Date().toISOString(),
    payload,
  };
}
