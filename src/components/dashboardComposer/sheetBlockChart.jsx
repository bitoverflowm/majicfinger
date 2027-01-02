"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useReadyTradeSheet, tradeTickerFromBlock, usesHistoricalTradeSheet } from "@/components/dashboardComposer/fullTradeSheet";
import { isOrderBookSheet, orderBookBlockHeight, rowsToFramedBooks, rowsToOrderBook } from "@/components/dashboardComposer/orderBookLadder";
import { cn } from "@/lib/utils";
import { ohlcRowsToCandles, rangesForCandles, tradeOutcomes, tradeTimes, tradesToCandles } from "@/components/dashboardComposer/tradeMarketCandles";
import { isPriceHistorySheet, priceHistoryLines, priceHistoryOutcome } from "@/components/dashboardComposer/priceHistorySeries";
import { DatasetSummary, EventLinesChart } from "@/components/dashboardComposer/datasetChart";
import { PortfolioTreemap } from "@/components/dashboardComposer/portfolioTreemapChart";
import { VolumeTreemap } from "@/components/dashboardComposer/volumeTreemapChart";
import { HolderTreemap } from "@/components/dashboardComposer/holderTreemapChart";
import { PnlPortfolioChart } from "@/components/dashboardComposer/pnlPortfolioChart";
import { ActivityCalendarChart } from "@/components/dashboardComposer/activityCalendarChart";
import { ActivityStackChart } from "@/components/dashboardComposer/activityStackChart";
import { columnKey, countObservations, describeSheet, sheetRecords } from "@/lib/visualizations/datasetDescriptor";
import { snapshotStatCards, statCardBlockHeight } from "@/lib/visualizations/marketPriceCards";
import { resolveVisualization, usesStatCards } from "@/lib/visualizations/presetRegistry";
import { StatCards } from "@/components/spectrumui/charts/stat-cards";
import { IndicatorChart } from "@/components/spectrumui/charts/indicator-chart";
import { seriesVarsClassName } from "@/components/spectrumui/charts/chart-engine";
import { MarketChart } from "@/components/spectrumui/charts/market-chart";
import { DepthChart } from "@/components/spectrumui/charts/depth-chart";
import { OrderBookChart } from "@/components/spectrumui/charts/order-book-chart";
import { parseVisualNumber as parseChartNumber } from "@/lib/visualizations/visualTable";
import { isPriceStreamSheet } from "@/lib/priceStreams";
import { PriceLivelineChart } from "@/components/dashboardComposer/priceLivelineChart";
import { SheetTradeLineChart } from "@/components/dashboardComposer/sheetTradeLineChart";

function looksLikeDates(labels) {
  const sample = labels.filter(Boolean).slice(0, 8);
  if (sample.length < 2) return false;
  const dated = sample.filter((label) => /\d/.test(label) && !Number.isNaN(Date.parse(label))).length;
  return dated / sample.length >= 0.6;
}

export function chartSeriesFromSheet(block) {
  const columns = Array.isArray(block?.columns) ? block.columns : [];
  const records = sheetRecords(block);
  if (!columns.length || !records.length) return null;

  const stats = columns.map((column, index) => {
    const id = columnKey(column);
    let numeric = 0;
    let filled = 0;
    for (const row of records) {
      const text = id ? row?.[id] : "";
      if (text == null || text === "") continue;
      filled += 1;
      if (parseChartNumber(text) != null) numeric += 1;
    }
    return { index, id, title: column.title || `Column ${index + 1}`, numeric, filled };
  });
  const numeric = stats.filter((column) => column.filled && column.numeric / column.filled >= 0.6);
  const value =
    numeric.find((column) => /volume/i.test(column.title)) ||
    numeric.find((column) => /price/i.test(column.title)) ||
    numeric[0];
  if (!value) return null;
  const label = stats.find((column) => column.index !== value.index && column.filled && column.numeric / column.filled < 0.6);

  const data = [];
  for (const row of records) {
    const n = parseChartNumber(value.id ? row?.[value.id] : "");
    if (n == null) continue;
    data.push({
      label: label?.id ? String(row?.[label.id] || data.length + 1) : String(data.length + 1),
      value: n,
    });
  }
  if (!data.length) return null;
  return {
    data: data.slice(0, 80),
    valueTitle: value.title,
    labelTitle: label?.title || "Row",
    kind: looksLikeDates(data.map((point) => point.label)) ? "line" : "bar",
    truncated: data.length > 80,
  };
}

