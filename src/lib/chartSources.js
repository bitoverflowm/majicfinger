import { listFormulaReferences } from "@/lib/columnFormula";
import { deriveSheetFormulaAlias, evaluateCalculationCell } from "@/lib/calculationSheet";

export const CHART_CREATION_SOURCE = "chart-creation";

const LAKE_LABEL = {
  kalshi: "Kalshi",
  polymarket: "Polymarket",
};

const INTEGRATION_LABEL = {
  kalshiHistorical: "Kalshi",
  kalshiHistoricalV2: "Kalshi",
  kalshiLive: "Kalshi",
  polymarketHistorical: "Polymarket",
  polymarket: "Polymarket",
  historicalNews: "Historical News",
  newsLive: "News Live",
  chainlink: "Chainlink",
  binance: "Binance",
};

const TABLE_LABEL = {
  markets: "market data",
  trades: "trades",
  holders: "holders",
  orderbook: "order book",
  candlesticks: "candlesticks",
  headlines: "headlines",
  headlines_live: "headlines",
};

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

/**
 * Chart rows use the formula result the sheet shows.
 * The saved cell stays the formula. A result that is still a formula, or an error, stays unplotted text.
 */
function chartCellValue(value, sheet, columns) {
  const raw = text(value);
  if (!raw.trim().startsWith("=")) return raw;
  try {
    const evaluated = evaluateCalculationCell(raw, {
      sheetId: sheet?.id,
      columns,
      cells: sheet?.cells,
      rows: Array.isArray(sheet?.records) ? sheet.records : undefined,
    });
    if (evaluated?.error || evaluated?.value == null || evaluated.value === "") return raw;
    if (typeof evaluated.value === "string" && evaluated.value.trim().startsWith("=")) return raw;
    // Chart source grids paint text cells. A numeric result stays a numeric string so mapping can still plot it.
    return text(evaluated.value);
  } catch {
    return raw;
  }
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
      byRow.get(row)[col] = chartCellValue(value, sheet, columns);
    }
  }
  const count = records.length ? Math.min(records.length, limit) : Math.min(cellRows, limit);
  const rows = [];
  for (let row = 0; row < count; row += 1) {
    rows.push(
      columns.map((column, col) => {
        if (!records.length) return byRow.get(row)?.[col] ?? "";
        const record = records[row];
        if (Array.isArray(record)) return chartCellValue(record[col], sheet, columns);
        if (!record || typeof record !== "object") return "";
        const key = column?.id || column?.name;
        if (key && record[key] != null) return chartCellValue(record[key], sheet, columns);
        if (column?.title && record[column.title] != null) return chartCellValue(record[column.title], sheet, columns);
        return "";
      }),
    );
  }
  const formulas = [];
  const rememberFormula = (value) => {
    if (typeof value !== "string") return;
    const formula = value.trim();
    if (formula.startsWith("=") && !formulas.includes(formula)) formulas.push(formula);
  };
  for (const value of Object.values(cells)) rememberFormula(value);
  for (const record of records) {
    if (Array.isArray(record)) record.forEach(rememberFormula);
    else if (record && typeof record === "object") Object.values(record).forEach(rememberFormula);
  }
  const query = sheet.query && typeof sheet.query === "object" ? sheet.query : table?.query;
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
    role: sheet.role === "calculation" ? "calculation" : "",
    integrationId: String(sheet.integrationId || sheet.provenance?.integrationId || query?.integrationId || "").trim(),
    table: String(sheet.table || sheet.provenance?.table || sheet.pull?.table || query?.tableId || "").trim(),
    provenance: sheet.provenance && typeof sheet.provenance === "object" ? sheet.provenance : query?.provenance || null,
    pull: sheet.pull && typeof sheet.pull === "object" ? sheet.pull : query?.pull || null,
    formulas,
  };
}

function lakeName(value) {
  const lake = String(value || "").trim().toLowerCase();
  if (!lake) return "";
  if (LAKE_LABEL[lake]) return LAKE_LABEL[lake];
  if (lake.includes("polymarket")) return "Polymarket";
  if (lake.includes("kalshi")) return "Kalshi";
  return "";
}

