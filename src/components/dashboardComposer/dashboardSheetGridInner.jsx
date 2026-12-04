"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CompactSelection, DataEditor, GridCellKind } from "@glideapps/glide-data-grid";
import { useHtmlDarkClass } from "@/hooks/use-html-dark-class";
import { displayCell } from "@/components/dashboardComposer/integrationRunSheets";
import { useReadyTradeSheet, usesHistoricalTradeSheet } from "@/components/dashboardComposer/fullTradeSheet";
import { parseVisualNumber } from "@/lib/visualizations/visualTable";
import { useWorkspaceCanvas } from "@/components/dashboardComposer/workspaceCanvas";
import { bodyFontFamily, glideThemeFor } from "@/components/dashboardComposer/glideTheme";
import { FormulaHeaderEditor } from "@/components/dashboardComposer/integrationFormulaEditor";
import { formulaSuggestions } from "@/lib/columnFormula";
import {
  CALCULATION_FORMULA_EXAMPLES,
  calculationCellReferences,
  evaluateCalculationCell,
  formulaReferenceText,
  formulaSheetsFromBlocks,
  isCalculationSheet,
} from "@/lib/calculationSheet";

const ROW_COUNT = 24;

/** Live-feed highlight — same purple fade as builder FRESH_ROW. */
const FRESH_ROW = { light: [139, 92, 246, 0.24], dark: [167, 139, 250, 0.3] };
const FRESH_ROW_MS = 1100;