function isCandleSheet(sheet) {
  if (!sheet) return false;
  const table = String(sheet.table || "");
  if (table === "candlesticks" || table === "event_candlesticks") return true;
  if (/^candlesticks\s·/i.test(String(sheet.title || ""))) return true;
  const ids = new Set((sheet.columns || []).map((column) => String(column?.id || "")));
  return ids.has("price_open_dollars") && ids.has("price_close_dollars");
}

function sheetSymbol(sheet) {
  const title = String(sheet?.title || "");
  const match = title.match(/^(?:Trades|Candlesticks|Order book)\s·\s(.+)$/i);
  return match ? match[1].trim() : tradeTickerFromBlock(sheet);
}

function isTradeSheet(sheet) {
  if (!sheet || sheet.type === "chart") return false;
  const table = String(sheet.table || "");
  if (table === "trades" || table === "getTradesByMarket") return true;
  const title = String(sheet.title || "");
  if (/^trade history\b/i.test(title) || /^trades\s·/i.test(title)) return true;
  if (tradeTickerFromBlock(sheet)) return true;
  const titles = (sheet.columns || []).map((column) => String(column?.title || "").trim().toLowerCase());
  return titles.includes("yes price") && titles.some((entry) => entry.includes("created"));
}

/** Kept per rows object and column list, so chart memos see the same rows until the sheet changes. */
const matrices = new WeakMap();

function matrixFromCells(sheet) {
  const source = Array.isArray(sheet?.records) && sheet.records.length ? sheet.records : sheet?.cells;
  if (!source || typeof source !== "object") return buildMatrix(sheet);
  const known = matrices.get(source);
  if (known && known.columns === sheet.columns) return known.rows;
  const rows = buildMatrix(sheet);
  matrices.set(source, { columns: sheet.columns, rows });
  return rows;
}

function buildMatrix(sheet) {
  const columns = sheet?.columns || [];
  if (Array.isArray(sheet?.records) && sheet.records.length) {
    return sheet.records.map((row) =>
      columns.map((column) => {
        const value = column?.id ? row?.[column.id] : "";
        return value == null ? "" : value;
      }),
    );
  }
  const cells = sheet?.cells || {};
  let max = -1;
  for (const key of Object.keys(cells)) {
    const row = Number(String(key).split(",")[1]);
    if (Number.isFinite(row)) max = Math.max(max, row);
  }
  if (max < 0) return [];
  const rows = [];
  for (let row = 0; row <= max; row += 1) {
    rows.push(columns.map((_, column) => cells[`${column},${row}`] ?? ""));
  }
  return rows;
}

function candlesFromPreset(preset) {
  if (preset?.kind === "trade-market" && preset.candles?.length) {
    return { candles: preset.candles, volumeLabel: preset.volumeLabel || "Count fp", symbol: preset.symbol || "", mode: preset.mode || "trades" };
  }
  if (preset?.kind === "trade-price" && preset.points?.length) {
    return {
      candles: preset.points.map((point) => ({
        t: point.time,
        open: point.price,
        high: point.price,
        low: point.price,
        close: point.price,
        volume: point.size || 0,
      })),
      volumeLabel: preset.sizeTitle || "Volume",
      symbol: "",
      mode: "trades",
    };
  }
  return null;
}

const ALL_RANGE = [{ label: "All", ms: null }];

/** Every trade chart flows in. While the pull is still paging, `sheet.filling` holds `{ from, label }`. */
function tradeFlow(sheet) {
  const filling = sheet?.filling;
  return filling ? { filling: true, from: Number(filling.from) || 0, label: filling.label || "" } : { filling: false };
}

function outcomeChoice(chartOutcome, outcomes) {
  const raw = String(chartOutcome || "").trim();
  if (!raw || raw === "both" || raw === BOTH_OUTCOMES) return BOTH_OUTCOMES;
  if (outcomes.includes(raw)) return raw;
  const lower = raw.toLowerCase();
  if (lower === "yes") return outcomes.find((item) => item.toLowerCase() === "yes") || outcomes[0] || BOTH_OUTCOMES;
  if (lower === "no") return outcomes.find((item) => item.toLowerCase() === "no") || outcomes[1] || BOTH_OUTCOMES;
  return BOTH_OUTCOMES;
}

