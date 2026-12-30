"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { DAY, aggregate, chartPalette, formatChartValue, parseDate, parseNumber } from "@/lib/chartDesign";
import { hasIndex, sampleIdentity } from "./chartModel";
import { TooltipCard, tooltipPositionStyle, useSize } from "./shared";
import { textCss } from "./chartLabelFormat";
import { SpectrumViewContext } from "./spectrum/view-context";
import { MARKET_RANGES } from "./spectrum/chart-engine";
import { MarketChart } from "./spectrum/market-chart";
import { CandlestickChart } from "./spectrum/candlestick-chart";
import { PriceChart } from "./spectrum/price-chart";
import { IndicatorChart } from "./spectrum/indicator-chart";
import { DepthChart } from "./spectrum/depth-chart";
import { OrderBookLadder } from "./spectrum/order-book";
import { PortfolioChart } from "./spectrum/portfolio-chart";
import { HistogramChart } from "./spectrum/histogram-chart";
import { StatCards } from "./spectrum/stat-cards";
import { CohortChart } from "./spectrum/cohort-chart";
import { CalendarHeatmap } from "./spectrum/calendar-heatmap";

const DEFAULT_RANGES = {
  market: { area: "1Y", live: "1M" },
  portfolio: { default: "1Y", flat: "6M" },
};

