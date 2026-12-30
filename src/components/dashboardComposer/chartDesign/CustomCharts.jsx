"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { layoutHolderTiles } from "@/lib/visualizations/holderTreemap";
import { aggregate, chartPalette, formatChartValue } from "@/lib/chartDesign";
import { hasIndex } from "./chartModel";
import { HoverTooltip, useSize } from "./shared";
import { textCss } from "./chartLabelFormat";

function HeatTiles({ tiles, model, width, height, maxWeight, maxHeat, total }) {
  const o = model.options;
  const palette = chartPalette(o);
  const layout = useMemo(() => layoutHolderTiles(tiles.named, tiles.rest, width, height), [tiles, width, height]);
  const groups = tiles.groups || [];

  return layout.map((tile, i) => {
    let strength = maxWeight ? Math.sqrt(Math.max(0, tile.weight) / maxWeight) : 0;
    let base = palette[0];
    if (o.heatMode === "change" || o.heatMode === "score") {
      const v = tile.heat ?? 0;
      strength = maxHeat ? Math.sqrt(Math.min(1, Math.abs(v) / maxHeat)) : 0;
      base = v >= 0 ? palette[0] : palette[1];
    } else if (o.heatMode === "group") {
      strength = 0.8;
      base = palette[Math.max(0, groups.indexOf(tile.group)) % palette.length];
    }
    const weight = Math.round((22 + strength * 78) * o.intensity);
    const background = tile.rest
      ? "color-mix(in srgb, var(--chart-design-muted) 22%, var(--chart-design-surface))"
      : `color-mix(in srgb, ${base} ${weight}%, var(--chart-design-surface))`;
    const gap = o.tileGap;
    const w = Math.max(0, tile.w - gap);
    const h = Math.max(0, tile.h - gap);
    return (
      <div
        key={`${tile.name}-${i}`}
        data-heat-tile={tile.id}
        className="absolute overflow-hidden px-1.5 py-1 text-[11px] leading-4"
        style={{
          left: tile.x + gap / 2,
          top: tile.y + gap / 2,
          width: w,
          height: h,
          borderRadius: o.tileRadius,
          background,
          color: !tile.rest && weight > 58 ? "#fff" : "inherit",
          transition: o.animation ? `background-color ${o.animationDuration}ms` : undefined,
        }}
      >
        {o.labels && w > 36 && h > 20 ? <div className="break-words font-medium" data-chart-text="chartLabel" style={model.textFormats?.chartLabel ? textCss(model.textFormats.chartLabel) : undefined}>{tile.name}</div> : null}
        {o.labels && o.tileValue !== "none" && w > 36 && h > 36 ? (
          <div className="break-words tabular-nums opacity-85" data-chart-text="chartLabel" style={model.textFormats?.chartLabel ? textCss(model.textFormats.chartLabel) : undefined}>
            {o.tileValue === "percent"
              ? `${total ? ((tile.weight / total) * 100).toFixed(1) : 0}%`
              : formatChartValue(tile.weight, o)}
          </div>
        ) : null}
      </div>
    );
  });
}

function GroupedHeatmap({ tiles, model }) {
  const [ref, size] = useSize();
  return (
    <div ref={ref} className="relative h-full min-h-0 w-full">
      {size.width > 0 && size.height > 0 ? <HeatTiles tiles={tiles} model={model} width={size.width} height={size.height} {...tiles.scale} /> : null}
    </div>
  );
}