function TradeMarketChart({
  sheet,
  rows,
  live,
  snapshot,
  onSnapshot,
  mode = "trades",
  flow = null,
  chartOutcome,
  onChartOutcomeChange,
  chartTimeframe,
  onChartTimeframeChange,
}) {
  const built = useMemo(
    () => (mode === "ohlc" ? ohlcRowsToCandles(sheet?.columns, rows) : tradesToCandles(sheet?.columns, rows)),
    [mode, rows, sheet?.columns],
  );
  const preset = candlesFromPreset(snapshot);
  const candles = live || built.candles.length ? built.candles : preset?.candles || [];
  const volumeLabel = built.volumeLabel || preset?.volumeLabel || (mode === "ohlc" ? "Volume fp" : "Count fp");
  const ranges = useMemo(() => rangesForCandles(candles), [candles]);
  const symbol = built.outcome || sheetSymbol(sheet) || preset?.symbol || "";
  const units = built.units || "currency";
  const candleKey = candles.length
    ? `${candles.length}|${candles[candles.length - 1].t}|${candles[candles.length - 1].close}|${candles[candles.length - 1].volume}`
    : "";
  const sentKey = useRef("");
  useEffect(() => {
    if (live || flow?.filling || !candleKey || !built.candles.length || sentKey.current === candleKey) return;
    sentKey.current = candleKey;
    onSnapshot?.({
      kind: "trade-market",
      candles: built.candles,
      volumeLabel,
      symbol,
      mode,
    });
  }, [built.candles, candleKey, flow?.filling, live, mode, onSnapshot, symbol, volumeLabel]);

  const outcomes = useMemo(() => (mode === "trades" ? tradeOutcomes(sheet?.columns, rows) : []), [mode, rows, sheet?.columns]);
  const split = outcomes.length > 1;
  const [pickedState, setPickedState] = useState(BOTH_OUTCOMES);
  const picked = chartOutcome != null ? outcomeChoice(chartOutcome, outcomes) : pickedState;
  const setPicked = (next) => {
    setPickedState(next);
    onChartOutcomeChange?.(next === BOTH_OUTCOMES ? "both" : next);
  };
  const choice = picked === BOTH_OUTCOMES || outcomes.includes(picked) ? picked : BOTH_OUTCOMES;
  const both = split && choice === BOTH_OUTCOMES;
  const times = useMemo(
    () => (mode === "trades" ? tradeTimes(sheet?.columns, rows, split && !both ? choice : "") : []),
    [both, choice, mode, rows, sheet?.columns, split],
  );
  const fillFrom = flow?.filling && times.length ? Math.min(flow.from > 0 ? flow.from : times[0], times[0]) : null;
  const shownRanges = useMemo(
    () => (fillFrom != null ? ALL_RANGE : times.length ? rangesForCandles(times) : ranges),
    [fillFrom, ranges, times],
  );
  const [rangeState, setRangeState] = useState("All");
  const rangeLabel = chartTimeframe || rangeState;
  const setRangeLabel = (next) => {
    setRangeState(next);
    onChartTimeframeChange?.(next);
  };
  const range = shownRanges.find((item) => item.label === rangeLabel) || shownRanges[shownRanges.length - 1];
  const since = fillFrom ?? (times.length && range?.ms != null ? times[times.length - 1] - range.ms : null);
  const chartFlow = flow ? { ...flow, from: fillFrom ?? flow.from } : null;
  const lines = useMemo(
    () =>
      both
        ? outcomes.map((outcome) => ({
            outcome,
            points: tradesToCandles(sheet?.columns, rows, { outcome, since }).candles.map((candle) => ({ t: candle.t, price: candle.close })),
          }))
        : [],
    [both, outcomes, rows, sheet?.columns, since],
  );
  const windowed = useMemo(() => {
    if (both) return null;
    if (split) return tradesToCandles(sheet?.columns, rows, { outcome: choice, since });
    return since != null ? tradesToCandles(sheet?.columns, rows, { since }) : null;
  }, [both, choice, rows, sheet?.columns, since, split]);
  const name = mode === "ohlc" ? "Price" : units === "probability" || split ? "Last traded price" : "Yes";
  if (both) {
    return (
      <OutcomeLinesChart
        lines={lines.filter((line) => line.points.length)}
        picked={choice}
        onPick={setPicked}
        name={name}
        live={live}
        emptyLabel="This trades sheet has no price to chart yet."
        ranges={shownRanges}
        rangeValue={range?.label}
        onRangeChange={setRangeLabel}
        flow={chartFlow}
      />
    );
  }
  const shownCandles = windowed ? windowed.candles : candles;
  return (
    <MarketChart
      data={shownCandles}
      symbol={split ? choice : symbol}
      variant={mode === "ohlc" ? "candles" : "area"}
      name={name}
      units={units}
      volumeLabel={volumeLabel || (mode === "ohlc" ? "Volume fp" : "Count fp")}
      ranges={shownRanges}
      defaultRange="All"
      rangeValue={range?.label}
      onRangeChange={setRangeLabel}
      live={live}
      status={shownCandles.length ? "ready" : "empty"}
      emptyLabel={mode === "ohlc" ? "This candlestick sheet has no price bars yet." : "This trades sheet has no yes price to chart yet."}
      toolbar={split ? <OutcomeToggle outcomes={outcomes} value={choice} onChange={setPicked} /> : null}
      flow={chartFlow}
    />
  );
}