const REF_THEME = {
  light: { bgCell: "#e8f4ff", bgCellMedium: "#e8f4ff" },
  dark: { bgCell: "#16324a", bgCellMedium: "#16324a" },
};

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
  const blurToken = useRef(0);
  const [gridSelection, setGridSelection] = useState(emptySelection);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [fontFamily] = useState(bodyFontFamily);
  const columns = useMemo(() => columnsOf(block), [block?.columns]);
  const theme = useMemo(() => glideThemeFor(dark, fontFamily), [dark, fontFamily]);
  const cells = block?.cells;
  const records = Array.isArray(block?.records) ? block.records : null;
  const calculation = isCalculationSheet(block);
  const formulaSession = canvas?.formulaSession;
  const editingHere =
    !!formulaSession && formulaSession.sheetId === block?.id && calculation && !readOnly;
  const pickMode = !!formulaSession && !readOnly;
  const storedSheet = useReadyTradeSheet(block?.id);
  const fullSheet = usesHistoricalTradeSheet(block) ? storedSheet : null;
  const rows = fullSheet
    ? fullSheet.rows.length
    : records?.length
      ? Math.max(ROW_COUNT, records.length + 8)
      : rowCountOf(cells);

  const tabSheets = useMemo(() => formulaSheetsFromBlocks(canvas?.blocks || []), [canvas?.blocks]);
  const formulaDraft = editingHere ? String(formulaSession?.text || "") : "";
  const formulaEval = useMemo(() => {
    if (!editingHere) return { error: "", references: [] };
    return evaluateCalculationCell(formulaDraft, {
      sheetId: block.id,
      columns,
      cells,
      sheets: tabSheets,
    });
  }, [block?.id, cells, columns, editingHere, formulaDraft, tabSheets]);

  const referenced = useMemo(() => {
    if (!pickMode || !formulaSession) return { columnIds: new Set(), cells: new Set() };
    const source =
      formulaSession.sheetId === block?.id
        ? formulaDraft
        : (() => {
            const owner = (canvas?.blocks || []).find((item) => item.id === formulaSession.sheetId);
            return owner?.cells?.[`${formulaSession.col},${formulaSession.row}`] || formulaSession.text || "";
          })();
    const refs = calculationCellReferences(source, {
      sheetId: formulaSession.sheetId,
      columns: formulaSession.sheetId === block?.id ? columns : columnsOf((canvas?.blocks || []).find((item) => item.id === formulaSession.sheetId)),
      cells:
        formulaSession.sheetId === block?.id
          ? { ...(cells || {}), [`${formulaSession.col},${formulaSession.row}`]: formulaDraft }
          : (canvas?.blocks || []).find((item) => item.id === formulaSession.sheetId)?.cells,
      sheets: tabSheets,
    });
    const columnIds = new Set();
    const cellKeys = new Set();
    for (const ref of refs) {
      if (ref.sheetId && ref.sheetId !== block?.id) continue;
      if (ref.column?.id) columnIds.add(ref.column.id);
      const colIndex = columns.findIndex((column) => column.id === ref.column?.id || column.title === ref.column?.title);
      if (colIndex >= 0 && ref.row != null) cellKeys.add(`${colIndex},${ref.row - 1}`);
    }
    return { columnIds, cells: cellKeys };
  }, [block?.id, canvas?.blocks, cells, columns, formulaDraft, formulaSession, pickMode, tabSheets]);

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
    const damageCells = [];
    const damageRows = new Set();
    // Live prepend (Poly WS / Kalshi newest-first) shifts indices — refresh the visible head.
    if (damageHead) {
      for (let row = 0; row < Math.min(records.length, 120); row += 1) damageRows.add(row);
    }
    records.forEach((record, row) => {
      if (freshKeys.has(recordRowKey(record, row))) damageRows.add(row);
    });
    for (const row of damageRows) {
      for (let col = 0; col < columns.length; col += 1) damageCells.push([col, row]);
    }
    if (!damageCells.length) return;
    try {
      editor.updateCells(damageCells);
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

  useEffect(() => {
    if (!editingHere) return undefined;
    const onKey = (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      canvas?.endFormulaEdit?.(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canvas, editingHere]);

  const sheetTitle = useMemo(() => {
    const match = tabSheets.find((sheet) => sheet.id === block?.id);
    return match?.title || block?.title || "Data sheet";
  }, [block?.id, block?.title, tabSheets]);

  const getCellContent = useCallback(
    ([col, row]) => {
      const column = columns[col];
      const rawStored = fullSheet
        ? String(fullSheet.rows[row]?.[col] ?? "")
        : records
          ? displayCell(records[row]?.[column?.id], column)
          : String(cells?.[`${col},${row}`] ?? "");
      const editingCell = editingHere && formulaSession?.col === col && formulaSession?.row === row;
      let value = rawStored;
      let themeOverride;
      if (calculation && !fullSheet && !records) {
        if (editingCell) {
          value = formulaDraft;
          themeOverride = { bgCell: dark ? "#0d99ff33" : "#d7ebff" };
        } else if (String(rawStored).trim().startsWith("=")) {
          const evaluated = evaluateCalculationCell(rawStored, {
            sheetId: block.id,
            columns,
            cells,
            sheets: tabSheets,
          });
          value = evaluated.error ? rawStored : evaluated.display;
          if (evaluated.error) themeOverride = { bgCell: dark ? "#3f1d1d" : "#fee2e2" };
        }
      }
      if (!themeOverride && referenced.cells.has(`${col},${row}`)) {
        themeOverride = REF_THEME[dark ? "dark" : "light"];
      } else if (!themeOverride && column?.id && referenced.columnIds.has(column.id) && !calculation) {
        themeOverride = REF_THEME[dark ? "dark" : "light"];
      }
      const fresh =
        freshLevel > 0 &&
        records &&
        records[row] &&
        freshKeys.has(recordRowKey(records[row], row));
      return {
        kind: GridCellKind.Text,
        data: value,
        displayData: value,
        allowOverlay: !pickMode && !readOnly,
        readonly: !!(pickMode || readOnly || (calculation && String(rawStored).trim().startsWith("=") && !editingCell)),
        ...(themeOverride
          ? { themeOverride }
          : fresh
            ? { themeOverride: freshRowTheme(freshLevel, dark) }
            : {}),
      };
    },
    [
      block?.id,
      calculation,
      cells,
      columns,
      dark,
      editingHere,
      formulaDraft,
      formulaSession?.col,
      formulaSession?.row,
      freshKeys,
      freshLevel,
      fullSheet,
      pickMode,
      readOnly,
      records,
      referenced.cells,
      referenced.columnIds,
      tabSheets,
    ],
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
      if (calculation && value.trim().startsWith("=")) {
        canvas?.beginFormulaEdit?.({ sheetId: block.id, col, row, text: value });
      }
    },
    [block?.id, calculation, canvas, cells, columns, fullSheet, onChange, records],
  );

  const acceptPick = useCallback(
    (colIndex, rowIndex) => {
      if (!pickMode || !formulaSession) return false;
      const column = columns[colIndex];
      if (!column) return false;
      blurToken.current += 1;
      const sameSheet = formulaSession.sheetId === block?.id;
      if (sameSheet && calculation && Number.isInteger(rowIndex) && formulaSession.col === colIndex && formulaSession.row === rowIndex) {
        return true;
      }
      const snippet = formulaReferenceText({
        column,
        row: rowIndex == null ? null : rowIndex + 1,
        sheetTitle,
        sameSheet,
      });
      if (!snippet) return false;
      if (!String(formulaSession.text || "").trim().startsWith("=")) {
        canvas?.updateFormulaDraft?.(`=${snippet}`, 1 + snippet.length);
      } else {
        canvas?.insertFormulaReference?.(snippet);
      }
      return true;
    },
    [block?.id, calculation, canvas, columns, formulaSession, pickMode, sheetTitle],
  );

  const onHeaderClicked = useCallback(
    (colIndex) => {
      if (pickMode) {
        acceptPick(colIndex, null);
        return;
      }
      if (calculation && !readOnly) {
        const title = window.prompt("Column name", columns[colIndex]?.title || "");
        if (title == null) return;
        const nextTitle = String(title).trim() || columns[colIndex]?.title || " ";
        onChange?.({
          columns: columns.map((column, index) => (index === colIndex ? { ...column, title: nextTitle } : column)),
        });
      }
    },
    [acceptPick, calculation, columns, onChange, pickMode, readOnly],
  );

  const onCellClicked = useCallback(
    ([col, row]) => {
      if (pickMode) {
        acceptPick(col, row);
        return;
      }
      if (!calculation || readOnly) return;
      const stored = String(cells?.[`${col},${row}`] ?? "");
      if (stored.trim().startsWith("=")) {
        canvas?.beginFormulaEdit?.({ sheetId: block.id, col, row, text: stored });
      }
    },
    [acceptPick, block?.id, calculation, canvas, cells, pickMode, readOnly],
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

  const suggestions = useMemo(
    () => (editingHere ? formulaSuggestions(formulaDraft, formulaSession?.caret) : []),
    [editingHere, formulaDraft, formulaSession?.caret],
  );

  const formulaEditor = editingHere
    ? {
        bar: true,
        value: formulaDraft,
        error: formulaEval.error,
        examples: CALCULATION_FORMULA_EXAMPLES,
        suggestions,
        focusToken: formulaSession?.focusToken || 0,
        onChange: (text) => canvas?.updateFormulaDraft?.(text, formulaSession?.caret),
        onFocus: () => {
          blurToken.current += 1;
        },
        onBlur: () => {
          // Stay active while point-and-clicking other sheets; Enter commits.
          const token = blurToken.current;
          window.setTimeout(() => {
            if (blurToken.current !== token) return;
            if (!canvas?.formulaSession || canvas.formulaSession.sheetId !== block.id) return;
            canvas.beginFormulaEdit?.({
              sheetId: block.id,
              col: formulaSession.col,
              row: formulaSession.row,
              text: canvas.formulaSession.text,
              originalText: canvas.formulaSession.originalText,
              caret: canvas.formulaSession.caret,
            });
          }, 180);
        },
        onCaret: (caret) => canvas?.updateFormulaDraft?.(formulaDraft, caret),
        onPickSuggestion: (item) => {
          const next = `${formulaDraft.slice(0, item.from)}${item.name}(${formulaDraft.slice(item.to)}`;
          canvas?.updateFormulaDraft?.(next, item.from + item.name.length + 1);
        },
        onCommit: () => canvas?.endFormulaEdit?.(true),
        placeholder: "= SUM(Size WHERE Outcome = B1)",
      }
    : null;

  const gridHeight = formulaEditor ? Math.max(0, size.height - 52) : size.height;

  return (
    <div ref={frameRef} data-sheet-grid="" className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      {formulaEditor ? (
        <div
          className="z-20 shrink-0 border-b border-border/70 px-2 py-2"
          onMouseDown={(event) => {
            // Keep the formula editor active while picking refs on other sheets.
            if (event.target instanceof Element && event.target.closest("input")) return;
            event.preventDefault();
            blurToken.current += 1;
          }}
        >
          <FormulaHeaderEditor {...formulaEditor} />
        </div>
      ) : null}
      {size.width > 0 && gridHeight > 0 ? (
        <DataEditor
          ref={editorRef}
          width={size.width}
          height={gridHeight}
          gridSelection={gridSelection}
          onGridSelectionChange={setGridSelection}
          initialSize={[size.width, gridHeight]}
          columns={columns}
          rows={rows}
          getCellContent={getCellContent}
          onCellEdited={readOnly || pickMode ? undefined : onCellEdited}
          onHeaderClicked={onHeaderClicked}
          onCellClicked={onCellClicked}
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
