"use client";

import { useEffect, useId, useMemo, useState } from "react";
import {
  Area, AreaChart, Bar, BarChart, Brush, CartesianGrid, Cell, ComposedChart, Label, LabelList, Line, LineChart,
  Pie, PieChart, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, RadialBar,
  RadialBarChart, ReferenceLine, Sector, Tooltip, XAxis, YAxis,
} from "recharts";
import { ChartContainer } from "@/components/ui/chart";
import { aggregate, chartPalette, formatChartValue, parseDate } from "@/lib/chartDesign";
import { chartOverlaySeriesId, chartSeriesClass, chartSeriesId } from "@/lib/chartSeriesBinding";
import { hasIndex } from "./chartModel";
import { ChartLegendList, TooltipCard, tooltipPositionStyle } from "./shared";
import { svgTextProps } from "./chartLabelFormat";

function labelFill(model, index, fallback) {
  const color = model.textFormats?.chartLabel?.color || model.labelFormat?.color;
  if (color) return color;
  if (model.activeLabelIndex === index) return "#0d99ff";
  return fallback;
}

function formatAxisTick(value, model) {
  const raw = String(value ?? "");
  const time = parseDate(raw, model?.xColumn?.title || "");
  if (time == null) return raw;
  return new Date(time).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function chartText(model, role, extra = {}) {
  const format = model.textFormats?.[role] || (role === "chartLabel" ? model.labelFormat : null) || { fontSize: 12, fontWeight: "400", fontStyle: "normal", fontFamily: "sans", underline: false };
  return {
    "data-chart-text": role,
    ...svgTextProps(format),
    ...extra,
    style: { cursor: model.onChartText || model.onLabelFormat ? "pointer" : undefined, ...(extra.style || {}) },
    onDoubleClick: role === "chartLabel"
      ? undefined
      : model.onChartText
        ? (event) => model.onChartText(event, role)
        : undefined,
  };
}

const SURFACE = "var(--chart-design-surface)";
const AXIS = "var(--chart-design-muted)";

function prepare(model) {
  const { mapping: m, rows, def, options: o } = model;
  const ys = Array.isArray(m.y) ? m.y : hasIndex(m.y) ? [m.y] : [];
  let series = ys.map((index) => {
    const id = chartSeriesId(index);
    return { key: id, id, label: model.titleOf(index), index };
  });
  let data;

  if (hasIndex(m.group) && ["area", "bar", "line"].includes(def.id) && ys.length) {
    const groups = [...new Set(rows.map((r) => String(r.cells[m.group] ?? "")))].slice(0, 12);
    series = [];
    for (const g of groups) {
      for (const y of ys) {
        const id = chartSeriesId(y, g);
        series.push({ key: id, id, label: ys.length > 1 ? `${g} · ${model.titleOf(y)}` : g || "(Empty)", index: y, group: g });
      }
    }
    const byX = new Map();
    for (const r of rows) {
      const label = model.labelOf(r);
      if (!byX.has(label)) byX.set(label, { label, rows: [] });
      byX.get(label).rows.push(r);
    }
    data = [...byX.values()].map(({ label, rows: list }) => {
      const item = { label, rows: list };
      for (const s of series) {
        const matching = list.filter((r) => String(r.cells[m.group] ?? "") === s.group);
        const values = matching.map((r) => model.valueOf(r, s.index)).filter((v) => v != null);
        item[s.key] = values.length
          ? aggregate(values, o.aggregation && o.aggregation !== "none" ? o.aggregation : "sum")
          : null;
      }
      return item;
    });
  } else {
    data = rows.map((r) => {
      const item = { label: model.labelOf(r), rows: [r] };
      for (const s of series) item[s.key] = model.valueOf(r, s.index);
      return item;
    });
  }
  return { data, series };
}

function unwrap(payload) {
  let p = payload;
  for (let i = 0; i < 3 && p && !p.rows && p.payload; i += 1) p = p.payload;
  return p || {};
}

export default function PrimitiveCharts({ model, animate }) {
  const { def, options: o } = model;
  const type = def.id;
  const uid = useId().replace(/:/g, "");
  const [active, setActive] = useState(null);
  const palette = chartPalette(o);
  const { data, series } = useMemo(() => prepare(model), [model]);
  const [visibleRange, setVisibleRange] = useState(null);
  useEffect(() => { setVisibleRange(null); }, [data.length, model?.options?.brush]);
  const fmt = (v) => formatChartValue(v, o);
  const colorAt = (i) => palette[i % palette.length];
  const animation = {
    isAnimationActive: animate,
    animationDuration: o.animationDuration,
  };
  const dash = o.strokeStyle === "dashed" ? "6 4" : o.strokeStyle === "dotted" ? "2 3" : undefined;
  const categorical = ["pie", "radial"].includes(type);
  const positive = categorical ? data.filter((d) => series.some((s) => Number(d[s.key]) > 0)) : data;

  const totals = series.map((s) => positive.reduce((sum, d) => sum + Math.max(0, Number(d[s.key]) || 0), 0));
  const first = series[0];

  const legendItems = categorical
    ? (o.stackedRadial || o.nested
        ? series.map((s, i) => ({ label: s.label, color: colorAt(i) }))
        : positive.map((d, i) => ({ label: d.label, color: colorAt(i) })))
    : series.map((s, i) => ({ label: s.label, color: colorAt(i) }));

  const config = Object.fromEntries(series.map((s, i) => [s.key, { label: s.label, color: colorAt(i) }]));

  const renderTooltip = ({ active: shown, payload, label }) => {
    if (!shown || !payload?.length || !o.tooltip) return null;
    const d = unwrap(payload[0].payload);
    let items;
    let title = d.label ?? label;
    let base = null;
    if (categorical) {
      items = payload.map((p, i) => {
        const item = unwrap(p.payload);
        const byRef = positive.indexOf(item);
        const sliceLabel = item?.label ?? p.name ?? d.label;
        const idx = byRef >= 0 ? byRef : positive.findIndex((row) => row.label === sliceLabel);
        const si = Math.max(0, series.findIndex((s) => s.key === p.dataKey));
        const sliceColor = idx >= 0 ? colorAt(idx) : (p.color || p.fill || p.payload?.fill || colorAt(i));
        return {
          label: o.stackedRadial ? series[si]?.label : series[si]?.label || p.name,
          value: p.value,
          color: o.stackedRadial || o.nested ? colorAt(si) : sliceColor,
        };
      });
      const si = Math.max(0, series.findIndex((s) => s.key === payload[0].dataKey));
      base = totals[si];
      if (o.stackedRadial) {
        title = series.map((s) => s.label).length ? "Total" : title;
        base = totals.reduce((a, b) => a + b, 0);
      }
    } else {
      items = payload
        .filter((p) => series.some((s) => s.key === p.dataKey))
        .map((p) => {
          const si = series.findIndex((s) => s.key === p.dataKey);
          return { label: series[si].label, value: d[p.dataKey] ?? p.value, color: colorAt(si) };
        });
      base = items.reduce((sum, item) => sum + (Number(item.value) || 0), 0);
    }
    return <TooltipCard model={model} title={title} items={items} rows={d.rows || []} totalBase={base} />;
  };

  const horizontal = type === "bar" && o.orientation === "horizontal";
  let cursor;
  if (o.tooltipCursor === "none") cursor = false;
  else if (o.tooltipCursor === "fill") cursor = { fill: palette[0], fillOpacity: 0.1 };
  else if (o.tooltipCursor === "line") cursor = { stroke: palette[0], strokeDasharray: "3 3" };
  else if (type === "bar") cursor = { fill: palette[0], fillOpacity: 0.1 };
  else if (["pie", "radial"].includes(type)) cursor = false;
  else cursor = { stroke: AXIS, strokeDasharray: "3 3", strokeOpacity: 0.6 };

  const fixed = tooltipPositionStyle(o);
  const tooltip = o.tooltip ? (
    <Tooltip
      key="tooltip"
      content={renderTooltip}
      cursor={cursor}
      isAnimationActive={false}
      wrapperStyle={{ zIndex: 30, outline: "none" }}
      {...(fixed ? {
        position: {
          x: fixed.left ?? Math.max(0, (model.width || 600) - 230),
          y: fixed.top ?? Math.max(0, (model.height || 400) - 150),
        },
      } : {})}
    />
  ) : null;

  const defs = (
    <defs key="defs">
      {palette.map((c, i) => (
        <linearGradient key={i} id={`${uid}-g${i}`} x1="0" y1="0" x2={horizontal ? "1" : "0"} y2={horizontal ? "0" : "1"}>
          <stop offset="5%" stopColor={c} stopOpacity={0.9} />
          <stop offset="95%" stopColor={c} stopOpacity={0.1} />
        </linearGradient>
      ))}
      <filter id={`${uid}-glow`} x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="4" result="blur" />
        <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
      </filter>
    </defs>
  );
  const glow = o.glow ? `url(#${uid}-glow)` : undefined;
  const fillFor = (i) => (o.fill === "gradient" ? `url(#${uid}-g${i % palette.length})` : colorAt(i));

  let chart;
  if (["area", "bar", "line"].includes(type)) {
    const seriesOverlays = (model.overlays || []).filter((overlay) => overlay.kind !== "annotation" && Number.isInteger(overlay.y));
    const composed = seriesOverlays.length > 0 && !horizontal;
    const Chart = composed ? ComposedChart : type === "area" ? AreaChart : type === "bar" ? BarChart : LineChart;
    const tick = { fill: AXIS, ...chartText(model, "axis") };
    const numericX = o.xScale === "number" && model.xColumn?.type === "number";
    const baseData = numericX ? data.map((d) => ({ ...d, numericLabel: Number(d.label) })) : data;
    const chartData = seriesOverlays.length
      ? baseData.map((item) => {
        const next = { ...item };
        for (const overlay of seriesOverlays) {
          const row = item.rows?.[0];
          next[chartOverlaySeriesId(overlay.id)] = row ? model.valueOf(row, overlay.y) : null;
        }
        return next;
      })
      : baseData;

    const domain = [
      o.yMin !== "" && o.yMin != null ? o.yMin : o.yScale === "log" ? "auto" : o.yAuto ? "auto" : (min) => Math.min(0, min),
      o.yMax !== "" && o.yMax != null ? o.yMax : o.yAuto ? "auto" : (max) => Math.max(0, max),
    ];
    const axisLabel = (value, position, role) => value
      ? { value, position, fill: AXIS, ...chartText(model, role), offset: position === "insideLeft" || position === "insideRight" ? 0 : -2 }
      : undefined;

    const categoryProps = {
      dataKey: numericX ? "numericLabel" : "label",
      type: numericX ? "number" : "category",
      hide: !o.showX,
      reversed: o.xReversed,
      axisLine: o.xLine,
      tickLine: o.xTicks,
      tick,
      label: axisLabel(o.xLabel, horizontal ? "insideLeft" : "insideBottom", "xLabel"),
    };
    const valueProps = {
      type: "number",
      hide: !o.showY,
      reversed: o.yReversed,
      axisLine: false,
      tickLine: false,
      tick,
      tickCount: o.yTicks,
      allowDecimals: o.allowDecimals,
      scale: o.yScale,
      domain: o.stacking === "expand" ? [0, 1] : domain,
      tickFormatter: (v) => (o.stacking === "expand" ? `${Math.round(v * 100)}%` : fmt(v)),
      allowDataOverflow: o.yMin !== "" || o.yMax !== "",
      label: axisLabel(o.yLabel, horizontal ? "insideBottom" : "insideTop", "yLabel"),
    };

    const labelText = (value, index) => {
      if (value == null) return "";
      const name = data[index]?.label ?? "";
      if (o.labelContent === "name") return name;
      if (o.labelContent === "both") return `${name}: ${fmt(value)}`;
      return fmt(value);
    };

    let reference = null;
    if (o.reference && o.reference !== "none") {
      if (o.reference === "zero") reference = 0;
      else if (o.reference === "custom") reference = o.referenceValue === "" ? null : Number(o.referenceValue);
      else if (first) reference = aggregate(data.map((d) => d[first.key]), "average");
    }

    const marks = series.map((s, i) => {
      const c = colorAt(i);
      const labels = o.labels ? (
        <LabelList
          dataKey={s.key}
          position={o.labelPosition}
          content={(props) => {
            const { x, y, width = 0, height = 0, value, index } = props;
            if (value == null || !Number.isFinite(Number(x)) || !Number.isFinite(Number(y))) return null;
            let tx = Number(x) + Number(width) / 2;
            let ty = Number(y) - 6;
            let anchor = "middle";
            if (o.labelPosition === "inside" || o.labelPosition === "center") ty = Number(y) + Number(height) / 2 + 4;
            else if (o.labelPosition === "insideLeft" || o.labelPosition === "left") {
              tx = o.labelPosition === "left" ? Number(x) - 5 : Number(x) + 6;
              ty = Number(y) + Number(height) / 2 + 4;
              anchor = o.labelPosition === "left" ? "end" : "start";
            } else if (o.labelPosition === "right") {
              tx = Number(x) + Number(width) + 5;
              ty = Number(y) + Number(height) / 2 + 4;
              anchor = "start";
            } else if (o.labelPosition === "bottom") ty = Number(y) + Number(height) + 14;
            if (type === "bar" && horizontal && o.labelPosition === "top") {
              tx = Number(x) + Number(width) + 5;
              ty = Number(y) + Number(height) / 2 + 4;
              anchor = "start";
            }
            return <text x={tx} y={ty} textAnchor={anchor} {...chartText(model, "chartLabel")} fill={labelFill(model, index, o.labelPosition === "insideLeft" ? "#fff" : "currentColor")} onDoubleClick={model.onLabelFormat ? (event) => model.onLabelFormat(event, index) : undefined}>{labelText(value, index)}</text>;
          }}
        />
      ) : null;

      if (type === "bar") {
        return (
          <Bar
            key={s.key}
            className={chartSeriesClass(s.id)}
            dataKey={s.key}
            name={s.label}
            yAxisId={composed ? "price" : undefined}
            fill={fillFor(i)}
            fillOpacity={o.fillOpacity}
            stroke={o.strokeWidth > 0 ? c : "none"}
            strokeWidth={o.strokeWidth}
            strokeDasharray={dash}
            radius={horizontal ? [0, o.barRadius, o.barRadius, 0] : [o.barRadius, o.barRadius, 0, 0]}
            maxBarSize={o.barSize}
            minPointSize={o.minPointSize}
            background={o.barBackground ? { fill: AXIS, fillOpacity: 0.1 } : false}
            stackId={o.stacking !== "none" ? "stack" : undefined}
            {...animation}
          >
            {data.map((d, j) => {
              let fill = fillFor(i);
              if (o.mixed) fill = fillFor(j);
              if (o.negativeColors && d[s.key] < 0) fill = colorAt(1);
              return <Cell key={j} fill={fill} fillOpacity={o.highlight >= 0 && o.highlight !== j ? o.fillOpacity * 0.4 : o.fillOpacity} />;
            })}
            {labels}
          </Bar>
        );
      }
      const dot = o.dots
        ? (props) => {
            const { cx, cy, index } = props;
            if (!Number.isFinite(cx) || !Number.isFinite(cy)) return <g key={`dot-${index}`} />;
            const dc = o.mixed ? colorAt(index) : c;
            return (
              <circle
                key={`dot-${index}`}
                cx={cx}
                cy={cy}
                r={o.dotSize}
                fill={o.dotStyle === "ring" ? SURFACE : dc}
                stroke={dc}
                strokeWidth={o.dotStyle === "ring" ? 2 : 1}
              />
            );
          }
        : false;
      if (type === "area") {
        return (
          <Area
            key={s.key}
            className={chartSeriesClass(s.id)}
            type={o.curve}
            dataKey={s.key}
            name={s.label}
            yAxisId={composed ? "price" : undefined}
            stroke={c}
            strokeWidth={o.strokeWidth}
            strokeDasharray={dash}
            fill={fillFor(i)}
            fillOpacity={o.fillOpacity}
            stackId={o.stacking !== "none" ? "stack" : undefined}
            dot={dot}
            activeDot={o.activeDot ? { r: o.dotSize + 1, fill: c } : false}
            connectNulls={o.connectNulls}
            {...animation}
          >
            {labels}
          </Area>
        );
      }
      return (
        <Line
          key={s.key}
          className={chartSeriesClass(s.id)}
          type={o.curve}
          dataKey={s.key}
          name={s.label}
          yAxisId={composed ? "price" : undefined}
          stroke={c}
          strokeWidth={o.strokeWidth}
          strokeDasharray={dash}
          dot={dot}
          activeDot={o.activeDot ? { r: o.dotSize + 1, fill: c } : false}
          connectNulls={o.connectNulls}
          {...animation}
        >
          {labels}
        </Line>
      );
    });

    const xTick = o.xIcons
      ? ({ x, y, payload }) => (
          <g transform={`translate(${x},${y + 12})`}>
            <circle r={10} fill={palette[0]} fillOpacity={0.18} />
            <text textAnchor="middle" dominantBaseline="central" fill="currentColor" {...chartText(model, "axis")}>{formatAxisTick(payload.value, model).slice(0, 1)}</text>
            <title>{String(payload.value)}</title>
          </g>
        )
      : { ...tick, angle: o.xAngle, textAnchor: o.xAngle ? (o.xAngle < 0 ? "end" : "start") : "middle" };

    chart = (
      <Chart
        data={chartData}
        layout={horizontal ? "vertical" : "horizontal"}
        stackOffset={o.stacking === "expand" ? "expand" : "none"}
        margin={{ top: o.marginTop, right: o.marginRight, bottom: o.marginBottom + (o.xLabel && !horizontal ? 12 : 0), left: o.marginLeft }}
        {...(type === "bar" ? { barGap: o.barGap, barCategoryGap: o.categoryGap } : {})}
      >
        {defs}
        {o.grid ? (
          <CartesianGrid
            horizontal={o.gridHorizontal}
            vertical={o.gridVertical}
            stroke={o.gridColor || "var(--chart-design-grid)"}
            strokeDasharray={o.gridStyle === "dashed" ? "3 3" : undefined}
          />
        ) : null}
        {horizontal ? (
          <>
            <XAxis {...valueProps} />
            <YAxis {...categoryProps} width={o.yWidth + 20} tickFormatter={(value) => formatAxisTick(value, model)} />
          </>
        ) : (
          <>
            <XAxis
              {...categoryProps}
              tick={xTick}
              tickFormatter={(value) => formatAxisTick(value, model)}
              height={o.xLabel || o.xAngle ? 48 : 30}
              minTickGap={12}
            />
            <YAxis {...valueProps} yAxisId={composed ? "price" : undefined} orientation={o.yPosition} width={o.yWidth} />
            {composed ? <YAxis yAxisId="overlay" orientation="right" hide width={36} /> : null}
          </>
        )}
        {composed ? seriesOverlays.map((overlay, index) => {
          const color = overlay.color || palette[(index + 1) % palette.length];
          const key = chartOverlaySeriesId(overlay.id);
          const label = model.titleOf(overlay.y);
          if (overlay.kind === "bar") {
            return <Bar key={key} className={chartSeriesClass(key)} yAxisId="overlay" dataKey={key} name={label} fill={color} fillOpacity={0.45} maxBarSize={18} />;
          }
          if (overlay.kind === "area") {
            return <Area key={key} className={chartSeriesClass(key)} yAxisId="overlay" type={o.curve} dataKey={key} name={label} stroke={color} fill={color} fillOpacity={0.2} strokeWidth={2} />;
          }
          return <Line key={key} className={chartSeriesClass(key)} yAxisId="overlay" type={o.curve} dataKey={key} name={label} stroke={color} strokeWidth={2} dot={false} />;
        }) : null}
        {tooltip}
        {reference != null && Number.isFinite(reference) ? (
          <ReferenceLine
            yAxisId={composed ? "price" : undefined}
            {...(horizontal ? { x: reference } : { y: reference })}
            stroke={AXIS}
            strokeDasharray="4 4"
            label={o.referenceLabel ? { value: o.referenceLabel, fill: AXIS, ...chartText(model, "referenceLabel") } : undefined}
          />
        ) : null}
        {marks}
        {o.brush ? (
          <Brush
            dataKey="label"
            height={24}
            stroke={palette[0]}
            fill={SURFACE}
            travellerWidth={8}
            onChange={(range) => setVisibleRange(range)}
          />
        ) : null}
      </Chart>
    );
  } else if (type === "pie") {
    const highlighted = active ?? o.highlight;
    const center = (props, value, label) => {
      const vb = props.viewBox || props;
      const cx = vb.cx;
      const cy = vb.cy;
      if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;
      return (
        <text x={cx} y={cy} textAnchor="middle" dominantBaseline="middle">
          <tspan x={cx} y={cy - 4} fill="currentColor" fontSize={28} fontWeight={600}>{fmt(value)}</tspan>
          <tspan x={cx} y={cy + 20} fill={AXIS} {...chartText(model, "centerLabel")}>{label}</tspan>
        </text>
      );
    };
    const rings = o.nested ? series : series.slice(0, 1);
    chart = (
      <PieChart>
        {defs}
        {tooltip}
        {rings.map((s, ri) => {
          const ringData = positive.filter((d) => Number(d[s.key]) > 0);
          const inner = o.nested ? (ri / rings.length) * o.outerRadius : o.innerRadius;
          const outer = o.nested ? ((ri + 1) / rings.length) * o.outerRadius - (ri < rings.length - 1 ? 3 : 0) : o.outerRadius;
          return (
            <Pie
              key={s.key}
              data={ringData}
              dataKey={s.key}
              nameKey="label"
              innerRadius={`${Math.min(inner, outer)}%`}
              outerRadius={`${outer}%`}
              startAngle={o.startAngle}
              endAngle={o.endAngle}
              paddingAngle={o.paddingAngle}
              cornerRadius={o.cornerRadius}
              stroke={SURFACE}
              strokeWidth={o.separator}
              filter={glow}
              activeIndex={highlighted >= 0 ? highlighted : undefined}
              activeShape={(props) => <Sector {...props} outerRadius={props.outerRadius + 10} />}
              onClick={(_, index) => { if (o.interactive) setActive(index); }}
              label={
                o.pieLabels !== "none"
                  ? (props) => {
                      const { name, value, percent, x, y, cx, cy, midAngle, innerRadius, outerRadius, textAnchor, fill, index } = props;
                      let text = name;
                      if (o.pieLabels === "value") text = fmt(value);
                      else if (o.pieLabels === "both") text = `${name}: ${fmt(value)}`;
                      else if (o.pieLabels === "percent") text = `${name} ${Math.round((percent || 0) * 100)}%`;
                      const inside = o.pieLabels === "inside";
                      const radius = Number(innerRadius) + (Number(outerRadius) - Number(innerRadius)) * 0.55;
                      const angle = (-Number(midAngle) * Math.PI) / 180;
                      const tx = inside ? Number(cx) + radius * Math.cos(angle) : x;
                      const ty = inside ? Number(cy) + radius * Math.sin(angle) : y;
                      if (!Number.isFinite(tx) || !Number.isFinite(ty)) return null;
                      return (
                        <text
                          x={tx}
                          y={ty}
                          textAnchor={inside ? "middle" : textAnchor}
                          dominantBaseline="central"
                          data-chart-label=""
                          {...chartText(model, "chartLabel")}
                          fill={labelFill(model, index, inside ? "#fff" : fill)}
                          onDoubleClick={model.onLabelFormat ? (event) => model.onLabelFormat(event, index) : undefined}
                        >
                          {text}
                        </text>
                      );
                    }
                  : false
              }
              labelLine={o.pieLabels !== "none" && o.pieLabels !== "inside" && o.labelLine}
              {...animation}
            >
              {ringData.map((d, j) => {
                const original = positive.indexOf(d);
                return <Cell key={j} fill={colorAt(original)} />;
              })}
              {o.centerText && ri === 0 ? (
                <Label
                  content={(props) => {
                    if (o.interactive && highlighted >= 0 && ringData[highlighted]) {
                      const d = ringData[highlighted];
                      return center(props, d[s.key], o.centerLabel || d.label);
                    }
                    return center(props, totals[ri], o.centerLabel || "Total");
                  }}
                />
              ) : null}
            </Pie>
          );
        })}
      </PieChart>
    );
  } else if (type === "radar") {
    // Recharts needs unique axis values; keep the original labels for display.
    const radarData = data.map((d, i) => ({ ...d, radarKey: String(i) }));
    chart = (
      <RadarChart data={radarData} outerRadius={`${o.outerRadius}%`} startAngle={o.startAngle} endAngle={o.endAngle}>
        {defs}
        {o.grid ? (
          <PolarGrid
            gridType={o.radarGrid}
            radialLines={o.radialLines}
            stroke="var(--chart-design-grid)"
            strokeDasharray={o.gridStyle === "dashed" ? "4 4" : undefined}
            fill={o.gridFill ? palette[0] : "none"}
            fillOpacity={o.gridFill ? 0.08 : 0}
          />
        ) : null}
        <PolarAngleAxis
          dataKey="radarKey"
          tickFormatter={(v) => data[Number(v)]?.label ?? v}
          tick={o.showX ? (o.labels
            ? ({ x, y, payload, textAnchor }) => (
                <text x={x} y={y} textAnchor={textAnchor} fill="currentColor" {...chartText(model, "chartLabel")}>
                  <tspan x={x}>{data[Number(payload.value)]?.label}</tspan>
                  <tspan x={x} dy={13} fill={AXIS}>{first ? fmt(data[Number(payload.value)]?.[first.key]) : ""}</tspan>
                </text>
              )
            : { fill: AXIS, ...chartText(model, "axis") }) : false}
        />
        <PolarRadiusAxis
          tick={o.showY ? { fill: AXIS, ...chartText(model, "axis") } : false}
          axisLine={false}
          tickFormatter={fmt}
          domain={[o.yMin !== "" ? o.yMin : 0, o.yMax !== "" ? o.yMax : "auto"]}
        />
        {tooltip}
        {series.map((s, i) => (
          <Radar
            key={s.key}
            dataKey={s.key}
            name={s.label}
            stroke={colorAt(i)}
            fill={colorAt(i)}
            fillOpacity={o.fillOpacity}
            strokeWidth={o.strokeWidth}
            dot={o.dots ? { r: o.dotSize, fill: colorAt(i) } : false}
            filter={glow}
            {...animation}
          />
        ))}
      </RadarChart>
    );
  } else if (type === "radial") {
    let radialData = positive;
    if (o.single) radialData = positive.slice(0, 1);
    const semi = (o.startAngle === 180 && o.endAngle === 0) || (o.startAngle === 0 && o.endAngle === 180);
    const max = o.radialMax !== "" && o.radialMax != null
      ? Number(o.radialMax)
      : o.single || o.stackedRadial
        ? null
        : undefined;
    let domain;
    if (max != null) domain = [0, max];
    else if (o.single && first) domain = [0, Math.max(1, ...positive.map((d) => Number(d[first.key]) || 0))];
    else if (o.stackedRadial) domain = [0, Math.max(1, totals.reduce((a, b) => a + b, 0))];
    else domain = [0, "auto"];

    const stacked = o.stackedRadial
      ? [Object.fromEntries([...series.map((s, i) => [s.key, totals[i]]), ["label", "Total"], ["rows", model.rows]])]
      : null;

    const centerValue = o.stackedRadial
      ? totals.reduce((a, b) => a + b, 0)
      : o.single && first ? Number(radialData[0]?.[first.key]) || 0 : first ? totals[0] : 0;

    chart = (
      <RadialBarChart
        data={stacked || radialData}
        innerRadius={`${Math.min(o.innerRadius, o.outerRadius - 1)}%`}
        outerRadius={`${o.outerRadius}%`}
        startAngle={o.startAngle}
        endAngle={o.endAngle}
        cy={semi ? "62%" : "50%"}
      >
        {defs}
        {o.grid ? <PolarGrid gridType="circle" radialLines={false} stroke="var(--chart-design-grid)" /> : null}
        <PolarAngleAxis type="number" domain={domain} tick={false} axisLine={false} />
        <PolarRadiusAxis type="category" tick={false} tickLine={false} axisLine={false}>
          {o.centerText ? (
            <Label
              content={({ viewBox }) => {
                if (!viewBox || !("cx" in viewBox)) return null;
                return (
                  <text x={viewBox.cx} y={viewBox.cy} textAnchor="middle">
                    <tspan x={viewBox.cx} y={viewBox.cy} fill="currentColor" fontSize={28} fontWeight={600}>{fmt(centerValue)}</tspan>
                    <tspan x={viewBox.cx} y={viewBox.cy + 22} fill={AXIS} {...chartText(model, "centerLabel")}>
                      {o.centerLabel || (o.single ? radialData[0]?.label : "Total")}
                    </tspan>
                  </text>
                );
              }}
            />
          ) : null}
        </PolarRadiusAxis>
        {tooltip}
        {o.stackedRadial ? series.map((s, i) => (
          <RadialBar
            key={s.key}
            dataKey={s.key}
            name={s.label}
            stackId="stack"
            fill={colorAt(i)}
            cornerRadius={o.cornerRadius}
            background={i === 0 && o.barBackground ? { fill: AXIS, fillOpacity: 0.1 } : false}
            filter={glow}
            {...animation}
          />
        )) : first ? (
          <RadialBar
            dataKey={first.key}
            name={first.label}
            background={o.barBackground ? { fill: AXIS, fillOpacity: 0.1 } : false}
            cornerRadius={o.cornerRadius}
            filter={glow}
            {...animation}
          >
            {radialData.map((d, i) => <Cell key={i} fill={colorAt(i)} />)}
            {o.labels ? (
              <LabelList
                dataKey="label"
                position="insideStart"
                fill="#fff"
                content={(props) => {
                  const { x, y, value, index } = props;
                  if (value == null) return null;
                  return (
                    <text x={x} y={y} data-chart-label="" {...chartText(model, "chartLabel")} fill={labelFill(model, index, "#fff")} onDoubleClick={model.onLabelFormat ? (event) => model.onLabelFormat(event, index) : undefined}>
                      {value}
                    </text>
                  );
                }}
              />
            ) : null}
          </RadialBar>
        ) : null}
      </RadialBarChart>
    );
  }

  return (
    <div
      className="flex h-full min-h-0 w-full flex-col"
      data-chart-visible-start={visibleRange?.startIndex ?? ""}
      data-chart-visible-end={visibleRange?.endIndex ?? ""}
    >
      {o.legend && o.legendPosition === "top" ? <ChartLegendList items={legendItems} position="top" align={o.legendAlign} model={model} /> : null}
      <ChartContainer config={config} className="aspect-auto min-h-0 w-full flex-1">
        {chart}
      </ChartContainer>
      {o.legend && o.legendPosition !== "top" ? <ChartLegendList items={legendItems} position="bottom" align={o.legendAlign} model={model} /> : null}
    </div>
  );
}
