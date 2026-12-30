const MODES = new Set(["rows", "cells", "columns"]);

function parseNumber(value) {
  if (value == null || value === "") return null;
  const n = Number(String(value).replace(/[$,%\s]/g, ""));
  return Number.isFinite(n) ? n : null;
}

function parseDate(value) {
  if (value == null || value === "") return null;
  const raw = String(value).trim();
  if (/^\d{10}(\.\d+)?$/.test(raw) || /^\d{13}$/.test(raw)) {
    const n = Number(raw);
    return n < 1e12 ? n * 1000 : n;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(raw) || /^\d{1,2}\/\d{1,2}\/\d{4}/.test(raw) || /[A-Za-z]{3}/.test(raw) || /\d{1,2}:\d{2}/.test(raw)) {
    const t = Date.parse(raw);
    return Number.isFinite(t) ? t : null;
  }
  return null;
}

function text(value, max) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

function index(value) {
  return Number.isInteger(value) && value >= 0 && value < 2000;
}

/** Keep saved chart annotations serializable and bounded. */
export function cleanChartAnnotations(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 40).map((item, order) => {
    if (!item || typeof item !== "object") return null;
    const sourceId = text(item.sourceId, 80);
    const x = text(item.x, 120);
    if (!sourceId || !x) return null;
    const mode = MODES.has(item.mode) ? item.mode : "rows";
    const cells = Array.isArray(item.cells)
      ? item.cells.slice(0, 40).map((cell) => (
        cell && index(cell.row) && index(cell.column) ? { row: cell.row, column: cell.column } : null
      )).filter(Boolean)
      : [];
    return {
      id: text(item.id, 80) || `annotation-${order + 1}`,
      sourceId,
      ...(text(item.sourceTabId, 80) ? { sourceTabId: text(item.sourceTabId, 80) } : {}),
      ...(text(item.seriesId, 120) ? { seriesId: text(item.seriesId, 120) } : {}),
      mode,
      rows: Array.isArray(item.rows) ? [...new Set(item.rows.filter(index))].slice(0, 80) : [],
      columns: Array.isArray(item.columns) ? [...new Set(item.columns.filter(index))].slice(0, 40) : [],
      cells,
      ...(Number.isInteger(item.xColumn) && item.xColumn >= 0 && item.xColumn < 2000 ? { xColumn: item.xColumn } : {}),
      x,
      label: text(item.label, 160) || x,
      values: Array.isArray(item.values)
        ? item.values.slice(0, 12).map((entry) => {
          if (!entry || typeof entry !== "object" || !index(entry.column)) return null;
          const value = text(entry.value, 160);
          if (!value) return null;
          return { column: entry.column, title: text(entry.title, 80) || `Column ${entry.column + 1}`, value };
        }).filter(Boolean)
        : [],
    };
  }).filter(Boolean);
}

export function readChartAnnotations(design) {
  return cleanChartAnnotations(design?.options?.annotations);
}

function sheetRows(sheet) {
  return Array.isArray(sheet?.rows) ? sheet.rows : [];
}

function cellValue(sheet, row, column) {
  const line = sheetRows(sheet)[row];
  if (!Array.isArray(line)) return "";
  return text(line[column], 160);
}

function rowLabel(sheet, row, columns, xColumn) {
  const line = sheetRows(sheet)[row];
  if (!Array.isArray(line)) return `Row ${row + 1}`;
  const picked = (columns || []).map((column) => text(line[column], 40)).filter(Boolean);
  if (picked.length) return picked.join(" · ");
  const first = line.map((value, index) => (index === xColumn ? "" : text(value, 40))).find(Boolean);
  return first || `Row ${row + 1}`;
}

function snapshotValues(sheet, row, columns) {
  return (columns || []).filter(index).map((column) => {
    const value = cellValue(sheet, row, column);
    if (!value) return null;
    return {
      column,
      title: text(sheet?.columns?.[column]?.title, 80) || `Column ${column + 1}`,
      value,
    };
  }).filter(Boolean);
}

function rowForX(sheet, xColumn, x) {
  const rows = sheetRows(sheet);
  const hit = rows.findIndex((line) => text(line?.[xColumn], 120) === text(x, 120));
  return hit >= 0 ? hit : -1;
}

/**
 * Turn the annotation form into one annotation per selected row, cell, or x value.
 * @param {object} draft
 * @param {object | null} sheet
 */
