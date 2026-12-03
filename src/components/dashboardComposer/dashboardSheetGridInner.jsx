"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CompactSelection, DataEditor, GridCellKind } from "@glideapps/glide-data-grid";
import { useHtmlDarkClass } from "@/hooks/use-html-dark-class";
import { displayCell } from "@/components/dashboardComposer/integrationRunSheets";
import { useReadyTradeSheet, usesHistoricalTradeSheet } from "@/components/dashboardComposer/fullTradeSheet";
import { parseVisualNumber } from "@/lib/visualizations/visualTable";
import { useWorkspaceCanvas } from "@/components/dashboardComposer/workspaceCanvas";
import { bodyFontFamily, glideThemeFor } from "@/components/dashboardComposer/glideTheme";

const ROW_COUNT = 24;

/** Live-feed highlight — same purple fade as builder FRESH_ROW. */
const FRESH_ROW = { light: [139, 92, 246, 0.24], dark: [167, 139, 250, 0.3] };
const FRESH_ROW_MS = 1100;

const DEFAULT_COLUMNS = [
  { title: "A", width: 110 },
  { title: "B", width: 110 },
  { title: "C", width: 110 },
  { title: "D", width: 110 },
];

function columnsOf(block) {
  const list = Array.isArray(block?.columns) ? block.columns : [];
  const clean = list
    .map((column) => {
      const id = String(column?.id || column?.name || "").trim();
      return {
        ...(id ? { id } : {}),
        title: String(column?.title || "").trim() || " ",
        width: Number(column?.width) > 40 ? Number(column.width) : 110,
        ...(column?.type ? { type: column.type } : {}),
        ...(column?.exact ? { exact: true } : {}),
        ...(column?.scale ? { scale: column.scale } : {}),
        ...(column?.dateEpoch ? { dateEpoch: column.dateEpoch } : {}),
      };
    })
    .filter((column) => column.title);
  return clean.length ? clean : DEFAULT_COLUMNS;
}

function rowCountOf(cells) {
  let max = ROW_COUNT - 1;
  for (const key of Object.keys(cells || {})) {
    const row = Number(String(key).split(",")[1]);
    if (Number.isFinite(row)) max = Math.max(max, row);
  }
  return Math.max(ROW_COUNT, max + 8);
}

function emptySelection() {
  return {
    columns: CompactSelection.empty(),
    rows: CompactSelection.empty(),
  };
}

function freshRowTheme(level, dark) {
  const [r, g, b, peak] = FRESH_ROW[dark ? "dark" : "light"];
  return { bgCell: `rgba(${r}, ${g}, ${b}, ${(peak * level).toFixed(3)})` };
}

function recordRowKey(record, index) {
  if (!record || typeof record !== "object") return `idx:${index}`;
  const id =
    record.trade_id ||
    record.transaction_hash ||
    record.id ||
    record.proxy_wallet ||
    "";
  const stamp = record.observed_at || record.created_time || record.timestamp || "";
  const price = record.price ?? record.yes_price_dollars ?? record.yes_price ?? "";
  const size = record.size ?? record.count_fp ?? "";
  const outcome = record.outcome || record.taker_outcome_side || "";
  const key = [id, stamp, price, size, outcome].map((part) => String(part ?? "").trim()).filter(Boolean).join("|");
  return key || `idx:${index}`;
}