function Heatmap({ model }) {
  const { options: o, mapping: m, rows } = model;
  const palette = chartPalette(o);
  const [ref, size] = useSize();

  const data = useMemo(() => {
    const grouped = new Map();
    rows.forEach((r, i) => {
      const name = model.labelOf(r);
      const group = hasIndex(m.group) ? String(r.cells[m.group] ?? "") : "";
      const key = JSON.stringify([group, name]);
      const weight = model.valueOf(r, m.y);
      if (weight == null || weight <= 0) return;
      const heat = hasIndex(m.heat) ? model.valueOf(r, m.heat) : null;
      if (!grouped.has(key)) grouped.set(key, { id: String(i), name, group, weight: 0, heat: null, rows: [] });
      const tile = grouped.get(key);
      tile.weight += weight;
      if (heat != null) tile.heat = (tile.heat ?? 0) + heat;
      tile.rows.push(r);
    });
    const all = [...grouped.values()].sort((a, b) => b.weight - a.weight);
    const total = all.reduce((sum, t) => sum + t.weight, 0);
    const area = size.width * size.height;
    const named = [];
    const rest = [];
    all.forEach((t, i) => {
      if (i >= o.maxTiles || (o.foldSmall && area > 0 && (t.weight / total) * area < 32 * 32 && all.length > 1)) rest.push(t);
      else named.push(t);
    });
    const restTile = rest.length ? {
      id: "rest",
      rest: true,
      name: `${rest.length} more`,
      weight: rest.reduce((sum, t) => sum + t.weight, 0),
      rows: rest.flatMap((t) => t.rows),
    } : null;
    const groups = [...new Set(all.map((t) => t.group))];
    const scale = {
      maxWeight: Math.max(0, ...all.map((t) => t.weight)),
      maxHeat: Math.max(0, ...all.map((t) => Math.abs(t.heat ?? 0))),
      total,
    };
    return { all, named, rest: restTile, groups, scale };
  }, [model, m, o, rows, size.width, size.height]);

  if (!data.all.length) {
    return <div className="flex h-full items-center justify-center text-[12px]" data-chart-message="">Select a column with positive values to size the heatmap tiles.</div>;
  }

  const probe = (event) => {
    const el = event.target.closest?.("[data-heat-tile]");
    if (!el) return null;
    const id = el.getAttribute("data-heat-tile");
    const tile = id === "rest" ? data.rest : data.all.find((t) => t.id === id);
    if (!tile) return null;
    const items = [{ label: model.titleOf(m.y), value: tile.weight, color: palette[0] }];
    if (hasIndex(m.heat) && tile.heat != null) items.push({ label: model.titleOf(m.heat), value: tile.heat, color: palette[1] });
    if (hasIndex(m.group) && !tile.rest) items.push({ label: model.titleOf(m.group), value: tile.group, formatted: tile.group, color: palette[2] });
    return { title: tile.name, items, rows: tile.rows, totalBase: data.scale.total };
  };

  const grouped = hasIndex(m.group);
  const groupTiles = grouped ? layoutHolderTiles(
    data.groups.map((g) => ({
      group: g,
      weight: data.all.filter((t) => t.group === g).reduce((sum, t) => sum + t.weight, 0),
    })),
    null,
    size.width,
    size.height,
  ) : [];

  return (
    <div className="flex h-full min-h-0 flex-col">
      <HoverTooltip model={model} onProbe={probe} className="min-h-0 flex-1">
        <div ref={ref} className="absolute inset-0">
          {size.width > 0 && size.height > 0 ? (
            grouped ? groupTiles.map((g) => {
              const list = data.all.filter((t) => t.group === g.group);
              return (
                <div key={g.group} className="absolute flex flex-col overflow-hidden p-0.5" style={{ left: g.x, top: g.y, width: g.w, height: g.h }}>
                  <div className="shrink-0 break-words px-1 text-[11px] font-medium">{g.group || "(Empty)"}</div>
                  <div className="min-h-0 flex-1">
                    <GroupedHeatmap model={model} tiles={{ named: list, rest: null, groups: data.groups, scale: data.scale }} />
                  </div>
                </div>
              );
            }) : <HeatTiles tiles={data} model={model} width={size.width} height={size.height} {...data.scale} />
          ) : null}
        </div>
      </HoverTooltip>
      {o.legend ? (
        <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 pt-2 text-[11px] text-[#526174] dark:text-[#A7B4C4]">
          {o.heatMode === "group" ? data.groups.map((g, i) => (
            <span key={g} className="flex items-center gap-1"><span className="size-2 rounded-sm" style={{ background: palette[i % palette.length] }} />{g || "(Empty)"}</span>
          )) : (
            <>
              <span>{o.heatMode === "size" ? "Smaller" : "Negative"}</span>
              <span
                className="h-2 w-32 rounded-full"
                style={{
                  background: o.heatMode === "size"
                    ? `linear-gradient(to right, color-mix(in srgb, ${palette[0]} 22%, var(--chart-design-surface)), ${palette[0]})`
                    : `linear-gradient(to right, ${palette[1]}, var(--chart-design-surface), ${palette[0]})`,
                }}
              />
              <span>{o.heatMode === "size" ? "Larger" : "Positive"}</span>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

function pathFor(points, curve) {
  if (!points.length) return "";
  if (points.length === 1) return `M${points[0].x},${points[0].y}`;
  let d = `M${points[0].x},${points[0].y}`;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    if (curve === "linear") d += `L${b.x},${b.y}`;
    else if (curve === "step") {
      const mid = (a.x + b.x) / 2;
      d += `H${mid}V${b.y}H${b.x}`;
    } else {
      const mid = (a.x + b.x) / 2;
      d += `C${mid},${a.y} ${mid},${b.y} ${b.x},${b.y}`;
    }
  }
  return d;
}

function AnimatedStats({ model, animate }) {
  const { options: o, mapping: m, rows } = model;
  const palette = chartPalette(o);
  const color = palette[0];
  const [progress, setProgress] = useState(animate ? 0 : 1);
  const points = useMemo(() => rows.flatMap((r) => {
    const v = model.valueOf(r, m.y);
    return v == null ? [] : [{ value: v, label: model.labelOf(r), row: r }];
  }), [model, rows, m.y]);

  useEffect(() => {
    if (!animate) {
      setProgress(1);
      return undefined;
    }
    let frame = 0;
    let start = 0;
    const duration = Math.max(1, o.animationDuration);
    const tick = (now) => {
      if (!start) start = now;
      const elapsed = now - start - o.animationDelay;
      if (elapsed < 0) {
        frame = requestAnimationFrame(tick);
        return;
      }
      const p = Math.min(1, elapsed / duration);
      setProgress(1 - Math.pow(1 - p, 3));
      if (p < 1) frame = requestAnimationFrame(tick);
      else if (o.loop) {
        start = now;
        setProgress(0);
        frame = requestAnimationFrame(tick);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [animate, o.animationDuration, o.animationDelay, o.loop, points]);

  if (!points.length) return null;
  const values = points.map((p) => p.value);
  const first = values[0];
  const last = values[values.length - 1];
  let headline = last;
  if (o.statDisplay === "change") headline = first ? ((last - first) / Math.abs(first)) * 100 : 0;
  else if (o.statDisplay === "sum") headline = aggregate(values, "sum");
  else if (o.statDisplay === "average") headline = aggregate(values, "average");

  const shown = headline * progress;
  const headlineText = o.statDisplay === "change"
    ? `${shown > 0 ? "+" : ""}${shown.toFixed(o.decimals === "auto" ? 1 : Number(o.decimals))}%`
    : formatChartValue(shown, o);

  const W = 653;
  const H = 465;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const coords = points.map((p, i) => ({
    x: points.length === 1 ? W / 2 : (i / (points.length - 1)) * W,
    y: 420 - ((p.value - min) / span) * 250,
  }));
  const line = pathFor(coords, o.curve);
  const area = `${line}L${coords[coords.length - 1].x},${H}L${coords[0].x},${H}Z`;

  const probe = (event) => {
    const svg = event.currentTarget.querySelector("svg");
    if (!svg) return null;
    const box = svg.getBoundingClientRect();
    // The SVG preserves its aspect ratio; account for letterboxing.
    const scale = Math.min(box.width / W, box.height / H);
    const offset = (box.width - W * scale) / 2;
    const x = (event.clientX - box.left - offset) / (scale || 1);
    const index = Math.max(0, Math.min(points.length - 1, Math.round((x / W) * (points.length - 1))));
    const p = points[index];
    return { title: p.label, items: [{ label: model.titleOf(m.y), value: p.value, color }], rows: [p.row] };
  };

  return (
    <HoverTooltip model={model} onProbe={probe} className="h-full w-full overflow-hidden rounded-xl border border-[#e4ddd4] dark:border-[#2c2824]">
      <div
        className="absolute inset-0"
        style={o.grid ? {
          backgroundImage: "linear-gradient(var(--chart-design-grid) 1px, transparent 1px), linear-gradient(90deg, var(--chart-design-grid) 1px, transparent 1px)",
          backgroundSize: "24px 24px",
          backgroundPosition: "-1px -1px",
        } : undefined}
      />
      <div className="pointer-events-none absolute left-4 top-4 z-10">
        <div className="whitespace-pre-wrap break-words text-[13px] font-medium" data-chart-text="label" style={model.textFormats?.label ? textCss(model.textFormats.label) : undefined}>{o.label || model.titleOf(m.y)}</div>
        <div className="font-semibold tabular-nums" style={{ fontSize: o.statSize, color }}>{headlineText}</div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid meet" role="img" aria-label={`${o.label || model.titleOf(m.y)} animated statistics`}>
        <motion.path
          d={area}
          fill={color}
          fillOpacity={o.fillOpacity}
          initial={{ opacity: animate ? 0 : 1 }}
          animate={{ opacity: 1 }}
          transition={{ duration: animate ? o.animationDuration / 1000 : 0, delay: animate ? o.animationDelay / 1000 : 0, repeat: animate && o.loop ? Infinity : 0 }}
        />
        <motion.path
          d={line}
          fill="none"
          stroke={color}
          strokeWidth={o.strokeWidth}
          vectorEffect="non-scaling-stroke"
          initial={{ pathLength: animate ? 0 : 1 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: animate ? o.animationDuration / 1000 : 0, repeat: animate && o.loop ? Infinity : 0 }}
        />
      </svg>
    </HoverTooltip>
  );
}

export default function CustomCharts({ model, animate }) {
  return model.def.id === "heatmap" ? <Heatmap model={model} /> : <AnimatedStats model={model} animate={animate} />;
}
