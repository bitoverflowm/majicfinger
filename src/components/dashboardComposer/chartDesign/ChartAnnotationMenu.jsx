"use client";

import { useMemo, useState } from "react";
import { annotationsFromDraft, readChartAnnotations } from "@/lib/chartAnnotations";
import { cn } from "@/lib/utils";

const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0d99ff]";
const MUTED = "text-[11px] leading-4 text-[#526174] dark:text-[#A7B4C4]";
const INPUT = "h-8 w-full min-w-0 rounded-lg border border-[#D6DEE7] bg-white px-2 text-[12px] text-[#17212E] outline-none focus-visible:border-[#0d99ff] dark:border-[#2B3746] dark:bg-[#161310] dark:text-[#E6EDF5]";

function sheetKey(sheet) {
  return `${sheet?.tabId || ""}:${sheet?.id || ""}`;
}

function showValue(value) {
  const raw = String(value ?? "").trim();
  if (/^\d{13}$/.test(raw)) {
    const date = new Date(Number(raw));
    if (!Number.isNaN(date.getTime())) return date.toLocaleString();
  }
  if (/^\d{4}-\d{2}-\d{2}T/.test(raw)) {
    const date = new Date(raw);
    if (!Number.isNaN(date.getTime())) return date.toLocaleString();
  }
  return raw;
}

function guessXColumn(sheet) {
  const columns = sheet?.columns || [];
  const hit = columns.findIndex((column) => /date|time|day|created|published|timestamp/i.test(column.title || column.id || ""));
  return hit >= 0 ? hit : 0;
}