function prepare(model) {
  const { def, rows, mapping: m, options: o } = model;
  const type = def.id;
  const val = (r, k) => model.valueOf(r, m[k]);
  const categoricalX = hasIndex(m.x) && model.xColumn?.type !== "date";

  if (["market", "candlestick", "indicator"].includes(type)) {
    const data = [];
    rows.forEach((r, i) => {
      const close = val(r, "y");
      if (close == null) return;
      const previous = data[data.length - 1]?.close;
      const open = hasIndex(m.open) ? val(r, "open") ?? close : previous ?? close;
      const high = Math.max(hasIndex(m.high) ? val(r, "high") ?? close : close, open, close);
      const low = Math.min(hasIndex(m.low) ? val(r, "low") ?? close : close, open, close);
      const volume = hasIndex(m.volume) ? Math.max(0, val(r, "volume") ?? 0) : 0;
      data.push({
        t: model.timeOf(r, i),
        date: model.labelOf(r),
        ...(categoricalX ? { label: model.labelOf(r) } : {}),
        open, high, low, close, volume,
        source: r,
      });
    });
    return { data };
  }

  if (type === "price") {
    const data = [];
    const compare = [];
    const seen = new Set();
    rows.forEach((r, i) => {
      const price = val(r, "y");
      if (price == null) return;
      let time = model.labelOf(r);
      if (seen.has(time)) time = `${time} (${i + 1})`;
      seen.add(time);
      data.push({ time, price, source: r });
      const c = hasIndex(m.compare) ? val(r, "compare") : null;
      if (c != null) compare.push({ time, price: c });
    });
    return { data, compare };
  }

  if (type === "portfolio") {
    const first = rows.map((r) => val(r, "y")).find((v) => v != null) ?? 0;
    const data = rows.flatMap((r, i) => {
      const value = val(r, "y");
      if (value == null) return [];
      return [{
        t: model.timeOf(r, i),
        ...(categoricalX ? { label: model.labelOf(r) } : {}),
        value,
        basis: hasIndex(m.basis) ? val(r, "basis") ?? first : first,
        source: r,
      }];
    });
    return { data };
  }

  if (type === "depth" || type === "orderbook") {
    const entries = rows.flatMap((r) => {
      const price = val(r, "x");
      const size = val(r, "y");
      if (price == null || size == null) return [];
      return [{ price, size: Math.max(0, size), side: hasIndex(m.side) ? String(r.cells[m.side] ?? "").toLowerCase() : "", source: r }];
    });
    if (!entries.length) return { book: null };
    let bids = [];
    let asks = [];
    let inferredMid;
    if (hasIndex(m.side)) {
      for (const e of entries) {
        if (/^(ask|asks|sell|sells|offer|offers|s|a)$/.test(e.side.trim()) || e.side.includes("ask") || e.side.includes("sell")) asks.push(e);
        else bids.push(e);
      }
      bids.sort((a, b) => b.price - a.price);
      asks.sort((a, b) => a.price - b.price);
      if (bids.length && asks.length) inferredMid = (bids[0].price + asks[0].price) / 2;
      else inferredMid = (bids[0] || asks[0]).price;
    } else {
      const sorted = [...entries].sort((a, b) => a.price - b.price);
      const split = Math.ceil(sorted.length / 2);
      bids = sorted.slice(0, split).reverse();
      asks = sorted.slice(split);
      inferredMid = bids.length && asks.length ? (bids[0].price + asks[0].price) / 2 : sorted[0].price;
    }
    const cumulative = (list) => {
      let total = 0;
      return list.slice(0, o.levels).map((e) => {
        total += e.size;
        return { price: e.price, size: e.size, total, source: e.source };
      });
    };
    bids = cumulative(bids);
    asks = cumulative(asks);
    const mid = o.mid !== "" && o.mid != null ? Number(o.mid) : inferredMid;
    const spread = bids.length && asks.length ? asks[0].price - bids[0].price : 0;
    return { book: { mid, spread, bids, asks } };
  }

  if (type === "histogram") {
    const data = [];
    const sources = [];
    for (const r of rows) {
      const v = val(r, "y");
      if (v != null) {
        data.push(v);
        sources.push(r);
      }
    }
    return { data, sources };
  }

  if (type === "stats") {
    const ys = Array.isArray(m.y) ? m.y : [];
    const cards = ys.map((index) => {
      const valid = rows.filter((r) => model.valueOf(r, index) != null);
      const series = valid.map((r) => model.valueOf(r, index));
      const value = aggregate(series, o.statAggregation) ?? 0;
      const card = {
        label: model.titleOf(index),
        series,
        value,
        goodWhen: o.goodWhen,
        deltaLabel: o.deltaLabel,
        caption: o.caption || undefined,
        labels: hasIndex(m.x) ? valid.map((r) => model.labelOf(r)) : undefined,
        sources: valid,
      };
      if (o.showProgress) {
        const targets = hasIndex(m.target) ? rows.map((r) => model.valueOf(r, m.target)).filter((v) => v != null) : [];
        const target = o.targetValue !== "" && o.targetValue != null
          ? Number(o.targetValue)
          : targets.length ? aggregate(targets, o.statAggregation) : Math.max(...series, 0);
        card.progress = target ? value / target : 0;
        if (!o.caption) card.caption = `${Math.round(card.progress * 100)}% of ${formatChartValue(target, o)}`;
      }
      return card;
    });
    return { cards };
  }

  if (type === "cohort") {
    const ys = Array.isArray(m.y) ? m.y : [];
    const groups = new Map();
    for (const r of rows) {
      const label = model.labelOf(r);
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(r);
    }
    const long = hasIndex(m.period);
    let periods = [];
    if (long) {
      periods = [...new Set(rows.map((r) => String(r.cells[m.period] ?? "")))].sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true }));
    }
    let cohorts = [...groups.entries()].map(([label, list]) => {
      let retention;
      if (long) {
        retention = periods.slice(0, 60).map((p) => aggregate(
          list.filter((r) => String(r.cells[m.period] ?? "") === p).map((r) => model.valueOf(r, ys[0])),
          "average",
        ));
      } else {
        retention = ys.map((y) => aggregate(list.map((r) => model.valueOf(r, y)), "average"));
      }
      const sizes = hasIndex(m.size) ? list.map((r) => val(r, "size")).filter((v) => v != null) : [];
      return { label, size: sizes.length ? aggregate(sizes, "sum") : list.length, retention, sources: list };
    });
    const all = cohorts.flatMap((c) => c.retention).filter((v) => v != null);
    let scale = o.retentionScale;
    if (scale === "auto") scale = all.length && all.every((v) => v >= 0 && v <= 1) && all.some((v) => v > 0 && v < 1) ? "fraction" : "percent";
    cohorts = cohorts.map((c) => {
      const first = c.retention.find((v) => v != null);
      return {
        ...c,
        retention: c.retention.map((v) => {
          if (v == null) return null;
          if (scale === "fraction") return v * 100;
          if (scale === "relative") return first ? (v / first) * 100 : 0;
          return v;
        }),
      };
    });
    return { cohorts };
  }

  if (type === "calendar") {
    const days = new Map();
    for (const r of rows) {
      const t = parseDate(model.labelOf(r), model.titleOf(m.x));
      const v = val(r, "y");
      if (t == null || v == null) continue;
      const day = Math.floor(t / DAY) * DAY;
      if (!days.has(day)) days.set(day, { values: [], sources: [] });
      days.get(day).values.push(v);
      days.get(day).sources.push(r);
    }
    let data = [...days.entries()].sort((a, b) => a[0] - b[0]).map(([t, d]) => ({
      t,
      value: aggregate(d.values, o.dailyAggregation) ?? 0,
      sources: d.sources,
    }));
    // Keep the calendar bounded when dates are very far apart.
    let truncated = false;
    if (data.length) {
      const last = data[data.length - 1].t;
      const filtered = data.filter((d) => d.t >= last - 5 * 366 * DAY);
      truncated = filtered.length !== data.length;
      data = filtered;
    }
    return { data, truncated };
  }
  return {};
}