function OrderBookSheetChart({ sheet, rows, live, snapshot, onSnapshot, onFitHeight }) {
  const built = useMemo(() => rowsToOrderBook(sheet?.columns, rows), [rows, sheet?.columns]);
  const frames = useMemo(() => rowsToFramedBooks(sheet?.columns, rows), [rows, sheet?.columns]);
  const [outcome, setOutcome] = useState("");
  const active = frames.find((frame) => frame.outcome === outcome) || frames[0] || null;
  const saved = snapshot?.kind === "order-book" ? snapshot : null;
  const book = active || (built.bids.length || built.asks.length ? built : saved || built);
  const symbol = active?.outcome || sheetSymbol(sheet) || saved?.symbol || "";
  const levelCount = Math.max(
    built.bids.length + built.asks.length,
    ...frames.map((frame) => frame.bids.length + frame.asks.length),
    0,
  );
  const bookKey = `${book.bids.length}|${book.asks.length}|${book.bids[0]?.price}|${book.bids[0]?.size}|${book.asks[0]?.price}|${book.asks[0]?.size}|${book.bids[book.bids.length - 1]?.total ?? 0}|${book.asks[book.asks.length - 1]?.total ?? 0}`;
  const sentKey = useRef("");
  useEffect(() => {
    if (!levelCount || !onFitHeight) return;
    onFitHeight(orderBookBlockHeight(levelCount, { tabs: frames.length > 1 }));
  }, [frames.length, levelCount, onFitHeight]);
  useEffect(() => {
    if (live || (!book.bids.length && !book.asks.length) || sentKey.current === bookKey) return;
    sentKey.current = bookKey;
    onSnapshot?.({
      kind: "order-book",
      bids: book.bids,
      asks: book.asks,
      mid: book.mid,
      symbol,
    });
  }, [book, bookKey, live, onSnapshot, symbol]);

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
      {frames.length > 1 ? (
        <div className="flex shrink-0 items-center gap-1 px-2.5 pt-2">
          {frames.map((frame) => {
            const selected = frame.outcome === (active?.outcome || "");
            return (
              <button
                key={frame.outcome}
                type="button"
                onClick={() => setOutcome(frame.outcome)}
                className={cn(
                  "rounded-md px-2 py-0.5 font-mono text-[10px]",
                  selected
                    ? "bg-neutral-950 text-white dark:bg-white dark:text-neutral-950"
                    : "text-neutral-500 hover:bg-black/5 dark:hover:bg-white/8",
                )}
              >
                {frame.outcome}
              </button>
            );
          })}
        </div>
      ) : null}
      <OrderBookChart
        book={book}
        symbol={symbol}
        live={live}
        status={book.bids.length || book.asks.length ? "ready" : "empty"}
      />
    </div>
  );
}