function tablePhrase(table) {
  const id = String(table || "").trim();
  if (!id) return "";
  if (TABLE_LABEL[id]) return TABLE_LABEL[id];
  const lower = id.toLowerCase();
  if (lower.includes("holder")) return "holders";
  if (lower.includes("trade")) return "trades";
  if (lower.includes("market")) return "market data";
  if (lower.includes("headline") || lower.includes("news")) return "headlines";
  return id.replace(/_/g, " ");
}

/** Researcher-facing name from the sheet provenance the dashboard already stores. */
export function chartSourceName(sheet) {
  if (!sheet) return "";
  if (sheet.role === "calculation") return "calculation";
  const provenance = sheet.provenance && typeof sheet.provenance === "object" ? sheet.provenance : null;
  const integrationId = String(sheet.integrationId || provenance?.integrationId || "").trim();
  const venue = INTEGRATION_LABEL[integrationId] || lakeName(provenance?.lake || sheet.pull?.lake);
  const table = String(sheet.table || provenance?.table || sheet.pull?.table || "").trim();
  const dataset = tablePhrase(table);
  if (venue && dataset && venue !== "Historical News" && venue !== "News Live") return `${venue} ${dataset}`;
  if (venue) return venue;
  if (provenance?.summary) return String(provenance.summary).trim();
  return String(sheet.title || "").trim();
}

function addSource(labels, name) {
  const text = String(name || "").trim();
  if (text && !labels.includes(text)) labels.push(text);
}

function sheetById(sheets, id) {
  return (sheets || []).find((sheet) => String(sheet.id) === String(id)) || null;
}

/** Sources behind one chart sheet, including calculation inputs and joined datasets. */
export function chartSourceNames(sheet, sheets = []) {
  const labels = [];
  if (!sheet) return labels;
  addSource(labels, chartSourceName(sheet));
  const parentId = String(sheet.provenance?.parentSheetId || "").trim();
  if (parentId) addSource(labels, chartSourceName(sheetById(sheets, parentId)));
  const join = sheet.provenance?.join;
  if (join?.role === "trades" && tablePhrase(sheet.table) !== "trades") {
    const venue = chartSourceName({ ...sheet, role: "", table: "trades" }).replace(/ trades$/, "");
    addSource(labels, venue ? `${venue} trades` : "trades");
  }
  if (sheet.role === "calculation") {
    const formulaSheets = (sheets || []).map((item) => ({
      id: item.id,
      title: item.title,
      alias: deriveSheetFormulaAlias(item.title),
      columns: item.columns || [],
      rows: item.rows || [],
    }));
    for (const formula of sheet.formulas || []) {
      let refs = [];
      try {
        refs = listFormulaReferences(formula, sheet.columns || [], sheet.rows || [], { sheets: formulaSheets, sheetId: sheet.id });
      } catch {
        refs = [];
      }
      for (const ref of refs) {
        if (!ref?.sheetId || String(ref.sheetId) === String(sheet.id)) continue;
        addSource(labels, chartSourceName(sheetById(sheets, ref.sheetId)));
      }
    }
  }
  return labels;
}

export function chartSourceCaption(sheet, sheets = []) {
  const names = chartSourceNames(sheet, sheets);
  return names.length ? `Source: ${names.join(", ")}` : "";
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
  const picked = [];
  const seen = new Set();
  for (const item of Array.isArray(value.picked) ? value.picked : []) {
    if (!item || typeof item !== "object" || item.kind !== "sheet" || !str(item.id)) continue;
    const next = {
      kind: "sheet",
      id: str(item.id),
      ...(str(item.projectId, 80) ? { projectId: str(item.projectId, 80) } : {}),
      ...(str(item.tabId, 80) ? { tabId: str(item.tabId, 80) } : {}),
    };
    const key = `${next.projectId || ""}:${next.tabId || ""}:${next.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push(next);
    if (picked.length >= 40) break;
  }
  return { projects, selected, picked, columns, rows };
}
