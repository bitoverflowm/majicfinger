"use client";

import { Liveline } from "liveline";
import { chartPalette, parseDate } from "@/lib/chartDesign";
import { chartSeriesId } from "@/lib/chartSeriesBinding";
import { useHtmlDarkClass } from "@/hooks/use-html-dark-class";

const LIVE_WINDOWS = [
  { label: "1m", secs: 60 },
  { label: "5m", secs: 300 },
  { label: "15m", secs: 900 },
  { label: "1h", secs: 3600 },
  { label: "6h", secs: 21600 },
  { label: "1d", secs: 86400 },
];

function pointTime(raw, index) {
  if (raw == null || raw === "") return index;
  const numeric = Number(raw);
  if (Number.isFinite(numeric) && numeric > 1e9) return (numeric > 1e12 ? numeric : numeric * 1000) / 1000;
  const parsed = Date.parse(String(raw));
  if (Number.isFinite(parsed)) return parsed / 1000;
  const date = parseDate(raw);
  if (date != null) return date / 1000;
  return index;
}

function formatValue(value) {
  if (!Number.isFinite(value)) return "—";
  const digits = Math.abs(value) < 1 ? 4 : Math.abs(value) < 100 ? 2 : 2;
  return value.toLocaleString("en", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** Liveline opens on the shortest window that still includes the plotted points. */
function windowsFor(series) {
  const times = series.flatMap((item) => item.data.map((point) => point.time)).filter((time) => Number.isFinite(time));
  if (!times.length) return LIVE_WINDOWS;
  const oldest = Math.min(...times);
  const newest = Math.max(...times);
  const span = Math.max(60, Math.ceil(Math.max(Date.now() / 1000, newest) - oldest) + 15);
  const covering = LIVE_WINDOWS.find((item) => item.secs >= span) || { label: "All", secs: span };
  return [covering, ...LIVE_WINDOWS.filter((item) => item.secs !== covering.secs)];
}

/** Liveline for one or more numeric columns. Each mapped line is its own series. */
export default function ChartLiveline({ model }) {
  const dark = useHtmlDarkClass();
  const palette = chartPalette(model.options);
  const yIndexes = Array.isArray(model.mapping?.y)
    ? model.mapping.y
    : Number.isInteger(model.mapping?.y)
      ? [model.mapping.y]
      : [];
  const series = yIndexes.map((index, seriesIndex) => {
    const data = [];
    (model.rows || []).forEach((row, rowIndex) => {
      const value = model.valueOf(row, index);
      if (value == null || !Number.isFinite(value)) return;
      const raw = Number.isInteger(model.mapping?.x) ? row.cells?.[model.mapping.x] : rowIndex;
      data.push({ time: pointTime(raw, rowIndex), value });
    });
    data.sort((a, b) => a.time - b.time);
    return {
      id: chartSeriesId(index),
      label: model.titleOf(index) || `Line ${seriesIndex + 1}`,
      color: palette[seriesIndex % palette.length] || "#3b82f6",
      data,
      value: data[data.length - 1]?.value ?? 0,
    };
  }).filter((item) => item.data.length);
  const primary = series[0];
  const live = !model.sample;
  const windows = windowsFor(series);

  return (
    <div data-chart-liveline="" className="flex h-full min-h-[280px] min-w-0 flex-1 flex-col px-1 pb-2">
      <Liveline
        data={primary?.data || []}
        value={primary?.value ?? 0}
        series={series.length > 1 ? series : undefined}
        theme={dark ? "dark" : "light"}
        color={primary?.color || "#3b82f6"}
        momentum={live}
        showValue
        valueMomentumColor
        windows={windows}
        window={windows[0]?.secs || 60}
        windowStyle="rounded"
        exaggerate={live}
        scrub
        badge={model.options?.livelineBadge !== false}
        fill={model.options?.livelineFill !== false}
        badgeVariant="default"
        loading={!series.length}
        paused={!live}
        emptyText={live ? "Waiting for the live feed" : "No points to chart"}
        formatValue={formatValue}
        className="min-h-0 min-w-0 flex-1 basis-0"
        style={{ backgroundColor: "transparent", height: "100%", minHeight: 240 }}
      />
    </div>
  );
}