function statCardEmpty(dataset) {
  if (dataset?.datasetType === "spread") return { title: "No spreads", description: "This pull has no spreads yet." };
  if (dataset?.datasetType === "tick_size") return { title: "No tick size", description: "This pull has no tick size yet." };
  if (dataset?.priceBasis === "midpoint") return { title: "No midpoint", description: "This pull has no midpoint yet." };
  if (dataset?.priceBasis === "trade") return { title: "No last trade", description: "This pull has no last trade yet." };
  return { title: "No market prices", description: "This pull has no priced outcomes yet." };
}

function MarketPriceStatCards({ sheet, dataset, onFitHeight }) {
  const cards = useMemo(() => snapshotStatCards(sheet, dataset), [dataset, sheet]);
  useEffect(() => {
    if (!onFitHeight || !cards.length) return;
    onFitHeight(statCardBlockHeight(cards.length));
  }, [cards.length, onFitHeight]);
  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <StatCards
        cards={cards}
        columns={1}
        status={cards.length ? "ready" : "empty"}
        className="px-3 py-3"
        empty={statCardEmpty(dataset)}
      />
    </div>
  );
}

function DepthSheetChart({ sheet, rows, live }) {
  const book = useMemo(() => rowsToOrderBook(sheet?.columns, rows), [rows, sheet?.columns]);
  const name = String(sheet?.pull?.marketTitle || sheet?.title || "Depth").trim();
  const symbol = String(sheet?.pull?.side || "").trim();
  return (
    <DepthChart
      book={book}
      symbol={symbol}
      name={name}
      live={live}
      status={book.bids.length || book.asks.length ? "ready" : "empty"}
    />
  );
}

const OUTCOME_LINE_COLORS = ["var(--spectrum-series-3)", "var(--spectrum-series-4)"];
const BOTH_OUTCOMES = "__both";

function OutcomeToggle({ outcomes, value, onChange }) {
  const options = [...outcomes, BOTH_OUTCOMES];
  return (
    <div role="group" aria-label="Outcomes to plot" className="inline-flex items-center rounded-full bg-black/[0.045] p-0.5 dark:bg-white/[0.07]">
      {options.map((option) => {
        const active = option === value;
        return (
          <button
            key={option}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option)}
            className={cn(
              "rounded-full px-2.5 py-1 font-mono text-[11px] leading-none tracking-wide transition-colors duration-200",
              active
                ? "bg-white text-neutral-950 shadow-sm ring-1 ring-black/[0.06] dark:bg-white/10 dark:text-white dark:ring-white/10"
                : "text-neutral-500 hover:text-neutral-800 dark:text-neutral-400",
            )}
          >
            {option === BOTH_OUTCOMES ? "Both" : option}
          </button>
        );
      })}
    </div>
  );
}

/**
 * One line per outcome. With more than one outcome the toggle picks Yes, No, or both,
 * and both draws each outcome as its own line.
 */
function OutcomeLinesChart({ lines, picked, onPick, name, fallbackSymbol = "", live, emptyLabel, ranges: fixedRanges, rangeValue, onRangeChange, flow = null }) {
  const split = lines.length > 1;
  const choice = picked === BOTH_OUTCOMES || lines.some((line) => line.outcome === picked) ? picked : BOTH_OUTCOMES;
  const shown = useMemo(
    () =>
      lines
        .map((line, index) => ({ ...line, color: OUTCOME_LINE_COLORS[index % OUTCOME_LINE_COLORS.length] }))
        .filter((line) => !split || choice === BOTH_OUTCOMES || line.outcome === choice),
    [choice, lines, split],
  );
  const main = shown[0] || null;
  const points = main?.points || [];
  const overlays = useMemo(
    () => (split ? shown.slice(1).map((line) => ({ id: line.outcome, label: line.outcome, points: line.points, color: line.color })) : []),
    [shown, split],
  );
  const ranges = useMemo(
    () => fixedRanges || rangesForCandles([...new Set(lines.flatMap((line) => line.points.map((point) => point.t)))].sort((a, b) => a - b)),
    [fixedRanges, lines],
  );
  const symbol = split ? (choice === BOTH_OUTCOMES ? "" : choice) : fallbackSymbol;
  return (
    <div className={cn("flex h-full min-h-0 min-w-0 flex-1 flex-col", seriesVarsClassName)}>
      <IndicatorChart
        points={points}
        overlays={overlays}
        indicators={[]}
        symbol={symbol}
        name={name}
        lineLabel={split && choice === BOTH_OUTCOMES ? main?.outcome || "" : ""}
        color={split && main ? main.color : ""}
        toolbar={split ? <OutcomeToggle outcomes={lines.map((line) => line.outcome)} value={choice} onChange={onPick} /> : null}
        ranges={ranges}
        defaultRange="All"
        rangeValue={rangeValue}
        onRangeChange={onRangeChange}
        live={live}
        status={points.length ? "ready" : "empty"}
        emptyLabel={emptyLabel}
        units="probability"
        curve="linear"
        flow={flow}
      />
    </div>
  );
}

