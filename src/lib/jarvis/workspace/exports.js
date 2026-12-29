/**
 * Export adapters reuse the product sheet table and format lists.
 * CSV and JSON bodies can be built from the saved document.
 * XLSX, images, and motion formats are produced in the browser export path.
 */

import { CHART_EXPORT_FORMATS as CHART_FORMAT_ROWS } from "@/components/dashboardComposer/chartMotionExport";
import { SHEET_EXPORT_FORMATS as SHEET_FORMAT_ROWS } from "@/components/dashboardComposer/blockExport";
import { sheetCsvBody, sheetExportTableFromDocument, sheetJsonBody } from "@/lib/sheetExportTable";
import { csvSafeCell } from "./safeText.js";
import { newWorkspaceId } from "./ids.js";

export const SHEET_EXPORT_FORMATS = SHEET_FORMAT_ROWS.map((row) => row.id);
export const CHART_EXPORT_FORMATS = CHART_FORMAT_ROWS.map((row) => row.id);
export const SERVER_SHEET_FORMATS = Object.freeze(["csv", "json"]);
export const BROWSER_SHEET_FORMATS = Object.freeze(["xlsx"]);
export const BROWSER_CHART_FORMATS = Object.freeze([...CHART_EXPORT_FORMATS]);

function safeTable(block) {
  const table = sheetExportTableFromDocument(block);
  return {
    headers: table.headers,
    rows: table.rows.map((row) => row.map((cell) => csvSafeCell(cell))),
    rowCount: table.rowCount,
  };
}

export function sheetExportPayload(block, format) {
  const table = safeTable(block);
  if (format === "csv") {
    return {
      format,
      mime: "text/csv",
      body: sheetCsvBody(table.headers, table.rows),
      rowCount: table.rowCount,
      headers: table.headers,
      fileCreated: false,
    };
  }
  if (format === "json") {
    return {
      format,
      mime: "application/json",
      body: sheetJsonBody(table.headers, table.rows),
      rowCount: table.rowCount,
      headers: table.headers,
      fileCreated: false,
    };
  }
  return {
    format,
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    body: null,
    rowCount: table.rowCount,
    headers: table.headers,
    fileCreated: false,
    browserOnly: true,
  };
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
    fileCreated: false,
    browserOnly: true,
  };
}

export function clientExportCommand({ projectId, blockId, format, width, height, kind }) {
  return {
    type: "ui.intent",
    command: "exports.create",
    capabilityId: "exports.create",
    kind,
    projectId,
    blockId,
    format,
    ...(width ? { width } : {}),
    ...(height ? { height } : {}),
    path: kind === "chart"
      ? (["mp4", "gif"].includes(format) ? "chartMotionExport" : "blockExport")
      : "blockExport.exportSheet",
    fileCreated: false,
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
    fileCreated: false,
  };
}