export default function SpectrumCharts({ model, design, animate, compact }) {
  const { def, options: o, mapping: m } = model;
  const type = def.id;
  const style = design.style;
  const [ref, size] = useSize();
  const tipRef = useRef(null);
  const [probe, setProbe] = useState(null);
  const [pointer, setPointer] = useState(null);
  const probeKey = useRef("");
  const prepared = useMemo(() => prepare(model), [model]);
  const palette = chartPalette(o);

  const report = useCallback((next) => {
    // Source rows are only needed for rendering; compare the visible content and source indexes.
    const key = next ? JSON.stringify({
      title: next.title,
      items: next.items,
      source: next.source?.index,
      sources: next.sources?.slice(0, 3).map((r) => r?.index),
    }) : "";
    if (key === probeKey.current) return;
    probeKey.current = key;
    setProbe(next);
  }, []);

  const customFormat = useMemo(() => {
    const financial = ["market", "candlestick", "price", "indicator", "depth", "orderbook", "portfolio"].includes(type);
    if (o.format !== "auto") {
      return (v) => formatChartValue(v, o);
    }
    if (financial && model.sample && !o.prefix && !o.suffix && o.decimals === "auto") {
      if (type === "market" && o.compactPrice) return (v) => formatChartValue(v, { ...o, format: "currency", decimals: "auto" });
      return null;
    }
    if (financial && !model.sample) {
      // Imported data is shown as plain numbers unless the user chooses a currency.
      return (v) => formatChartValue(v, o);
    }
    if (o.prefix || o.suffix || o.decimals !== "auto") return (v) => formatChartValue(v, o);
    return null;
  }, [o, type, model.sample]);

  const context = useMemo(() => ({ report, format: customFormat, animation: animate }), [report, customFormat, animate]);

  const identity = sampleIdentity(type, style);
  const symbol = o.symbol || (model.sample ? identity.symbol
    : ["depth", "orderbook"].includes(type) ? model.source.title
      : model.titleOf(Array.isArray(m.y) ? m.y[0] : m.y) || model.source.title);
  const name = o.name || (model.sample ? identity.name : ["depth", "orderbook"].includes(type) ? "" : model.source.title);

  const defaultRange = o.range && o.range !== "auto"
    ? o.range
    : model.sample
      ? DEFAULT_RANGES[type]?.[style] || (type === "portfolio" ? "1Y" : "3M")
      : "ALL";

  const headerHeight = !o.showHeader ? 0
    : type === "market" ? (compact ? 150 : 126)
      : type === "indicator" || type === "portfolio" ? 110
        : type === "depth" ? 90
          : type === "histogram" ? 70 : 80;
  let height = Math.max(compact ? 120 : 180, (size.height || 500) - headerHeight);
  if (o.compact) height = Math.min(height, Math.max(160, Math.round((size.height || 500) * 0.55)));

  const common = { status: "ready" };
  let chart = null;
  let empty = false;

  switch (type) {
    case "market":
      empty = !prepared.data.length;
      chart = <MarketChart
        {...common}
        data={prepared.data}
        symbol={symbol}
        name={name}
        variant={o.marketVariant}
        showVolume={o.showVolume && (model.sample || hasIndex(m.volume))}
        hollowUp={o.hollowUp}
        defaultRange={defaultRange}
        ranges={MARKET_RANGES}
        showRangeSelector={o.showRangeSelector}
        live={o.live && model.sample}
        compactPrice={o.compactPrice}
        height={height}
      />;
      break;
    case "candlestick":
      empty = !prepared.data.length;
      chart = <CandlestickChart
        className="!h-full"
        data={prepared.data}
        showVolume={o.showVolume && (model.sample || hasIndex(m.volume))}
        hollowUp={o.hollowUp}
        glowing={o.glow}
      />;
      break;
    case "price": {
      empty = !prepared.data.length;
      let data = prepared.data;
      let compare = prepared.compare;
      const showCompare = o.showCompare && compare.length > 0;
      if (showCompare && o.rebase) {
        const rebase = (list) => {
          const base = list[0]?.price;
          return list.map((p) => ({ ...p, price: base ? (p.price / base) * 100 : 0 }));
        };
        data = rebase(data);
        compare = rebase(compare);
      }
      chart = <PriceChart
        className="!h-full"
        data={data}
        symbol={symbol}
        name={name}
        format={o.priceFormat}
        compare={showCompare ? { label: o.compareLabel || model.titleOf(m.compare), data: compare } : undefined}
        glowing={o.glow}
        showTime={o.spectrumX}
      />;
      break;
    }
    case "indicator":
      empty = !prepared.data.length;
      chart = <IndicatorChart
        {...common}
        data={prepared.data}
        symbol={symbol}
        name={name}
        defaultRange={defaultRange}
        ranges={MARKET_RANGES}
        height={height}
        rsiPeriod={o.rsiPeriod}
        macdFast={o.macdFast}
        macdSlow={o.macdSlow}
        macdSignal={o.macdSignal}
      />;
      break;
    case "depth":
      empty = !prepared.book;
      chart = <DepthChart {...common} book={prepared.book || undefined} symbol={symbol} name={name} height={height} />;
      break;
    case "orderbook":
      empty = !prepared.book;
      chart = <OrderBookLadder {...common} book={prepared.book || undefined} symbol={symbol} live={o.live && model.sample} />;
      break;
    case "portfolio":
      empty = !prepared.data.length;
      chart = <PortfolioChart
        {...common}
        data={prepared.data}
        label={o.label || (model.sample ? "Portfolio" : model.titleOf(m.y))}
        defaultRange={defaultRange}
        showDrawdown={o.showDrawdown}
        height={height}
      />;
      break;
    case "histogram": {
      empty = !prepared.data.length;
      const format = (v) => {
        if (model.sample && style === "default" && o.format === "auto" && !o.prefix && !o.suffix) return `${Math.round(v)}ms`;
        return formatChartValue(v, o);
      };
      chart = <HistogramChart
        {...common}
        data={prepared.data}
        sources={prepared.sources}
        label={o.label || model.titleOf(m.y)}
        format={format}
        percentiles={o.percentiles ? o.percentiles.split(",").map(Number).filter((n) => parseNumber(n) != null) : []}
        tailCutoff={o.tailCutoff}
        bins={o.bins}
        height={height}
      />;
      break;
    }
    case "stats": {
      const cards = prepared.cards.map((c) => ({
        ...c,
        format: (v) => formatChartValue(v, o),
      }));
      empty = !cards.length;
      const columns = compact ? 1 : Number(o.cardColumns);
      chart = <StatCards cards={cards} columns={compact && size.width > 520 ? Math.min(2, Number(o.cardColumns)) : columns} />;
      break;
    }
    case "cohort":
      empty = !prepared.cohorts.length;
      chart = <CohortChart
        {...common}
        data={prepared.cohorts}
        period={o.periodName}
        label={o.label || (style === "weekly" ? "Weekly activation cohorts" : "Signup cohort retention")}
        hue={palette[0]}
      />;
      break;
    case "calendar":
      empty = !prepared.data.length;
      chart = <CalendarHeatmap
        {...common}
        data={prepared.data}
        cell={o.cell}
        label={o.label || model.titleOf(m.y)}
        hue={palette[0]}
      />;
      break;
    default:
      break;
  }

  const move = (event) => {
    const root = ref.current;
    if (!root) return;
    const box = root.getBoundingClientRect();
    const sx = box.width / (root.offsetWidth || box.width || 1) || 1;
    const sy = box.height / (root.offsetHeight || box.height || 1) || 1;
    setPointer({ x: (event.clientX - box.left) / sx, y: (event.clientY - box.top) / sy });
  };

  let tipStyle = tooltipPositionStyle(o);
  if (!tipStyle && pointer) {
    const w = tipRef.current?.offsetWidth || 200;
    const h = tipRef.current?.offsetHeight || 120;
    tipStyle = {
      left: pointer.x + 12 + w > size.width ? Math.max(0, pointer.x - w - 12) : pointer.x + 12,
      top: pointer.y + 12 + h > size.height ? Math.max(0, pointer.y - h - 12) : pointer.y + 12,
    };
  }

  const notes = [];
  if (!model.sample && ["market", "candlestick", "indicator"].includes(type)) {
    if (!hasIndex(m.open) || !hasIndex(m.high) || !hasIndex(m.low)) {
      notes.push("Missing open, high, or low values are derived from the selected price.");
    }
    if (o.showVolume && !hasIndex(m.volume)) notes.push("Select a Volume column to show volume.");
  }
  if (!model.sample && ["depth", "orderbook"].includes(type) && !hasIndex(m.side)) {
    notes.push("Prices are split at the middle into bids and asks. Select a Side column to specify each order.");
  }
  if (o.live && !model.sample) notes.push("Displays the latest data from the selected sheet.");
  if (prepared.truncated) notes.push("Showing the most recent five years.");

  const css = `
    [data-spectrum-root] { --spectrum-chart-surface: var(--chart-design-surface); --spectrum-track: var(--chart-design-grid); }
    ${o.showHeader === false ? "[data-spectrum-root] [data-spectrum-header] { display: none; }" : ""}
    ${o.spectrumGrid === false ? "[data-spectrum-root] [data-spectrum-axis='grid'], [data-spectrum-root] .recharts-cartesian-grid { display: none; }" : ""}
    ${o.spectrumX === false ? "[data-spectrum-root] [data-spectrum-axis='x'], [data-spectrum-root] .recharts-xAxis { display: none; }" : ""}
    ${o.spectrumY === false ? "[data-spectrum-root] [data-spectrum-axis='y'], [data-spectrum-root] .recharts-yAxis { display: none; }" : ""}
    ${o.showRangeSelector === false ? "[data-spectrum-root] [role='tablist'][aria-label='Time range'] { display: none; }" : ""}
    ${!animate ? "[data-spectrum-root] * { animation: none !important; transition: none !important; }" : ""}
    ${o.glow && type !== "price" && type !== "candlestick" ? "[data-spectrum-root] svg path { filter: drop-shadow(0 0 3px var(--spectrum-chart-1)); }" : ""}
    [data-spectrum-root] .recharts-tooltip-wrapper { visibility: hidden; }
  `;

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || !model.textFormats) return;
    root.querySelectorAll("[data-spectrum-axis='x'], [data-spectrum-axis='y'], .recharts-cartesian-axis").forEach((node) => {
      node.setAttribute("data-chart-text", "axis");
    });
    root.querySelectorAll("[data-chart-text]").forEach((node) => {
      const role = node.getAttribute("data-chart-text");
      const format = role ? model.textFormats[role] : null;
      if (!format) return;
      Object.assign(node.style, textCss(format));
      if (role === "axis" && format.color) {
        node.querySelectorAll("text").forEach((tick) => { tick.style.fill = format.color; });
      }
    });
  });

  const tooltipRows = probe ? (probe.source ? [probe.source] : probe.sources || []) : [];
  const tooltipItems = probe ? probe.items.map((item, i) => ({ ...item, color: item.color || palette[i % palette.length] })) : [];
  let totalBase = null;
  if (probe) {
    const values = probe.items.map((i) => Number(i.value)).filter(Number.isFinite);
    totalBase = values.reduce((a, b) => a + Math.abs(b), 0);
  }

  return (
    <SpectrumViewContext.Provider value={context}>
      <div
        ref={ref}
        data-spectrum-root=""
        className="relative h-full min-h-0 w-full overflow-auto"
        onPointerMove={move}
        onPointerDown={move}
        onPointerLeave={() => { setPointer(null); report(null); }}
      >
        <style>{css}</style>
        {empty ? (
          <div className="flex h-full items-center justify-center text-[12px]" data-chart-message="">No compatible data to display.</div>
        ) : (
          <div
            key={`${defaultRange}`}
            className={["price", "candlestick"].includes(type) ? "h-full" : ["calendar", "stats"].includes(type) ? "flex min-h-full flex-col justify-center" : ""}
          >
            {chart}
          </div>
        )}
        {notes.length && !compact ? (
          <p className="mt-1 text-[11px] text-[#526174] dark:text-[#A7B4C4]">{notes.join(" ")}</p>
        ) : null}
        {probe && pointer && o.tooltip ? (
          <div ref={tipRef} className="pointer-events-none absolute z-30" style={tipStyle}>
            <TooltipCard model={model} title={probe.title} items={tooltipItems} rows={tooltipRows} totalBase={totalBase} />
          </div>
        ) : null}
      </div>
    </SpectrumViewContext.Provider>
  );
}