export default function DashboardSheetGridInner({ block, onChange, readOnly = false }) {
  const canvas = useWorkspaceCanvas();
  const dark = useHtmlDarkClass();
  const frameRef = useRef(null);
  const editorRef = useRef(null);
  const [gridSelection, setGridSelection] = useState(emptySelection);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [fontFamily] = useState(bodyFontFamily);
  const columns = useMemo(() => columnsOf(block), [block?.columns]);
  const theme = useMemo(() => glideThemeFor(dark, fontFamily), [dark, fontFamily]);
  const cells = block?.cells;
  const records = Array.isArray(block?.records) ? block.records : null;
  const storedSheet = useReadyTradeSheet(block?.id);
  const fullSheet = usesHistoricalTradeSheet(block) ? storedSheet : null;
  const rows = fullSheet
    ? fullSheet.rows.length
    : records?.length
      ? Math.max(ROW_COUNT, records.length + 8)
      : rowCountOf(cells);

  const seenKeysRef = useRef(null);
  const headKeyRef = useRef("");
  const lengthRef = useRef(0);
  const [freshKeys, setFreshKeys] = useState(() => new Set());
  const [freshLevel, setFreshLevel] = useState(0);
  /** Prepend shifts every row index — Glide caches by position, so damage a head window. */
  const [damageHead, setDamageHead] = useState(0);

  useEffect(() => {
    if (!records?.length) {
      seenKeysRef.current = null;
      headKeyRef.current = "";
      lengthRef.current = 0;
      return;
    }
    const nextKeys = new Set(records.map((record, index) => recordRowKey(record, index)));
    const headKey = recordRowKey(records[0], 0);
    const prior = seenKeysRef.current;
    const headChanged = Boolean(headKey) && headKey !== headKeyRef.current;
    const grew = records.length > lengthRef.current;
    headKeyRef.current = headKey;
    lengthRef.current = records.length;
    if (!prior) {
      seenKeysRef.current = nextKeys;
      return;
    }
    const arrived = [];
    for (const key of nextKeys) {
      if (!prior.has(key)) arrived.push(key);
    }
    seenKeysRef.current = nextKeys;
    if (headChanged || grew) setDamageHead((n) => n + 1);
    if (!arrived.length) return;
    setFreshKeys(new Set(arrived));
  }, [records]);

  useEffect(() => {
    if (!freshKeys.size) {
      setFreshLevel(0);
      return undefined;
    }
    const start = Date.now();
    setFreshLevel(1);
    const timer = window.setInterval(() => {
      const level = Math.max(0, 1 - (Date.now() - start) / FRESH_ROW_MS);
      setFreshLevel(level);
      if (!level) {
        window.clearInterval(timer);
        setFreshKeys(new Set());
      }
    }, 80);
    return () => window.clearInterval(timer);
  }, [freshKeys]);

  useEffect(() => {
    // Capture once — alert/fresh rows can land while the DataEditor unmounts or
    // before its imperative handle is ready (editorRef.current becomes null).
    const editor = editorRef.current;
    if (!editor || typeof editor.updateCells !== "function") return;
    if (!records?.length) return;
    if (!freshKeys.size && freshLevel === 0 && !damageHead) return;
    /** @type {Array<[number, number]>} */
    const cells = [];
    const damageRows = new Set();
    // Live prepend (Poly WS / Kalshi newest-first) shifts indices — refresh the visible head.
    if (damageHead) {
      for (let row = 0; row < Math.min(records.length, 120); row += 1) damageRows.add(row);
    }
    records.forEach((record, row) => {
      if (freshKeys.has(recordRowKey(record, row))) damageRows.add(row);
    });
    for (const row of damageRows) {
      for (let col = 0; col < columns.length; col += 1) cells.push([col, row]);
    }
    if (!cells.length) return;
    try {
      editor.updateCells(cells);
    } catch {
      /* Grid tore down mid-flash; ignore. */
    }
  }, [columns.length, damageHead, freshKeys, freshLevel, records]);

  useEffect(() => {
    const el = frameRef.current;
    if (!el) return undefined;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const width = Math.floor(rect.width);
      const height = Math.floor(rect.height);
      if (width <= 0 || height <= 0) return;
      setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const getCellContent = useCallback(
    ([col, row]) => {
      const column = columns[col];
      const value = fullSheet
        ? String(fullSheet.rows[row]?.[col] ?? "")
        : records
          ? displayCell(records[row]?.[column?.id], column)
          : String(cells?.[`${col},${row}`] ?? "");
      const fresh =
        freshLevel > 0 &&
        records &&
        records[row] &&
        freshKeys.has(recordRowKey(records[row], row));
      return {
        kind: GridCellKind.Text,
        data: value,
        displayData: value,
        allowOverlay: true,
        ...(fresh ? { themeOverride: freshRowTheme(freshLevel, dark) } : {}),
      };
    },
    [cells, columns, dark, freshKeys, freshLevel, fullSheet, records],
  );

  const onCellEdited = useCallback(
    ([col, row], newValue) => {
      if (newValue.kind !== GridCellKind.Text) return;
      const value = String(newValue.data ?? "");
      if (fullSheet) {
        const line = fullSheet.rows[row];
        if (line) line[col] = value;
        return;
      }
      if (records) {
        const column = columns[col];
        const id = String(column?.id || "").trim();
        if (!id) return;
        const next = records.slice();
        while (next.length <= row) next.push({});
        const record = { ...(next[row] || {}) };
        if (!value) delete record[id];
        else if (column?.type === "number") {
          const parsed = parseVisualNumber(value);
          record[id] = parsed == null ? value : parsed;
        } else if (column?.type === "boolean") record[id] = /^(yes|true)$/i.test(value);
        else record[id] = value;
        next[row] = record;
        onChange?.({ records: next });
        return;
      }
      const key = `${col},${row}`;
      const next = { ...cells };
      if (value) next[key] = value;
      else delete next[key];
      onChange?.({ cells: next });
    },
    [cells, columns, fullSheet, onChange, records],
  );

  const focusedRowRef = useRef("");
  useEffect(() => {
    const focus = canvas?.sheetRowFocus;
    if (!focus || focus.sheetId !== block?.id || !Number.isFinite(focus.row)) return;
    if (size.width <= 0) return;
    const token = `${focus.sheetId}:${focus.row}:${focus.nonce ?? ""}`;
    if (focusedRowRef.current === token) return;
    focusedRowRef.current = token;
    const row = focus.row;
    const width = Math.max(1, columns.length);
    setGridSelection({
      current: {
        cell: [0, row],
        range: { x: 0, y: row, width, height: 1 },
        rangeStack: [],
      },
      columns: CompactSelection.empty(),
      rows: CompactSelection.fromSingleSelection(row),
    });
    editorRef.current?.scrollTo(0, row, "both", 0, 0, { vAlign: "center" });
  }, [block?.id, canvas?.sheetRowFocus, columns.length, size.width]);

  const onColumnResize = useCallback(
    (_column, newSize, colIndex) => {
      onChange?.({
        columns: columns.map((column, index) =>
          index === colIndex ? { ...column, width: newSize } : column,
        ),
      });
    },
    [columns, onChange],
  );

  return (
    <div ref={frameRef} data-sheet-grid="" className="min-h-0 flex-1 overflow-hidden">
      {size.width > 0 && size.height > 0 ? (
        <DataEditor
          ref={editorRef}
          width={size.width}
          height={size.height}
          gridSelection={gridSelection}
          onGridSelectionChange={setGridSelection}
          initialSize={[size.width, size.height]}
          columns={columns}
          rows={rows}
          getCellContent={getCellContent}
          onCellEdited={readOnly ? undefined : onCellEdited}
          minColumnWidth={64}
          maxColumnWidth={1600}
          onColumnResize={onColumnResize}
          rowMarkers="number"
          headerHeight={32}
          rowHeight={28}
          theme={theme}
          smoothScrollX
          smoothScrollY
          getCellsForSelection
        />
      ) : null}
    </div>
  );
}
