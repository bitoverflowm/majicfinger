export const CHART_CREATION_SOURCE = "chart-creation";

export function isChartCreationBlock(block) {
  return block?.type === "chart" && block.source === CHART_CREATION_SOURCE;
}

function text(value) {
  if (value == null) return "";
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return "";
    }
  }
  return String(value);
}

const PREVIEW_ROWS = 50;

/** A read-only view of a sheet: its name, columns, and first rows. */
export function chartSheetSummary(sheet, tab = null, table = null, limit = PREVIEW_ROWS) {
  const columns = Array.isArray(sheet.columns) && sheet.columns.length
    ? sheet.columns
    : Array.isArray(table?.columns) ? table.columns : [];
  const records = Array.isArray(sheet.records) && sheet.records.length
    ? sheet.records
    : Array.isArray(sheet.rows) && sheet.rows.length
      ? sheet.rows
      : Array.isArray(table?.rows) ? table.rows : [];
  const cells = sheet.cells && typeof sheet.cells === "object" ? sheet.cells : {};
  let cellRows = 0;
  const byRow = new Map();
  for (const [key, value] of Object.entries(cells)) {
    const [col, row] = key.split(",").map(Number);
    if (!Number.isInteger(col) || !Number.isInteger(row) || value == null || value === "") continue;
    cellRows = Math.max(cellRows, row + 1);
    if (row < limit) {
      if (!byRow.has(row)) byRow.set(row, []);
      byRow.get(row)[col] = text(value);
    }
  }
  const count = records.length ? Math.min(records.length, limit) : Math.min(cellRows, limit);
  const rows = [];
  for (let row = 0; row < count; row += 1) {
    rows.push(
      columns.map((column, col) => {
        if (!records.length) return byRow.get(row)?.[col] ?? "";
        const record = records[row];
        if (Array.isArray(record)) return text(record[col]);
        if (!record || typeof record !== "object") return "";
        const key = column?.id || column?.name;
        if (key && record[key] != null) return text(record[key]);
        if (column?.title && record[column.title] != null) return text(record[column.title]);
        return "";
      }),
    );
  }
  return {
    id: String(sheet.id),
    title: String(sheet.title || "Data sheet"),
    tabId: tab?.id || "",
    tabName: tab?.name || "",
    columns: columns.map((column, index) => ({
      id: String(column?.id || index),
      title: String(column?.title || column?.name || "").trim() || `Column ${index + 1}`,
    })),
    rowCount: Math.max(Number(sheet.rowCount) || 0, records.length, cellRows),
    rows,
  };
}

/**
 * Every data sheet in a dashboard, across its tabs.
 * `pages` maps tab ids to blocks.
 */
export function chartSheetsFromTabs(pages, tabs = [], tables = [], limit = PREVIEW_ROWS) {
  const source = pages && typeof pages === "object" ? pages : {};
  const tabList = Array.isArray(tabs) ? tabs : [];
  const tableList = Array.isArray(tables) ? tables : [];
  const tableById = new Map(tableList.filter(Boolean).map((table) => [String(table.id), table]));
  const order = tabList.length
    ? tabList.map((tab) => tab.id)
    : Object.keys(source);
  const sheets = [];
  for (const tabId of order) {
    const list = Array.isArray(source[tabId]) ? source[tabId] : [];
    const tab = tabList.find((item) => item.id === tabId) || null;
    for (const block of list) {
      if (!block?.id) continue;
      if (block.type === "sheet") {
        sheets.push(chartSheetSummary(block, tab, tableById.get(String(block.id)), limit));
      }
    }
  }
  return sheets;
}

export function cleanChartData(value) {
  if (!value || typeof value !== "object") return null;
  const str = (v, max = 200) => (typeof v === "string" ? v.slice(0, max) : "");
  const projects = [...new Set((Array.isArray(value.projects) ? value.projects : []).map((id) => str(id, 80)).filter(Boolean))].slice(0, 50);
  let selected = null;
  const s = value.selected;
  if (s && typeof s === "object" && ["sheet", "integration"].includes(s.kind) && str(s.id)) {
    selected = {
      kind: s.kind,
      id: str(s.id),
      ...(str(s.projectId, 80) ? { projectId: str(s.projectId, 80) } : {}),
      ...(str(s.tabId, 80) ? { tabId: str(s.tabId, 80) } : {}),
    };
  }
  const columns = (Array.isArray(value.columns) ? value.columns : [])
    .filter((n) => Number.isInteger(n) && n >= 0 && n < 80)
    .slice(0, 80);
  const rows = (Array.isArray(value.rows) ? value.rows : [])
    .filter((n) => Number.isInteger(n) && n >= 0)
    .slice(0, 200);
  return { projects, selected, columns, rows };
}
