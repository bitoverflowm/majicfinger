import { stampDataset } from "@/lib/visualizations/datasetDescriptor";
import { presentationForRunSheet } from "@/lib/visualizations/sheetCharts";
import {
  buildLiveTradeDatasetId,
  liveTradeDatasetSourceForBlock,
  liveTradeDatasetStore,
} from "@/lib/realtime/liveTradeDatasetStore";

export function asDate(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (Number.isFinite(n) && n > 1e9) {
    const ms = n > 1e16 ? n / 1e6 : n > 1e12 ? n : n * 1000;
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function displayCell(value, column) {
  const type = column?.type;
  if (value == null || value === "") return "";
  if (typeof value === "object") {
    const row = /** @type {Record<string, unknown>} */ (Array.isArray(value) ? value[0] : value);
    if (!row || typeof row !== "object") return "";
    const label = row.title ?? row.name ?? row.outcome ?? row.label ?? "";
    const text = String(label ?? "").trim();
    return text && text !== "[object Object]" ? text : "";
  }
  if (type === "boolean") return value === true || value === "true" || value === "True" ? "Yes" : "No";
  if (type === "date" || type === "datetime") {
    const date = asDate(value);
    return date ? date.toLocaleString() : String(value);
  }
  if (type === "number") {
    let n = Number(value);
    if (!Number.isFinite(n)) return String(value);
    if (column.scale === "cents") return `${Math.round(n)}¢`;
    // Unix seconds (the price-history T column) sit near 1.8 billion. Compact
    // notation rounds every point in a multi-year window to the same "1.8B".
    if (column.exact || column.id === "t") return Number.isInteger(n) ? String(n) : String(Math.round(n * 10000) / 10000);
    if (Math.abs(n) >= 1000) {
      return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
    }
    return String(Math.round(n * 10000) / 10000);
  }
  const text = String(value);
  return text === "[object Object]" ? "" : text;
}

export function displayMatrix(columns, rows) {
  return (rows || []).map((row) => (columns || []).map((column) => displayCell(row?.[column.id], column)));
}

/** Values keyed by column id. Numbers, booleans, and strings stay as returned by the pull. */
export function recordsFromRows(columns, rows) {
  const ids = (Array.isArray(columns) ? columns : []).map((column) => String(column?.id || "").trim());
  return (Array.isArray(rows) ? rows : [])
    .map((row) => {
      const record = {};
      ids.forEach((id) => {
        if (!id || !row || typeof row !== "object") return;
        const value = row[id];
        if (typeof value === "number" && Number.isFinite(value)) record[id] = value;
        else if (typeof value === "boolean") record[id] = value;
        else if (typeof value === "string" && value.trim()) record[id] = value;
      });
      // Live trade charts key rows by trade_id. Keep it even when that column is hidden.
      if (row && typeof row === "object" && record.trade_id == null) {
        const tradeId = typeof row.trade_id === "string" ? row.trade_id.trim() : row.trade_id;
        if (typeof tradeId === "number" && Number.isFinite(tradeId)) record.trade_id = String(tradeId);
        else if (typeof tradeId === "string" && tradeId) record.trade_id = tradeId;
      }
      return record;
    })
    .filter((record) => Object.keys(record).length > 0);
}

export function sheetRecords(columns, rows) {
  return (rows || []).map((row) => {
    const record = {};
    for (const column of columns || []) {
      record[column.title || column.id] = displayCell(row?.[column.id], column);
    }
    return record;
  });
}

function columnWidth(column) {
  if (column?.id === "__function") return 220;
  if (column?.id === "title" || column?.id === "question") return 240;
  if (column?.type === "date") return 168;
  return 128;
}

function newId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * A pull keeps every sheet already on the tab. When this run asks for an id
 * that is already there, the new sheet gets the next free suffix. Later
 * updates in the same run keep the suffix they were given.
 * @param {string} id
 * @param {Set<string>} occupied ids on the tab before this run
 * @param {Map<string, string>} claimed ids assigned during this run
 */
export function claimSheetId(id, occupied, claimed) {
  const raw = String(id || "").trim();
  if (!raw) return raw;
  if (claimed.has(raw)) return claimed.get(raw);
  const used = (value) => occupied.has(value) || [...claimed.values()].includes(value);
  let next = raw;
  if (used(next)) {
    let n = 2;
    while (used(`${raw}-${n}`)) n += 1;
    next = `${raw}-${n}`;
  }
  claimed.set(raw, next);
  return next;
}

/**
 * Markets sit full width. The sheets created with them sit in two columns underneath,
 * the same full-then-split order as the Kalshi vs Polymarket odds board.
 * Event joins pass `branch`: 1 is that event's markets, 2 is the market tables under them.
 *
 * Optional layout knobs (`halfW`, `halfH`, `gap`, `x0`, `fullH`) let Place paths
 * span a wider canvas with taller trade sheets without changing other runs.
 */
export function layoutRunSheets(sheets, options = {}) {
  const originY = options.originY ?? 88;
  const gap = options.gap ?? 16;
  const x0 = options.x0 ?? 28;
  const halfW = options.halfW ?? 540;
  const fullW = halfW * 2 + gap;
  const fullH = options.fullH ?? 420;
  const halfH = options.halfH ?? 360;
  const nest = 36;
  let y = originY;
  let col = 0;
  const blocks = [];

  const flushRow = () => {
    if (!col) return;
    y += halfH + gap;
    col = 0;
  };

  sheets.forEach((sheet, index) => {
    const columns = (sheet.columns || []).map((column) => ({
      ...(column.id ? { id: column.id } : {}),
      title: column.title || " ",
      width: columnWidth(column),
      ...(column.type ? { type: column.type } : {}),
      ...(column.scale ? { scale: column.scale } : {}),
      ...(column.exact ? { exact: true } : {}),
      ...(column.dateEpoch ? { dateEpoch: column.dateEpoch } : {}),
      ...(column.hidden ? { hidden: true } : {}),
    }));
    const previewRows = sheet.keepAllRows ? sheet.rows || [] : (sheet.rows || []).slice(0, 50);
    const records = recordsFromRows(sheet.columns, previewRows);
    const cells = {};
    const rowCount = Math.max(previewRows.length, Math.floor(Number(sheet.rowCount) || 0), (sheet.rows || []).length);
    if (!records.length) {
      previewRows.forEach((row, rowIndex) => {
        (sheet.columns || []).forEach((column, columnIndex) => {
          const value = row?.[column.id];
          if (value == null || value === "") return;
          // Keep full-precision numbers in cells for Formualizer / SUM (not compact display).
          if (typeof value === "number" && Number.isFinite(value)) {
            cells[`${columnIndex},${rowIndex}`] = value;
            return;
          }
          const text = displayCell(value, column);
          if (text) cells[`${columnIndex},${rowIndex}`] = text;
        });
      });
    }
    const branch = sheet.branch === 3 ? 3 : sheet.branch === 2 ? 2 : sheet.branch === 1 ? 1 : 0;
    const full = branch === 0 && sheet.span === "full";
    const previousBranch = blocks[blocks.length - 1]?.branch;
    const continuesRow = col === 1 && previousBranch === branch && ((branch === 0 && !full) || branch === 2 || branch === 3);
    if (!continuesRow) flushRow();
    const described = stampDataset({ ...sheet, type: "sheet" });
    const depth = branch === 3 ? 3 : branch === 2 ? 2 : branch === 1 ? 1 : 0;
    const inset = nest * depth;
    const childW = Math.max(280, Math.floor((fullW - inset - gap) / 2));
    const presentation = presentationForRunSheet(sheet);
    const ownerScope = String(options.ownerScope || sheet.ownerScope || "local");
    const draftForBind = {
      type: "sheet",
      integrationId: sheet.integrationId,
      table: sheet.table,
      pull: sheet.pull,
      provenance: sheet.provenance,
    };
    const bindSource = liveTradeDatasetSourceForBlock(draftForBind, ownerScope);
    const datasetId = bindSource
      ? String(sheet.datasetId || "").trim() ||
        buildLiveTradeDatasetId({
          ownerScope,
          venue: bindSource.venue,
          ticker: bindSource.ticker,
          feedKind: bindSource.feedKind,
          query: bindSource.query,
        })
      : String(sheet.datasetId || "").trim();
    const block = {
      id: sheet.id || newId("run"),
      type: "sheet",
      source: "integration-run",
      branch,
      x: branch === 0 ? (full ? x0 : x0 + col * (halfW + gap)) : branch === 1 ? x0 + nest : x0 + inset + col * (childW + gap),
      y,
      w: branch === 0 ? (full ? fullW : halfW) : branch === 1 ? fullW - nest : childW,
      h: branch === 1 || full ? fullH : halfH,
      title: sheet.title || "Sheet",
      columns,
      cells,
      ...(records.length ? { records } : {}),
      ...(rowCount ? { rowCount } : {}),
      ...(sheet.integrationId ? { integrationId: sheet.integrationId } : {}),
      ...(sheet.table ? { table: sheet.table } : {}),
      ...(described.dataset ? { dataset: described.dataset } : {}),
      ...(datasetId ? { datasetId } : {}),
      ...(sheet.pull ? { pull: sheet.pull } : {}),
      ...(sheet.query ? { query: sheet.query } : {}),
      ...(sheet.provenance ? { provenance: sheet.provenance } : {}),
      ...(sheet.filling ? { filling: sheet.filling } : {}),
      ...(presentation ? { presentation } : {}),
      ...(sheet.enrichment ? { enrichment: sheet.enrichment } : {}),
      pulledAt: Number(sheet.pulledAt) || Date.now(),
    };
    if (datasetId && bindSource) {
      // Seed the shared store once from Place so sheet + chart bind the same tape.
      liveTradeDatasetStore.ensureDataset(datasetId, bindSource, records);
    }
    blocks.push(block);
    if (branch === 1 || full) y += fullH + gap;
    else {
      col += 1;
      if (col > 1) {
        col = 0;
        y += halfH + gap;
      }
    }
    if (index === sheets.length - 1 && col === 1) y += halfH;
  });

  return blocks;
}

const CHART_GAP = 16;
const CHART_X0 = 28;
const CHART_RIGHT = 28 + 540 * 2 + 16;

/**
 * Pack charts left-to-right inside `[left, right]`, wrapping when needed.
 * @param {object[]} charts
 * @param {object[]} list
 * @param {number} left
 * @param {number} right
 * @param {number} startY
 * @param {number} [gap]
 */
function packChartsInBand(charts, list, left, right, startY, gap = CHART_GAP) {
  let x = left;
  let y = startY;
  let rowH = 0;
  const maxSpan = Math.max(280, right - left);
  for (const chart of charts) {
    const w = Math.min(chart.w || 540, maxSpan);
    const h = chart.h || 360;
    if (x > left && x + w > right + 1) {
      y += rowH + gap;
      x = left;
      rowH = 0;
    }
    list.push({ ...chart, x, y, w, h });
    x += w + gap;
    rowH = Math.max(rowH, h);
  }
  return rowH ? y + rowH : startY - gap;
}

/**
 * Keep each run sheet where `layoutRunSheets` put it, then open its default
 * charts in a band underneath that row. Later rows move down by the band.
 *
 * When two half sheets share a row (Kalshi vs Polymarket trades), each chart
 * sits under its own sheet so SideBySide stays SideBySide — even if a single
 * outcome trade chart would prefer to be 820px wide.
 *
 * `holdSheetId` leaves that sheet's charts out so the sheet can arrive first.
 * `chartsFirst` puts the chart band above the sheet row (Place rich-chart default).
 * @param {object[]} sheetBlocks
 * @param {Map<string, object[]>} chartsBySheetId
 * @param {{ holdSheetId?: string, chartsFirst?: boolean, gap?: number, x0?: number, halfW?: number }} [options]
 */
export function layoutRunCharts(sheetBlocks, chartsBySheetId, options = {}) {
  const holdSheetId = options.holdSheetId || "";
  const chartsFirst = Boolean(options.chartsFirst);
  const gap = options.gap ?? CHART_GAP;
  const x0 = options.x0 ?? CHART_X0;
  const halfW = options.halfW ?? 540;
  const chartRight = x0 + halfW * 2 + gap;
  const ordered = [...(sheetBlocks || [])].sort((a, b) => (a.y || 0) - (b.y || 0) || (a.x || 0) - (b.x || 0));
  /** @type {Array<{ y: number, sheets: object[] }>} */
  const rows = [];
  for (const sheet of ordered) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(last.y - (sheet.y || 0)) < 2) last.sheets.push(sheet);
    else rows.push({ y: sheet.y || 0, sheets: [sheet] });
  }
  let shift = 0;
  /** @type {object[]} */
  const sheets = [];
  /** @type {object[]} */
  const charts = [];
  for (const row of rows) {
    const baseY = (row.y || 0) + shift;
    /** @type {object[]} */
    const pendingCharts = [];
    const collectPinned = (sheetY) => {
      if (row.sheets.length > 1) {
        for (const sheet of row.sheets) {
          if (sheet.id === holdSheetId) continue;
          const sheetCharts = chartsBySheetId.get(sheet.id) || [];
          if (!sheetCharts.length) continue;
          const left = sheet.x || x0;
          const right = left + (sheet.w || halfW);
          pendingCharts.push({ sheetCharts, left, right, sheetY });
        }
        return;
      }
      /** @type {object[]} */
      const rowCharts = [];
      for (const sheet of row.sheets) {
        if (sheet.id === holdSheetId) continue;
        rowCharts.push(...(chartsBySheetId.get(sheet.id) || []));
      }
      if (rowCharts.length) pendingCharts.push({ sheetCharts: rowCharts, left: x0, right: chartRight, sheetY });
    };

    if (chartsFirst) {
      collectPinned(baseY);
      let bandBottom = baseY - gap;
      for (const pack of pendingCharts) {
        bandBottom = Math.max(bandBottom, packChartsInBand(pack.sheetCharts, charts, pack.left, pack.right, baseY, gap));
      }
      const hasCharts = pendingCharts.length > 0 && bandBottom >= baseY;
      const sheetY = hasCharts ? bandBottom + gap : baseY;
      const rowSheets = row.sheets.map((sheet) => ({ ...sheet, y: sheetY }));
      sheets.push(...rowSheets);
      const rowBottom = rowSheets.reduce((max, sheet) => Math.max(max, (sheet.y || 0) + (sheet.h || 0)), sheetY);
      const naturalBottom = baseY + row.sheets.reduce((max, sheet) => Math.max(max, sheet.h || 0), 0);
      if (rowBottom > naturalBottom) shift += rowBottom - naturalBottom;
      continue;
    }

    const rowSheets = row.sheets.map((sheet) => ({ ...sheet, y: baseY }));
    sheets.push(...rowSheets);
    const rowBottom = rowSheets.reduce((max, sheet) => Math.max(max, (sheet.y || 0) + (sheet.h || 0)), 0);
    const startY = rowBottom + gap;
    let bandBottom = rowBottom;
    collectPinned(startY);
    for (const pack of pendingCharts) {
      bandBottom = Math.max(bandBottom, packChartsInBand(pack.sheetCharts, charts, pack.left, pack.right, startY, gap));
    }
    if (bandBottom > rowBottom) shift += bandBottom - rowBottom;
  }
  return { sheets, charts };
}
