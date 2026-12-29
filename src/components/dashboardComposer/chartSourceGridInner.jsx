"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DataEditor, GridCellKind } from "@glideapps/glide-data-grid";
import { useHtmlDarkClass } from "@/hooks/use-html-dark-class";
import { bodyFontFamily, glideThemeFor } from "@/components/dashboardComposer/glideTheme";
import { ChartHeaderRename, useChartHeaderClicks } from "@/components/dashboardComposer/chartGridHeaderRename";

export default function ChartSourceGridInner({ sheet, columns: selectedColumns, rows: selectedRows, onToggleColumn, onToggleRow, onRenameColumn }) {
  const dark = useHtmlDarkClass();
  const ref = useRef(null);
  const gridRef = useRef(null);
  const { renaming, setRenaming, onHeaderClicked, onHeaderDoubleClick } = useChartHeaderClicks(onToggleColumn, !!onRenameColumn, selectedColumns);
  const [width, setWidth] = useState(0);
  const [columnWidths, setColumnWidths] = useState({});
  useEffect(() => {
    setColumnWidths({});
  }, [sheet.id]);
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
  const count = sheet.columns.length;
  const colWidth = Math.max(76, Math.floor((width - 36) / Math.max(1, Math.min(count, 3))));
  const columns = sheet.columns.map((column, index) => ({
    id: `${index}-${column.id}`,
    title: column.title,
    width: columnWidths[index] ?? colWidth,
    ...(selectedColumns.includes(index)
      ? { themeOverride: { bgHeader: dark ? "#24382f" : "#e3efe8", textHeader: dark ? "#9ee0c4" : "#0f7a58" } }
      : {}),
  }));
  const height = 28 + Math.max(1, Math.min(sheet.rows.length, 5)) * 26 + 12;
  return (
    <div
      ref={ref}
      className="relative overflow-hidden rounded-lg border border-[#D6DEE7] dark:border-[#2B3746]"
      data-chart-source-grid=""
      data-chart-selected-columns={selectedColumns.join(",")}
      onDoubleClick={onHeaderDoubleClick}
    >
      {width > 0 && count > 0 ? (
        <DataEditor
          ref={gridRef}
          width={width - 2}
          height={height}
          columns={columns}
          rows={Math.max(1, sheet.rows.length)}
          getCellContent={([col, row]) => {
            const value = sheet.rows[row]?.[col] ?? "";
            const highlighted = selectedColumns.includes(col) || selectedRows.includes(row);
            return {
              kind: GridCellKind.Text,
              data: value,
              displayData: value,
              allowOverlay: false,
              readonly: true,
              ...(highlighted ? { themeOverride: { bgCell: dark ? "#1b2b24" : "#edf5f0" } } : {}),
            };
          }}
          onHeaderClicked={onHeaderClicked}
          onColumnResize={(_column, newSize, colIndex) => {
            const next = Math.max(48, Math.round(newSize));
            setColumnWidths((prev) => (prev[colIndex] === next ? prev : { ...prev, [colIndex]: next }));
          }}
          minColumnWidth={48}
          maxColumnWidth={480}
          rowMarkers="number"
          onCellClicked={([, row]) => {
            if (row < sheet.rows.length) onToggleRow(row);
          }}
          headerHeight={28}
          rowHeight={26}
          theme={theme}
          smoothScrollX
          smoothScrollY
        />
      ) : null}
      {renaming >= 0 ? (
        <ChartHeaderRename
          gridRef={gridRef}
          hostRef={ref}
          columns={sheet.columns}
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
