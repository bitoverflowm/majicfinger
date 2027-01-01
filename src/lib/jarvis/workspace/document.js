/** Helpers that read and edit the sanitized workspace document. */

import { chartSheetSummary } from "@/lib/chartSources";
import { tabIdFromPage } from "@/lib/workspaceDashboardDocument";
import { cloneJson, newWorkspaceId } from "./ids.js";

export function findTab(document, tabId) {
  const id = String(tabId || document.active_tab_id || "");
  return (document.tabs || []).find((tab) => tab.id === id) || null;
}

export function tabBlocks(document, tabId) {
  const id = String(tabId || document.active_tab_id || "");
  if (!document.blocks[id]) document.blocks[id] = [];
  return document.blocks[id];
}

/** Dashboard pages use `welcome:<tab>`. Stored blocks use the tab id itself. */
export function storedTabId(document, tabId) {
  const raw = String(tabId || "");
  if (!raw) return "";
  if (Array.isArray(document?.blocks?.[raw])) return raw;
  return tabIdFromPage(raw);
}

export function findBlock(document, blockId, tabId) {
  const want = String(blockId || "");
  if (!want) return null;
  const tabs = tabId ? [storedTabId(document, tabId)] : Object.keys(document.blocks || {});
  for (const id of tabs) {
    const list = document.blocks?.[id];
    if (!Array.isArray(list)) continue;
    const index = list.findIndex((block) => String(block.id) === want);
    if (index >= 0) return { tabId: id, index, block: list[index] };
  }
  return null;
}

export function findSheet(document, sheetId, tabId) {
  const found = findBlock(document, sheetId, tabId);
  if (!found || found.block.type !== "sheet") return null;
  return found;
}

/** Resolve a sheet by its canonical dataset id when exactly one sheet owns it. */
export function findSheetByDatasetId(document, datasetId, tabId) {
  const want = String(datasetId || "");
  if (!want) return null;
  const tabs = tabId ? [storedTabId(document, tabId)] : Object.keys(document.blocks || {});
  const matches = [];
  for (const id of tabs) {
    const list = document.blocks?.[id];
    if (!Array.isArray(list)) continue;
    for (let index = 0; index < list.length; index += 1) {
      const block = list[index];
      if (block?.type === "sheet" && String(block.datasetId || "") === want) {
        matches.push({ tabId: id, index, block });
      }
    }
  }
  if (matches.length === 1) return matches[0];
  if (matches.length > 1) return { ambiguous: true, matches };
  return null;
}

export function sheetHasRealRows(block) {
  if (!block) return false;
  if (Array.isArray(block.records) && block.records.length) return true;
  if (block.cells && typeof block.cells === "object" && Object.keys(block.cells).length) return true;
  if (Number(block.rowCount) > 0) return true;
  return false;
}

export function sheetAsChartSource(block, tabId, table) {
  return chartSheetSummary(block, { id: tabId }, table, 1000);
}

export function cloneDocument(document) {
  return cloneJson(document);
}

export function nextBlockPlacement(list) {
  const blocks = Array.isArray(list) ? list : [];
  const y = blocks.reduce((max, block) => Math.max(max, (block.y || 0) + (block.h || 200)), 88);
  return { x: 28, y, w: 540, h: 320 };
}

export function textBlockPlacement(list, text = "") {
  const blocks = Array.isArray(list) ? list : [];
  const body = String(text || "");
  const lines = Math.max(2, Math.ceil(body.length / 72) + body.split("\n").length);
  const h = Math.min(280, Math.max(72, 36 + lines * 18));
  const w = 520;
  const gap = 20;
  const colWidth = w + gap;
  const textBlocks = blocks.filter((block) => block?.type === "text");
  const index = textBlocks.length;
  const col = index % 2;
  const row = Math.floor(index / 2);
  const originY = blocks.reduce((max, block) => {
    if (block?.type === "text") return max;
    return Math.max(max, (block.y || 0) + (block.h || 0) + gap);
  }, 88);
  const priorTextBottom = textBlocks.reduce((max, block) => Math.max(max, (block.y || 0) + (block.h || 0) + gap), originY);
  const y = row === 0 ? originY : priorTextBottom;
  return { x: 28 + col * colWidth, y: row === 0 ? originY : y, w, h };
}

export function defaultSheetColumns() {
  return [
    { id: "col_a", title: "A", width: 120, type: "text" },
    { id: "col_b", title: "B", width: 120, type: "text" },
    { id: "col_c", title: "C", width: 120, type: "number" },
  ];
}

export function makeSheetBlock({ id, title, columns, records, role }) {
  const cols = Array.isArray(columns) && columns.length ? columns : defaultSheetColumns();
  return {
    id: id || newWorkspaceId("sheet"),
    type: "sheet",
    title: title || "Sheet",
    body: "",
    x: 28,
    y: 88,
    w: 640,
    h: 360,
    columns: cols,
    ...(Array.isArray(records) ? { records, rowCount: records.length } : { cells: {} }),
    ...(role === "calculation" ? { role: "calculation" } : {}),
  };
}

export function columnIndex(block, columnId) {
  const id = String(columnId || "").trim();
  const columns = Array.isArray(block.columns) ? block.columns : [];
  return columns.findIndex((column, index) => String(column.id || index) === id);
}

export function recordsOf(block) {
  if (Array.isArray(block.records) && block.records.length) return block.records.map((row) => ({ ...row }));
  const columns = Array.isArray(block.columns) ? block.columns : [];
  const cells = block.cells && typeof block.cells === "object" ? block.cells : {};
  let maxRow = -1;
  for (const key of Object.keys(cells)) {
    const row = Number(String(key).split(",")[1]);
    if (Number.isInteger(row)) maxRow = Math.max(maxRow, row);
  }
  const rows = [];
  for (let row = 0; row <= maxRow; row += 1) {
    const record = {};
    columns.forEach((column, col) => {
      const value = cells[`${col},${row}`];
      if (value != null && value !== "") record[column.id || `col_${col}`] = value;
    });
    rows.push(record);
  }
  return rows;
}

export function writeRecords(block, records) {
  block.records = records;
  block.rowCount = records.length;
  delete block.cells;
}
