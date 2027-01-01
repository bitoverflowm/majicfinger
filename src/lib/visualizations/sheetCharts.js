import { defaultOrderBookCharts, isOrderBookSheet } from "@/components/dashboardComposer/orderBookLadder";
import { columnKey, countObservations, describeSheet, sheetRecords } from "@/lib/visualizations/datasetDescriptor";
import { statCardBlockHeight } from "@/lib/visualizations/marketPriceCards";
import { defaultActivityCharts } from "@/lib/visualizations/activityCharts";
import { resolveVisualization } from "@/lib/visualizations/presetRegistry";
import { isPriceStreamSheet } from "@/lib/priceStreams";
import { getChartType } from "@/lib/chartDesign";
import { forcedViewForDataset, isTableOnlyDatasetType } from "@/lib/visualizations/presentationOverrides";

/** Views that stay on the sheet. They are not spawned as chart blocks. */
const SHEET_ONLY = new Set(["", "table", "activity", "scatter", "visual-table"]);

/**
 * Place Kalshi/Poly market summaries render Markets Terminal MarketStatsCard
 * instead of Glide. Prefer stamped `presentation`; fall back to pull/table.
 * @param {object | null | undefined} sheet
 */
export function isMarketCardSheet(sheet) {
  if (!sheet || typeof sheet !== "object") return false;
  if (String(sheet.presentation || "").trim() === "market-card") return true;
  if (String(sheet.pull?.chartView || "").trim() === "market-summary") return true;
  const tableId = String(sheet.table || sheet.pull?.table || "").trim();
  return tableId === "market-summary";
}

/**
 * Presentation to stamp when laying out a run sheet (keeps summary cards rich).
 * @param {object | null | undefined} sheet
 */
export function presentationForRunSheet(sheet) {
  const presentation = String(sheet?.presentation || "").trim();
  if (presentation) return presentation;
  return isMarketCardSheet(sheet) ? "market-card" : "";
}

/**
 * The default chart blocks for one sheet.
 * Activity and order books open their pair. A table-only sheet opens none.
 * @param {object | null | undefined} sheet
 * @param {string} [forcedView]
 * @returns {Array<{ chartView: string, title: string, w: number, h: number }>}
 */
export function chartSpecsForSheet(sheet, forcedView) {
  const dataset = describeSheet(sheet);
  const resolved = resolveVisualization(dataset, {
    columnIds: (sheet?.columns || []).map((column) => columnKey(column)).filter(Boolean),
    observations: dataset ? countObservations(sheet, dataset, 2) : undefined,
  });
  const base = String(sheet?.title || "Sheet").replace(/\s+chart$/, "").trim() || "Sheet";
  const requested = String(forcedView || sheet?.pull?.chartView || forcedViewForDataset(dataset) || "").trim();
  if (isTableOnlyDatasetType(dataset?.datasetType)) return [];
  // Markets Terminal summary cards live on the sheet body (presentation), not as chart blocks.
  if (isMarketCardSheet(sheet) || requested === "market-summary") {
    return [];
  }
  if ((!requested && isPriceStreamSheet(sheet)) || requested === "liveline") {
    return [{ chartView: "liveline", title: `${base} chart`, w: 680, h: 440 }];
  }
  // Default single-market trades → shadcn trade-line (Kalshi↔Poly / Related Place), not Spectrum trade-price.
  if (requested === "trade-line" || (!requested && resolved?.view === "trade-line")) {
    // Prefer a tall trade-line so Place charts-first rows read as the rich primary view.
    return [{ chartView: "trade-line", title: `${base} chart`, w: 820, h: 460 }];
  }
  const orderBook = !requested && (dataset?.datasetType === "orderbook" || isOrderBookSheet(sheet));
  if (!requested && dataset?.datasetType === "trader_activity") return defaultActivityCharts(base);
  if (orderBook) return defaultOrderBookCharts(base);
  const chartView = requested || (resolved.view === "table" ? "" : resolved.view);
  if (!requested && SHEET_ONLY.has(chartView)) return [];
  // One-row Find markets (and other markets:one) resolve to overview. Keep that
  // on the sheet — do not place the "… chart" / OVERVIEW card on the canvas.
  if (!requested && chartView === "overview" && dataset?.datasetType === "markets") return [];
  const statCards = chartView === "stat-cards";
  const columnIds = new Set((sheet?.columns || []).map((column) => columnKey(column)));
  const outcomeTrades =
    columnIds.has("outcome") ||
    (columnIds.has("yes_price") && columnIds.has("no_price")) ||
    (columnIds.has("yes_price_dollars") && columnIds.has("no_price_dollars"));
  const outcomeLines = chartView === "price" || (chartView === "trade-price" && (String(sheet?.table || "") === "getTradesByMarket" || outcomeTrades));
  return [
    {
      chartView,
      title: statCards
        ? `${base} stats card`
        : chartView === "order-book" && /^order\s*books?/i.test(base)
          ? base
          : `${base} chart`,
      w: chartView === "portfolio" ? 680 : outcomeLines ? 820 : 540,
      h: chartView === "portfolio" ? 560 : outcomeLines ? 500 : statCards ? statCardBlockHeight(sheetRecords(sheet).length) : 360,
    },
  ];
}

/** Chart-editor type for the default view a sheet already uses. */
const EDITOR_TYPE_BY_VIEW = {
  "": "bar",
  bars: "bar",
  bar: "bar",
  diverging: "bar",
  "trade-volume": "bar",
  "activity-stack": "bar",
  treemap: "bar",
  line: "line",
  "trade-line": "line",
  "event-lines": "line",
  liveline: "liveline",
  price: "price",
  "trade-price": "price",
  candles: "candlestick",
  "order-book": "orderbook",
  depth: "depth",
  portfolio: "portfolio",
  "activity-calendar": "calendar",
  "stat-cards": "stats",
  metric: "stats",
  quote: "stats",
  overview: "stats",
};

/**
 * The chart the editor should open with for this sheet.
 * Uses the sheet's existing default view, and a bar chart when the sheet has none.
 * @param {object | null | undefined} sheet
 * @param {string} [forcedView]
 */
export function chartDesignForSheet(sheet, forcedView) {
  const specs = chartSpecsForSheet(sheet, forcedView);
  const view = specs[0]?.chartView ?? "";
  const type = EDITOR_TYPE_BY_VIEW[view] || "bar";
  const def = getChartType(type) || getChartType("bar");
  return {
    type: def.id,
    style: def.styles[0].id,
    mapping: {},
    options: {},
  };
}
