"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DataEditor, GridCellKind } from "@glideapps/glide-data-grid";
import { useHtmlDarkClass } from "@/hooks/use-html-dark-class";
import { bodyFontFamily, glideThemeFor } from "@/components/dashboardComposer/glideTheme";

const MIN_ROWS = 8;

export default function ChartBlankGridInner({
  block,
  columns: selectedColumns,
  rows: selectedRows,
  onCells,
  onToggleColumn,
  onToggleRow,
}) {
  const dark = useHtmlDarkClass();
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const apply = () => setWidth(Math.floor(el.clientWidth));
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(el);
    return () => observer.disconnect();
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
    width: colWidth,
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
      className="overflow-hidden rounded-lg border border-[#D6DEE7] dark:border-[#2B3746]"
      data-chart-source-grid=""
      data-chart-blank-grid=""
    >
      {width > 0 && count > 0 ? (
        <DataEditor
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
          onHeaderClicked={(index) => onToggleColumn?.(index)}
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
    </div>
  );
}