export function annotationsFromDraft(draft, sheet) {
  if (!sheet || !draft) return [];
  const mode = MODES.has(draft.mode) ? draft.mode : "rows";
  const xColumn = index(draft.xColumn) ? draft.xColumn : 0;
  const sourceId = String(sheet.id || "");
  const sourceTabId = String(sheet.tabId || "");
  const seriesId = text(draft.seriesId, 120);
  const stamp = Date.now();
  if (mode === "cells") {
    return (draft.cells || []).map((cell, order) => {
      const x = cellValue(sheet, cell.row, xColumn) || text(draft.x, 120);
      const label = cellValue(sheet, cell.row, cell.column) || x;
      const columns = (draft.columns || []).filter(index);
      return {
        id: `annotation-${stamp}-${order}`,
        sourceId,
        ...(sourceTabId ? { sourceTabId } : {}),
        ...(seriesId ? { seriesId } : {}),
        mode,
        rows: [cell.row],
        columns: columns.length ? columns : [cell.column],
        cells: [{ row: cell.row, column: cell.column }],
        xColumn,
        x,
        label,
        values: snapshotValues(sheet, cell.row, columns.length ? columns : [cell.column]),
      };
    }).filter((item) => item.x);
  }
  if (mode === "columns") {
    const columns = (draft.columns || []).filter(index);
    const values = Array.isArray(draft.xValues) && draft.xValues.length
      ? draft.xValues.map((value) => text(value, 120)).filter(Boolean)
      : [text(draft.x, 120)].filter(Boolean);
    const columnTitle = columns.map((column) => sheet.columns?.[column]?.title || `Column ${column + 1}`).join(", ");
    return values.map((x, order) => {
      const row = rowForX(sheet, xColumn, x);
      return {
        id: `annotation-${stamp}-${order}`,
        sourceId,
        ...(sourceTabId ? { sourceTabId } : {}),
        ...(seriesId ? { seriesId } : {}),
        mode,
        rows: row >= 0 ? [row] : [],
        columns,
        cells: [],
        xColumn,
        x,
        label: columnTitle ? `${columnTitle}: ${x}` : x,
        values: row >= 0 ? snapshotValues(sheet, row, columns) : [],
      };
    });
  }
  return (draft.rows || []).filter(index).map((row, order) => {
    const x = cellValue(sheet, row, xColumn);
    return {
      id: `annotation-${stamp}-${order}`,
      sourceId,
      ...(sourceTabId ? { sourceTabId } : {}),
      ...(seriesId ? { seriesId } : {}),
      mode: "rows",
      rows: [row],
      columns: (draft.columns || draft.labelColumns || []).filter(index),
      cells: [],
      xColumn,
      x,
      label: rowLabel(sheet, row, draft.columns || draft.labelColumns, xColumn),
      values: snapshotValues(sheet, row, draft.columns || draft.labelColumns),
    };
  }).filter((item) => item.x);
}

export function annotationKind(type) {
  if (type === "bar" || type === "histogram") return "bar";
  if (type === "pie" || type === "radar" || type === "radial") return "slice";
  if (type === "heatmap" || type === "calendar") return "tile";
  if (type === "stats" || type === "cohort") return "card";
  if (type === "orderbook" || type === "depth") return "price";
  return "pin";
}

function timeOf(value) {
  return parseDate(value);
}

function sameX(left, right) {
  const a = String(left ?? "").trim();
  const b = String(right ?? "").trim();
  if (!a || !b) return false;
  if (a === b) return true;
  const at = timeOf(a);
  const bt = timeOf(b);
  if (at != null && bt != null) return at === bt;
  const an = parseNumber(a);
  const bn = parseNumber(b);
  return an != null && bn != null && an === bn;
}

/**
 * Place each annotation on the current chart's x axis.
 * Time values interpolate across the chart domain. Categories snap to a slot.
 */
export function placeAnnotations(annotations, chartXs, type) {
  const labels = (chartXs || []).map((value) => String(value ?? ""));
  const times = labels.map((value) => timeOf(value));
  const timed = times.filter((value) => value != null);
  const numbers = labels.map((value) => parseNumber(value));
  const numeric = numbers.filter((value) => value != null);
  const kind = annotationKind(type);
  const categorical = kind === "bar" || kind === "slice" || kind === "tile" || kind === "card" || timed.length < 2;

  return (annotations || []).map((annotation) => {
    const x = String(annotation.x || "");
    let fraction = 0.5;
    let matched = false;
    const exact = labels.findIndex((label) => sameX(label, x));
    if (exact >= 0 && labels.length) {
      matched = true;
      fraction = categorical || labels.length === 1 ? (exact + 0.5) / labels.length : exact / Math.max(1, labels.length - 1);
    } else if (!categorical && timed.length >= 2) {
      const at = timeOf(x);
      const min = Math.min(...timed);
      const max = Math.max(...timed);
      if (at != null && max > min) {
        matched = at >= min && at <= max;
        fraction = Math.min(1, Math.max(0, (at - min) / (max - min)));
      }
    } else if (!categorical && numeric.length >= 2) {
      const at = parseNumber(x);
      const min = Math.min(...numeric);
      const max = Math.max(...numeric);
      if (at != null && max > min) {
        matched = at >= min && at <= max;
        fraction = Math.min(1, Math.max(0, (at - min) / (max - min)));
      }
    }
    return { ...annotation, kind, fraction, matched };
  });
}

export function findAnnotationSheet(sheets, annotation) {
  const id = String(annotation?.sourceId || "");
  const tabId = String(annotation?.sourceTabId || "");
  return (sheets || []).find((sheet) => String(sheet.id) === id && (!tabId || String(sheet.tabId || "") === tabId)) || null;
}