function PriceHistorySheetChart({ sheet, live, chartOutcome, onChartOutcomeChange, chartTimeframe, onChartTimeframeChange }) {
  const lines = useMemo(() => priceHistoryLines(sheet).filter((line) => line.points.length), [sheet]);
  const outcomes = lines.map((line) => line.outcome);
  const [pickedState, setPickedState] = useState(BOTH_OUTCOMES);
  const picked = chartOutcome != null ? outcomeChoice(chartOutcome, outcomes) : pickedState;
  const setPicked = (next) => {
    setPickedState(next);
    onChartOutcomeChange?.(next === BOTH_OUTCOMES ? "both" : next);
  };
  const [rangeState, setRangeState] = useState("All");
  const rangeLabel = chartTimeframe || rangeState;
  return (
    <OutcomeLinesChart
      lines={lines}
      picked={picked}
      onPick={setPicked}
      rangeValue={rangeLabel}
      onRangeChange={(next) => {
        setRangeState(next);
        onChartTimeframeChange?.(next);
      }}
      name={String(sheet?.pull?.marketTitle || sheet?.title || "Price").trim()}
      fallbackSymbol={String(sheet?.pull?.side || priceHistoryOutcome(sheet) || "").trim()}
      live={live}
      emptyLabel="This price history has no points to chart yet."
    />
  );
}

const SUMMARY_VIEWS = new Set(["metric", "spec", "overview", "bars", "diverging", "quote", "quote-table"]);

