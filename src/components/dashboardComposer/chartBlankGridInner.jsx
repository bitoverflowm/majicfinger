"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DataEditor, GridCellKind } from "@glideapps/glide-data-grid";
import { useHtmlDarkClass } from "@/hooks/use-html-dark-class";
import { bodyFontFamily, glideThemeFor } from "@/components/dashboardComposer/glideTheme";
import { ChartHeaderRename, useChartHeaderClicks } from "@/components/dashboardComposer/chartGridHeaderRename";

const MIN_ROWS = 8;

export default function ChartBlankGridInner({
  block,
  columns: selectedColumns,
  rows: selectedRows,
  onCells,
  onToggleColumn,
  onToggleRow,
  onRenameColumn,
}) {
  const dark = useHtmlDarkClass();
  const ref = useRef(null);
  const gridRef = useRef(null);
  const { renaming, setRenaming, onHeaderClicked, onHeaderDoubleClick } = useChartHeaderClicks(onToggleColumn, !!onRenameColumn, selectedColumns);
  const [width, setWidth] = useState(0);
  const [columnWidths, setColumnWidths] = useState({});
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const apply = () => setWidth(Math.floor(el.clientWidth));
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // Glide lazy-loads the overlay editor. Until that textarea is focused, later
  // keys still hit the canvas and replace the character that opened the cell.
  useEffect(() => {
    const root = ref.current;
    if (!root) return undefined;
    let queued = "";
    let waiting = false;
    let frame = 0;
    const editor = () => document.querySelector("#portal textarea.gdg-input");
    const setEditorValue = (input, value) => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")?.set;
      setter?.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.focus();
      input.setSelectionRange(value.length, value.length);
    };
    const flush = () => {
      const input = editor();
      if (!input) return false;
      if (queued) {
        setEditorValue(input, `${input.value}${queued}`);
        queued = "";
      } else if (document.activeElement !== input) {
        input.focus();
      }
      if (document.activeElement !== input) return false;
      waiting = false;
      return true;
    };
    const waitForEditor = () => {
      const started = Date.now();
      const tick = () => {
        frame = 0;
        if (flush()) return;
        if (Date.now() - started < 2000) frame = window.requestAnimationFrame(tick);
        else {
          queued = "";
          waiting = false;
        }
      };
      if (!frame) frame = window.requestAnimationFrame(tick);
    };
    const onKeyDown = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key.length !== 1 || event.key < " " || event.key > "~") return;
      const input = editor();
      if (input && (event.target === input || document.activeElement === input)) return;
      if (!(event.target instanceof HTMLCanvasElement) || !root.contains(event.target)) return;
      if (waiting) {
        event.preventDefault();
        event.stopPropagation();
        queued += event.key;
        waitForEditor();
        return;
      }
      waiting = true;
      waitForEditor();
    };
    root.addEventListener("keydown", onKeyDown, true);
    return () => {
      root.removeEventListener("keydown", onKeyDown, true);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);
  const theme = useMemo(() => {
    const base = glideThemeFor(dark, bodyFontFamily());
    return {
      ...base,
      baseFontStyle: "12px",
      headerFontStyle: "600 11px",
      bgCell: dark ? "#0B0A09" : "#FFFFFF",
      bgHeader: dark ? "#1c1916" : "#f7f4ef",
      textDark: dark ? "#E6EDF5" : "#17212E",
      textHeader: dark ? "#E6EDF5" : "#17212E",
    };
  }, [dark]);
  const sheetColumns = Array.isArray(block?.columns) ? block.columns : [];
  const cells = block?.cells && typeof block.cells === "object" ? block.cells : {};
  const usedRows = Object.keys(cells).reduce((max, key) => {
    const row = Number(String(key).split(",")[1]);
    return Number.isInteger(row) ? Math.max(max, row + 1) : max;
  }, 0);
  const rowCount = Math.max(MIN_ROWS, usedRows + 1, Number(block?.rowCount) || 0);
  const count = sheetColumns.length;
  const colWidth = Math.max(76, Math.floor((width - 36) / Math.max(1, Math.min(count, 3))));
  const columns = sheetColumns.map((column, index) => ({
    id: `${index}-${column.id}`,
    title: column.title,
    width: columnWidths[index] ?? colWidth,
    ...(selectedColumns.includes(index)
      ? { themeOverride: { bgHeader: dark ? "#24382f" : "#e3efe8", textHeader: dark ? "#9ee0c4" : "#0f7a58" } }
      : {}),
  }));
  const height = 28 + Math.min(rowCount, 8) * 26 + 12;
  const writeCells = (edits) => {
    const next = { ...cells };
    let rows = rowCount;
    for (const edit of edits) {
      const [col, row] = edit.location || [];
      if (!Number.isInteger(col) || !Number.isInteger(row)) continue;
      const key = `${col},${row}`;
      const text = String(edit.value ?? "");
      if (text) next[key] = text;
      else delete next[key];
      rows = Math.max(rows, row + 1);
    }
    onCells?.(next, rows);
  };
  return (
    <div
      ref={ref}
      className="relative overflow-hidden rounded-lg border border-[#D6DEE7] dark:border-[#2B3746]"
      data-chart-source-grid=""
      data-chart-blank-grid=""
      data-chart-selected-columns={selectedColumns.join(",")}
      onDoubleClick={onHeaderDoubleClick}
    >
      {width > 0 && count > 0 ? (
        <DataEditor
          ref={gridRef}
          width={width - 2}
          height={height}
          columns={columns}
          rows={rowCount}
          getCellContent={([col, row]) => {
            const value = cells[`${col},${row}`] ?? "";
            const highlighted = selectedColumns.includes(col) || selectedRows.includes(row);
            return {
              kind: GridCellKind.Text,
              data: value,
              displayData: value,
              allowOverlay: true,
              readonly: false,
              ...(highlighted ? { themeOverride: { bgCell: dark ? "#1b2b24" : "#edf5f0" } } : {}),
            };
          }}
          onCellEdited={([col, row], cell) => writeCells([{ location: [col, row], value: cell?.data }])}
          onCellsEdited={(edits) => {
            writeCells((edits || []).map((edit) => ({ location: edit.location, value: edit.value?.data })));
            return true;
          }}
          onHeaderClicked={onHeaderClicked}
          onColumnResize={(_column, newSize, colIndex) => {
            const next = Math.max(48, Math.round(newSize));
            setColumnWidths((prev) => (prev[colIndex] === next ? prev : { ...prev, [colIndex]: next }));
          }}
          minColumnWidth={48}
          maxColumnWidth={480}
          rowMarkers="number"
          onCellClicked={([col, row]) => {
            if (col === -1) onToggleRow?.(row);
          }}
          headerHeight={28}
          rowHeight={26}
          theme={theme}
          smoothScrollX
          smoothScrollY
          getCellsForSelection
        />
      ) : null}
      {renaming >= 0 ? (
        <ChartHeaderRename
          gridRef={gridRef}
          hostRef={ref}
          columns={sheetColumns}
          index={renaming}
          dark={dark}
          onCommit={(title) => {
            onRenameColumn?.(renaming, title);
            setRenaming(-1);
          }}
          onCancel={() => setRenaming(-1)}
        />
      ) : null}
    </div>
  );
}