export default function ChartAnnotationMenu({ design, onChange, sheets = [], selection }) {
  const annotations = readChartAnnotations(design);
  const selectedId = String(selection?.selected?.id || "");
  const [sourceKey, setSourceKey] = useState(() => {
    const match = (sheets || []).find((sheet) => String(sheet.id) === selectedId);
    return match ? sheetKey(match) : sheetKey(sheets[0]);
  });
  const sheet = (sheets || []).find((item) => sheetKey(item) === sourceKey) || sheets[0] || null;
  const [mode, setMode] = useState("rows");
  const [rows, setRows] = useState(() => (
    String(sheet?.id || "") === selectedId && Array.isArray(selection?.rows) ? selection.rows : []
  ));
  const [columns, setColumns] = useState([]);
  const [cells, setCells] = useState([]);
  const [xColumn, setXColumn] = useState(() => guessXColumn(sheet));
  const [xValues, setXValues] = useState([]);

  const xChoices = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const line of sheet?.rows || []) {
      const value = String(line?.[xColumn] ?? "").trim();
      if (!value || seen.has(value)) continue;
      seen.add(value);
      out.push(value);
    }
    return out.slice(0, 80);
  }, [sheet, xColumn]);

  const toggle = (list, value) => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
  const cellKey = (row, column) => `${row}:${column}`;
  const selectedCells = new Set(cells.map((cell) => cellKey(cell.row, cell.column)));

  const add = () => {
    if (!design || !sheet) return;
    const next = annotationsFromDraft({ mode, rows, columns, cells, xColumn, xValues }, sheet);
    if (!next.length) return;
    onChange({
      ...design,
      options: { ...(design.options || {}), annotations: [...annotations, ...next].slice(0, 40) },
    });
    setRows([]);
    setColumns([]);
    setCells([]);
    setXValues([]);
  };

  const remove = (id) => {
    onChange({
      ...design,
      options: { ...(design.options || {}), annotations: annotations.filter((item) => item.id !== id) },
    });
  };

  return (
    <div
      data-chart-annotations-menu=""
      className="mt-2 rounded-xl border border-[#e4ddd4] bg-white p-3 dark:border-[#2c2824] dark:bg-[#161310]"
    >
      <p className={cn(MUTED, "mb-2")}>Add annotations to the current chart. Each one uses a data source and an x-axis value.</p>
      {!design ? (
        <p className={MUTED}>Choose a chart first, then add annotations.</p>
      ) : !sheets.length ? (
        <p className={MUTED}>Pull data first. The sheet appears in the left panel.</p>
      ) : (
        <div className="flex flex-col gap-2">
          <label className="text-[12px] text-[#526174] dark:text-[#A7B4C4]">
            Data source
            <select
              data-chart-annotation-source=""
              className={cn(INPUT, "mt-1")}
              value={sheet ? sheetKey(sheet) : ""}
              onChange={(event) => {
                setSourceKey(event.target.value);
                const next = sheets.find((item) => sheetKey(item) === event.target.value);
                setXColumn(guessXColumn(next));
                setRows([]);
                setColumns([]);
                setCells([]);
                setXValues([]);
              }}
            >
              {sheets.map((item) => (
                <option key={sheetKey(item)} value={sheetKey(item)}>{item.title}</option>
              ))}
            </select>
          </label>

          <div className="flex gap-1" role="tablist" aria-label="Annotation selection">
            {["rows", "cells", "columns"].map((item) => (
              <button
                key={item}
                type="button"
                data-chart-annotation-mode={item}
                aria-pressed={mode === item}
                onClick={() => setMode(item)}
                className={cn(
                  "rounded-md border px-2 py-1 text-[11px] capitalize",
                  FOCUS,
                  mode === item ? "border-[#0d99ff] bg-[#0d99ff]/10 text-[#0d99ff]" : "border-[#e4ddd4] dark:border-[#2c2824]",
                )}
              >
                {item}
              </button>
            ))}
          </div>

          <label className="text-[12px] text-[#526174] dark:text-[#A7B4C4]">
            X axis value
            <select
              data-chart-annotation-x-column=""
              className={cn(INPUT, "mt-1")}
              value={String(xColumn)}
              onChange={(event) => setXColumn(Number(event.target.value))}
            >
              {(sheet?.columns || []).map((column, index) => (
                <option key={column.id || index} value={index}>{column.title}</option>
              ))}
            </select>
          </label>

          {mode === "rows" ? (
            <div data-chart-annotation-rows="" className="max-h-36 overflow-y-auto rounded-lg border border-[#e4ddd4] dark:border-[#2c2824]">
              {(sheet?.rows || []).slice(0, 400).map((line, index) => (
                <label key={index} className="flex cursor-pointer items-center gap-2 px-2 py-1 text-[11px]">
                  <input
                    type="checkbox"
                    data-chart-annotation-row={index}
                    data-chart-annotation-row-x={String(line?.[xColumn] ?? "")}
                    checked={rows.includes(index)}
                    onChange={() => setRows((current) => toggle(current, index))}
                  />
                  <span className="truncate">{index + 1}. {showValue(line?.[xColumn]) || "Row"}</span>
                </label>
              ))}
            </div>
          ) : null}

          {mode === "columns" ? (
            <div className="flex flex-col gap-2">
              <div data-chart-annotation-columns="" className="max-h-28 overflow-y-auto rounded-lg border border-[#e4ddd4] dark:border-[#2c2824]">
                {(sheet?.columns || []).map((column, index) => (
                  <label key={column.id || index} className="flex cursor-pointer items-center gap-2 px-2 py-1 text-[11px]">
                    <input
                      type="checkbox"
                      checked={columns.includes(index)}
                      onChange={() => setColumns((current) => toggle(current, index))}
                    />
                    <span className="truncate">{column.title}</span>
                  </label>
                ))}
              </div>
              <div className="max-h-28 overflow-y-auto rounded-lg border border-[#e4ddd4] dark:border-[#2c2824]">
                {xChoices.map((value) => (
                  <label key={value} className="flex cursor-pointer items-center gap-2 px-2 py-1 text-[11px]">
                    <input
                      type="checkbox"
                      data-chart-annotation-x-value={value}
                      checked={xValues.includes(value)}
                      onChange={() => setXValues((current) => toggle(current, value))}
                    />
                    <span className="truncate">{showValue(value)}</span>
                  </label>
                ))}
              </div>
            </div>
          ) : null}

          {mode === "cells" ? (
            <div data-chart-annotation-cells="" className="max-h-36 overflow-auto rounded-lg border border-[#e4ddd4] dark:border-[#2c2824]">
              {(sheet?.rows || []).slice(0, 12).map((line, row) => (
                <div key={row} className="flex gap-1 px-1 py-0.5">
                  {(sheet?.columns || []).slice(0, 4).map((column, col) => {
                    const key = cellKey(row, col);
                    const on = selectedCells.has(key);
                    return (
                      <button
                        key={key}
                        type="button"
                        data-chart-annotation-cell={key}
                        aria-pressed={on}
                        onClick={() => setCells((current) => (
                          current.some((cell) => cell.row === row && cell.column === col)
                            ? current.filter((cell) => !(cell.row === row && cell.column === col))
                            : [...current, { row, column: col }]
                        ))}
                        className={cn("max-w-[72px] truncate rounded border px-1 py-0.5 text-[10px]", on ? "border-[#0d99ff] bg-[#0d99ff]/10" : "border-transparent")}
                      >
                        {String(line?.[col] ?? "").trim() || column.title}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          ) : null}

          <button
            type="button"
            data-chart-annotation-add=""
            onClick={add}
            className={cn("h-8 rounded-lg bg-[#0d99ff] text-[12px] font-medium text-white", FOCUS)}
          >
            Add annotations
          </button>
        </div>
      )}

      {annotations.length ? (
        <ul data-chart-annotation-list="" className="mt-3 flex flex-col gap-1">
          {annotations.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-2 text-[11px]">
              <span className="min-w-0 truncate">{item.label} · {showValue(item.x)}</span>
              <button type="button" className={cn("shrink-0 text-[#526174] hover:underline dark:text-[#A7B4C4]", FOCUS)} onClick={() => remove(item.id)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
