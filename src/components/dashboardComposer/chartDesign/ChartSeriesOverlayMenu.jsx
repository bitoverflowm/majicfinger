"use client";

import { cn } from "@/lib/utils";

const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0d99ff]";
const MUTED = "text-[11px] leading-4 text-[#526174] dark:text-[#A7B4C4]";
const INPUT = "h-8 w-full min-w-0 rounded-lg border border-[#D6DEE7] bg-white px-2 text-[12px] text-[#17212E] outline-none focus-visible:border-[#0d99ff] dark:border-[#2B3746] dark:bg-[#161310] dark:text-[#E6EDF5]";

export default function ChartSeriesOverlayMenu({ overlay, onChange, sheet }) {
  const columns = sheet?.columns || [];
  return (
    <div data-chart-series-overlay={overlay.kind} className="flex flex-col gap-2">
      <p className={MUTED}>
        This {overlay.kind} uses the chart x axis and its own value column.
      </p>
      <label className="text-[12px] text-[#526174] dark:text-[#A7B4C4]">
        Value column
        <select
          data-chart-overlay-y=""
          className={cn(INPUT, "mt-1")}
          value={Number.isInteger(overlay.y) ? String(overlay.y) : ""}
          onChange={(event) => onChange({ ...overlay, y: Number(event.target.value) })}
        >
          <option value="">Choose a column</option>
          {columns.map((column, index) => (
            <option key={column.id || index} value={index}>{column.title}</option>
          ))}
        </select>
      </label>
      {!columns.length ? <p className={MUTED}>Select the chart sheet on the left first.</p> : null}
      <button
        type="button"
        data-chart-overlay-remove=""
        onClick={() => onChange(null)}
        className={cn("self-start text-[11px] text-[#526174] hover:underline dark:text-[#A7B4C4]", FOCUS)}
      >
        Remove overlay
      </button>
    </div>
  );
}
