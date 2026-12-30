"use client";

import { useMemo, useState } from "react";
import { annotationsFromDraft } from "@/lib/chartAnnotations";
import { annotationValues } from "@/lib/chartOverlays";
import { annotationAnchor, unambiguousPrimarySeries } from "@/lib/chartSeriesBinding";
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

function Choice({ pressed, onClick, children, ...props }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "rounded-md border px-2 py-1 text-[11px]",
        FOCUS,
        pressed ? "border-[#0d99ff] bg-[#0d99ff]/10 text-[#0d99ff]" : "border-[#e4ddd4] dark:border-[#2c2824]",
      )}
      {...props}
    >
      {children}
    </button>
  );
}

const STATUS = {
  missing: "Series missing",
  ambiguous: "Choose a series",
  "needs-selection": "Choose a series",
  "out-of-range": "Outside the visible range",
  gap: "No value on this series",
};

export default function ChartAnnotationMenu({ overlay, onChange, sheets = [], selection, series = [], model = null }) {
  const annotations = overlay?.items || [];
  const selectedId = String(selection?.selected?.id || "");
  const [sourceKey, setSourceKey] = useState(() => {
    const match = (sheets || []).find((sheet) => String(sheet.id) === selectedId)
      || (sheets || []).find((sheet) => String(sheet.id) === String(overlay?.sourceId || ""));
    return match ? sheetKey(match) : sheetKey(sheets[0]);
  });
  const sheet = (sheets || []).find((item) => sheetKey(item) === sourceKey) || sheets[0] || null;
  const [mode, setMode] = useState("rows");
  const [rows, setRows] = useState(() => (
    String(sheet?.id || "") === selectedId && Array.isArray(selection?.rows) ? selection.rows : []
  ));
  const [columns, setColumns] = useState(() => overlay?.columns || []);
  const [cells, setCells] = useState([]);
  const [xColumn, setXColumn] = useState(() => (Number.isInteger(overlay?.xColumn) ? overlay.xColumn : guessXColumn(sheet)));
  const [xValues, setXValues] = useState([]);
  const primary = unambiguousPrimarySeries(series);
  const [seriesId, setSeriesId] = useState(() => overlay?.seriesId || "");
  const [seriesChosen, setSeriesChosen] = useState(() => !!overlay?.seriesId);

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
  const patch = (next) => onChange({ ...overlay, ...next });

  const boundSeriesId = (seriesId && series.some((item) => item.id === seriesId) ? seriesId : "")
    || (!seriesChosen && primary ? primary.id : "");
  const add = () => {
    if (!sheet || !boundSeriesId) return;
    const next = annotationsFromDraft({ mode, rows, columns, cells, xColumn, xValues, seriesId: boundSeriesId }, sheet);
    if (!next.length) return;
    const legendColumns = overlay.legendColumns?.length ? overlay.legendColumns : columns;
    patch({
      sourceId: String(sheet.id || ""),
      ...(sheet.tabId ? { sourceTabId: String(sheet.tabId) } : {}),
      xColumn,
      columns,
      legendColumns,
      seriesId: boundSeriesId,
      items: [...annotations, ...next].slice(0, 40),
    });
    setRows([]);
    setCells([]);
    setXValues([]);
  };

  const remove = (id) => patch({ items: annotations.filter((item) => item.id !== id) });

  return (
    <div data-chart-annotations-menu="" className="flex flex-col gap-2">
      <p className={MUTED}>Markers sit on the price line. Choose the marker, the columns, and how each annotation is placed.</p>
      {!sheets.length ? (
        <p className={MUTED}>Pull data first. The sheet appears in the left panel.</p>
      ) : (
        <>
          <label className="text-[12px] text-[#526174] dark:text-[#A7B4C4]">
            Series
            <select
              data-chart-annotation-series=""
              className={cn(INPUT, "mt-1")}
              value={boundSeriesId}
              onChange={(event) => {
                const next = event.target.value;
                setSeriesId(next);
                setSeriesChosen(!!next);
                patch({ seriesId: next });
              }}
            >
              <option value="">Choose a series</option>
              {series.map((item) => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </select>
          </label>
          {!boundSeriesId && series.length > 1 ? (
            <p className={MUTED}>Choose the series these markers sit on. A saved annotation is not attached to another series automatically.</p>
          ) : null}
          {annotations.some((item) => !item.seriesId) && boundSeriesId ? (
            <button
              type="button"
              data-chart-annotation-bind-series=""
              className={cn("self-start text-[11px] text-[#0d99ff]", FOCUS)}
              onClick={() => patch({
                seriesId: boundSeriesId,
                items: annotations.map((item) => (item.seriesId ? item : { ...item, seriesId: boundSeriesId })),
              })}
            >
              Attach unbound annotations to this series
            </button>
          ) : null}

          <div>
            <p className="mb-1 text-[12px] text-[#526174] dark:text-[#A7B4C4]">Marker</p>
            <div className="flex gap-1">
              <Choice pressed={overlay.marker !== "letter"} data-chart-annotation-marker="avatar" onClick={() => patch({ marker: "avatar" })}>Avatar</Choice>
              <Choice pressed={overlay.marker === "letter"} data-chart-annotation-marker="letter" onClick={() => patch({ marker: "letter" })}>First letter</Choice>
            </div>
          </div>

          <div>
            <p className="mb-1 text-[12px] text-[#526174] dark:text-[#A7B4C4]">Placement</p>
            <div className="flex gap-1">
              <Choice pressed={overlay.placement !== "drag"} data-chart-annotation-placement="align" onClick={() => patch({ placement: "align" })}>X-axis alignment</Choice>
              <Choice pressed={overlay.placement === "drag"} data-chart-annotation-placement="drag" onClick={() => patch({ placement: "drag" })}>Drag and drop</Choice>
            </div>
            {overlay.placement === "drag" ? <p className={cn(MUTED, "mt-1")}>Drag a marker along the chart. It stays on the price line.</p> : null}
          </div>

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

          <div>
            <p className="mb-1 text-[12px] text-[#526174] dark:text-[#A7B4C4]">Columns</p>
            <div data-chart-annotation-columns="" className="max-h-28 overflow-y-auto rounded-lg border border-[#e4ddd4] dark:border-[#2c2824]">
              {(sheet?.columns || []).map((column, index) => (
                <label key={column.id || index} className="flex cursor-pointer items-center gap-2 px-2 py-1 text-[11px]">
                  <input
                    type="checkbox"
                    data-chart-annotation-column={index}
                    checked={columns.includes(index)}
                    onChange={() => {
                      const next = toggle(columns, index);
                      setColumns(next);
                      patch({ columns: next, legendColumns: overlay.legendColumns?.length ? overlay.legendColumns : next });
                    }}
                  />
                  <span className="truncate">{column.title}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex gap-1" role="tablist" aria-label="Annotation selection">
            {["rows", "cells", "columns"].map((item) => (
              <Choice key={item} pressed={mode === item} data-chart-annotation-mode={item} onClick={() => setMode(item)}>
                {item}
              </Choice>
            ))}
          </div>

          <label className="text-[12px] text-[#526174] dark:text-[#A7B4C4]">
            X axis value
            <select
              data-chart-annotation-x-column=""
              className={cn(INPUT, "mt-1")}
              value={String(xColumn)}
              onChange={(event) => {
                const next = Number(event.target.value);
                setXColumn(next);
                patch({ xColumn: next });
              }}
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
            disabled={!boundSeriesId}
            className={cn("h-8 rounded-lg bg-[#0d99ff] text-[12px] font-medium text-white disabled:opacity-40", FOCUS)}
          >
            Add annotations
          </button>

          <label className="flex items-center justify-between gap-2 text-[12px] text-[#526174] dark:text-[#A7B4C4]">
            Show legend
            <input
              type="checkbox"
              data-chart-annotation-legend-toggle=""
              checked={overlay.legend !== false}
              onChange={(event) => patch({ legend: event.target.checked })}
            />
          </label>

          {overlay.legend !== false ? (
            <div>
              <p className="mb-1 text-[12px] text-[#526174] dark:text-[#A7B4C4]">Legend values</p>
              <div data-chart-annotation-legend-columns="" className="max-h-28 overflow-y-auto rounded-lg border border-[#e4ddd4] dark:border-[#2c2824]">
                {(sheet?.columns || []).map((column, index) => (
                  <label key={column.id || index} className="flex cursor-pointer items-center gap-2 px-2 py-1 text-[11px]">
                    <input
                      type="checkbox"
                      data-chart-annotation-legend-column={index}
                      checked={(overlay.legendColumns || []).includes(index)}
                      onChange={() => patch({ legendColumns: toggle(overlay.legendColumns || [], index) })}
                    />
                    <span className="truncate">{column.title}</span>
                  </label>
                ))}
              </div>
            </div>
          ) : null}
        </>
      )}

      {annotations.length ? (
        <ul data-chart-annotation-list="" className="flex flex-col gap-1">
          {annotations.map((item) => {
            const shown = annotationValues(item, overlay.legendColumns?.length ? overlay.legendColumns : overlay.columns);
            const anchor = model ? annotationAnchor(item, model) : null;
            const status = anchor && !anchor.matched ? STATUS[anchor.status] : "";
            return (
              <li key={item.id} className="flex items-center justify-between gap-2 text-[11px]" data-chart-annotation-status={anchor?.matched ? "matched" : anchor?.status || ""}>
                <span className="min-w-0 truncate">{shown.map((entry) => entry.value).join(" · ") || item.label} · {showValue(item.x)}{status ? ` · ${status}` : ""}</span>
                <button type="button" className={cn("shrink-0 text-[#526174] hover:underline dark:text-[#A7B4C4]", FOCUS)} onClick={() => remove(item.id)}>
                  Remove
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