export function SheetBlockChart({
  sheet,
  snapshot,
  onSnapshot,
  live = false,
  lastDelta = null,
  view = "",
  annotations = [],
  vizCustom = false,
  onViewChange,
  onOpenRow,
  onFitHeight,
  chartOutcome,
  onChartOutcomeChange,
  chartTimeframe,
  onChartTimeframeChange,
}) {
  const storedSheet = useReadyTradeSheet(sheet?.id);
  const fullSheet = usesHistoricalTradeSheet(sheet) ? storedSheet : null;
  const liveline = view === "liveline" || (!view && isPriceStreamSheet(sheet));
  const dataset = describeSheet(sheet);
  const columnIds = (sheet?.columns || []).map((column) => columnKey(column)).filter(Boolean);
  const resolved = dataset
    ? resolveVisualization(dataset, {
        userView: view,
        custom: Boolean(view) && !(usesStatCards(dataset) && !vizCustom),
        columnIds,
        // The view only asks whether there are none, one, or several.
        observations: countObservations(sheet, dataset, 2),
      })
    : null;
  // Explicit chartView or the default trades:one preset → shadcn SheetTradeLineChart.
  const tradeLine = view === "trade-line" || (!view && resolved?.view === "trade-line");
  const priceHistory = !liveline && !tradeLine && isPriceHistorySheet(sheet);
  const orderBook = !priceHistory && !tradeLine && (isOrderBookSheet(sheet) || snapshot?.kind === "order-book");
  const candle = !priceHistory && !tradeLine && !orderBook && (isCandleSheet(sheet) || snapshot?.mode === "ohlc");
  const trade =
    !priceHistory &&
    !tradeLine &&
    !orderBook &&
    !candle &&
    (isTradeSheet(sheet) || snapshot?.kind === "trade-market" || snapshot?.kind === "trade-price");
  const series = useMemo(
    () => (liveline || tradeLine || priceHistory || trade || candle || orderBook ? null : chartSeriesFromSheet(sheet)),
    [candle, liveline, orderBook, priceHistory, sheet, trade, tradeLine],
  );
  const seriesKey = series ? `${series.kind}|${series.data.length}|${series.data[0]?.label}|${series.data[series.data.length - 1]?.value}` : "";
  useEffect(() => {
    if (!series) return;
    const described = describeSheet(sheet);
    if (usesStatCards(described)) return;
    onSnapshot?.({
      kind: "sheet-series",
      seriesKind: series.kind,
      valueTitle: series.valueTitle,
      labelTitle: series.labelTitle,
      points: series.data,
    });
  }, [onSnapshot, series, seriesKey, sheet]);

  if (liveline) return <PriceLivelineChart sheet={sheet} live={live} />;
  if (tradeLine) {
    const toObjects = (matrix) =>
      (Array.isArray(matrix) ? matrix : []).map((cells) => {
        if (cells && typeof cells === "object" && !Array.isArray(cells)) return cells;
        const row = {};
        (sheet?.columns || []).forEach((column, index) => {
          if (column?.id) row[column.id] = Array.isArray(cells) ? cells[index] : "";
        });
        return row;
      });
    const liveObjects =
      Array.isArray(sheet?.records) && sheet.records.length ? sheet.records : toObjects(matrixFromCells(sheet));
    const storedObjects = fullSheet?.rows?.length ? toObjects(fullSheet.rows) : [];
    const rows = (live || sheet?.filling) && liveObjects.length ? liveObjects : storedObjects.length ? storedObjects : liveObjects;
    return (
      <SheetTradeLineChart
        sheet={sheet}
        live={live && liveObjects.length > 0}
        rows={rows}
        lastDelta={lastDelta}
        annotations={annotations}
        onTimeframeChange={(next) => onChartTimeframeChange?.(next === "all" ? "All" : next)}
      />
    );
  }
  if (resolved?.view === "stat-cards") {
    return <MarketPriceStatCards sheet={sheet} dataset={dataset} onFitHeight={onFitHeight} />;
  }
  if (resolved?.view === "treemap") {
    if (dataset?.datasetType === "markets" || dataset?.datasetType === "events" || dataset?.datasetType === "series") {
      return <VolumeTreemap sheet={sheet} dataset={dataset} onOpenRow={onOpenRow} />;
    }
    if (dataset?.datasetType === "holders") {
      return <HolderTreemap sheet={sheet} dataset={dataset} onOpenRow={onOpenRow} />;
    }
    return <PortfolioTreemap sheet={sheet} dataset={dataset} onOpenRow={onOpenRow} />;
  }
  if (resolved?.view === "portfolio") {
    return (
      <PnlPortfolioChart
        sheet={sheet}
        chartTimeframe={chartTimeframe}
        onChartTimeframeChange={onChartTimeframeChange}
      />
    );
  }
  if (resolved?.view === "activity-calendar") {
    return <ActivityCalendarChart sheet={sheet} />;
  }
  if (resolved?.view === "activity-stack") {
    return <ActivityStackChart sheet={sheet} />;
  }
  if (resolved?.view === "price") {
    return (
      <PriceHistorySheetChart
        sheet={sheet}
        live={live}
        chartOutcome={chartOutcome}
        onChartOutcomeChange={onChartOutcomeChange}
        chartTimeframe={chartTimeframe}
        onChartTimeframeChange={onChartTimeframeChange}
      />
    );
  }
  if (resolved?.view === "event-lines") {
    return <EventLinesChart sheet={sheet} dataset={dataset} />;
  }
  if (resolved?.view === "trade-volume") {
    return (
      <DatasetSummary
        sheet={sheet}
        dataset={{ ...dataset, fields: { ...dataset.fields, value: dataset.fields.size, label: dataset.fields.market } }}
        view={{ ...resolved, label: "Volume by market", noun: "markets" }}
      />
    );
  }
  if (resolved && SUMMARY_VIEWS.has(resolved.view)) {
    return <DatasetSummary sheet={sheet} dataset={dataset} view={resolved} limit={resolved.limit || 10} />;
  }
  if (resolved?.view === "table" || resolved?.view === "activity" || resolved?.view === "scatter") {
    return (
      <p className="px-3 text-[12px] text-muted-foreground">
        {resolved.view === "table"
          ? "This dataset stays in the table."
          : "These trades stay in the table. A time bucket is drawn once the sheet has one market and a price."}
      </p>
    );
  }

  if (priceHistory) {
    return (
      <PriceHistorySheetChart
        sheet={sheet}
        live={live}
        chartOutcome={chartOutcome}
        onChartOutcomeChange={onChartOutcomeChange}
        chartTimeframe={chartTimeframe}
        onChartTimeframeChange={onChartTimeframeChange}
      />
    );
  }

  if (resolved?.view === "trade-price" || trade) {
    const liveRows = matrixFromCells(sheet);
    const rows = (live || sheet?.filling) && liveRows.length ? liveRows : fullSheet?.rows?.length ? fullSheet.rows : liveRows;
    return (
      <TradeMarketChart
        sheet={sheet}
        rows={rows}
        live={live && liveRows.length > 0}
        snapshot={snapshot}
        onSnapshot={onSnapshot}
        mode="trades"
        flow={tradeFlow(sheet)}
        chartOutcome={chartOutcome}
        onChartOutcomeChange={onChartOutcomeChange}
        chartTimeframe={chartTimeframe}
        onChartTimeframeChange={onChartTimeframeChange}
      />
    );
  }

  if ((orderBook || resolved?.view === "order-book" || resolved?.view === "depth") && dataset?.datasetType !== "trades") {
    const rows = matrixFromCells(sheet);
    const depth = view === "depth" || resolved?.view === "depth";
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        {depth ? (
          <DepthSheetChart sheet={sheet} rows={rows} live={live} />
        ) : (
          <OrderBookSheetChart
            sheet={sheet}
            rows={rows}
            live={live}
            snapshot={snapshot}
            onSnapshot={onSnapshot}
            onFitHeight={onFitHeight}
          />
        )}
      </div>
    );
  }

  if (trade || candle) {
    const liveRows = matrixFromCells(sheet);
    const rows = (live || sheet?.filling) && liveRows.length ? liveRows : !candle && fullSheet?.rows?.length ? fullSheet.rows : liveRows;
    return (
      <TradeMarketChart
        sheet={sheet}
        rows={rows}
        live={live && liveRows.length > 0}
        snapshot={snapshot}
        onSnapshot={onSnapshot}
        mode={candle ? "ohlc" : "trades"}
        flow={tradeFlow(sheet)}
        chartOutcome={chartOutcome}
        onChartOutcomeChange={onChartOutcomeChange}
        chartTimeframe={chartTimeframe}
        onChartTimeframeChange={onChartTimeframeChange}
      />
    );
  }
  const drawn = series || (snapshot?.kind === "sheet-series" && snapshot.points?.length
    ? { data: snapshot.points, valueTitle: snapshot.valueTitle, labelTitle: snapshot.labelTitle, kind: snapshot.seriesKind || "bar", truncated: false }
    : null);
  if (!drawn) {
    return (
      <p className="px-3 text-[12px] text-muted-foreground">
        {sheet ? "This table has no numeric column to chart yet." : "The source table is no longer on this tab."}
      </p>
    );
  }

  const Chart = drawn.kind === "line" ? LineChart : BarChart;
  return (
    <div className="flex min-h-0 flex-1 flex-col px-2 pb-2">
      <p className="px-1 pb-1 text-[11px] text-muted-foreground">
        {drawn.valueTitle}
        {drawn.labelTitle ? ` by ${drawn.labelTitle}` : ""}
        {drawn.truncated ? " · first 80 rows" : ""}
      </p>
      <div className="min-h-0 flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <Chart data={drawn.data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="rgba(0,0,0,0.06)" />
            <XAxis dataKey="label" tick={{ fontSize: 10 }} interval="preserveStartEnd" minTickGap={24} />
            <YAxis
              tick={{ fontSize: 10 }}
              width={48}
              tickFormatter={(value) => new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(value)}
            />
            <Tooltip />
            {drawn.kind === "line" ? (
              <Line type="monotone" dataKey="value" name={drawn.valueTitle} stroke="#0d99ff" strokeWidth={2} dot={false} />
            ) : (
              <Bar dataKey="value" name={drawn.valueTitle} fill="#0d99ff" radius={[3, 3, 0, 0]} />
            )}
          </Chart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
