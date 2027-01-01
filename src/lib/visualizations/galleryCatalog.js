/**
 * Visualization gallery catalog.
 * Dataset views come from PRESETS and saved chart views so a newly approved
 * registry asset can appear without a second visual language.
 */

import { DATASET_TYPES } from "./datasetDescriptor.js";
import { GALLERY_SHEETS } from "./galleryFixtures.js";
import { PRESETS, savedChartViews } from "./presetRegistry.js";

const VIEW_COMPONENTS = {
  candles: "src/components/dashboardComposer/sheetBlockChart.jsx",
  "event-lines": "src/components/dashboardComposer/datasetChart.jsx",
  "trade-line": "src/components/dashboardComposer/sheetTradeLineChart.jsx",
  "trade-price": "src/components/dashboardComposer/sheetBlockChart.jsx",
  "trade-volume": "src/components/dashboardComposer/datasetChart.jsx",
  price: "src/components/dashboardComposer/sheetBlockChart.jsx",
  "order-book": "src/components/spectrumui/charts/order-book-chart.jsx",
  depth: "src/components/spectrumui/charts/depth-chart.jsx",
  "stat-cards": "src/components/spectrumui/charts/stat-cards.jsx",
  quote: "src/components/dashboardComposer/datasetChart.jsx",
  "quote-table": "src/components/dashboardComposer/datasetChart.jsx",
  metric: "src/components/dashboardComposer/datasetChart.jsx",
  overview: "src/components/dashboardComposer/datasetChart.jsx",
  bars: "src/components/dashboardComposer/datasetChart.jsx",
  diverging: "src/components/dashboardComposer/datasetChart.jsx",
  treemap: "src/components/dashboardComposer/volumeTreemapChart.jsx",
  portfolio: "src/components/dashboardComposer/pnlPortfolioChart.jsx",
  "activity-calendar": "src/components/dashboardComposer/activityCalendarChart.jsx",
  "activity-stack": "src/components/dashboardComposer/activityStackChart.jsx",
  activity: "src/components/dashboardComposer/sheetBlockChart.jsx",
  scatter: "src/components/dashboardComposer/sheetBlockChart.jsx",
  table: "src/components/dashboardComposer/dashboardSheetGrid.jsx",
  "visual-table": "src/components/dashboardComposer/visualTableView.jsx",
  liveline: "src/components/dashboardComposer/priceLivelineChart.jsx",
  "market-summary": "src/components/dashboardComposer/crossVenueMarketSummaryCard.jsx",
  spec: "src/components/dashboardComposer/datasetChart.jsx",
};

const SAVED_VIEW_SHEET = {
  liveline: "liveline",
  depth: "orderbook",
  "order-book": "orderbook",
  price: "price_history",
  candles: "candles",
  "event-lines": "candles:event",
  "trade-price": "trades:one",
  "trade-line": "trades:one",
  "trade-volume": "trades:many",
  "market-summary": "market-summary",
  metric: "open_interest",
  bars: "holders",
  diverging: "positions_closed",
  treemap: "markets",
  portfolio: "trader_pnl",
  "activity-calendar": "trader_activity",
  "activity-stack": "trader_activity",
  quote: "quote",
  "quote-table": "quote-table",
  "stat-cards": "quote:market",
  spec: "open_interest",
  overview: "markets:one",
  activity: "holder_trades",
  scatter: "holder_trades",
  "visual-table": "leaderboard",
  table: "data-sheet",
};

const EXTRA_ASSETS = [
  {
    id: "market-summary",
    label: "Market summary card",
    group: "Cards",
    registryKey: "market-summary",
    view: "market-summary",
    source: "SAVED_VIEWS",
    path: VIEW_COMPONENTS["market-summary"],
    sheetKey: "market-summary",
  },
  {
    id: "data-sheet",
    label: "Data sheet",
    group: "Sheets",
    registryKey: "table",
    view: "table",
    source: "SAVED_VIEWS",
    path: VIEW_COMPONENTS.table,
    sheetKey: "data-sheet",
  },
  {
    id: "rich-table-markets",
    label: "Rich Table · markets",
    group: "Sheets",
    registryKey: "visual-table",
    view: "visual-table",
    source: "SAVED_VIEWS",
    path: "src/components/dashboardComposer/catalogRichTableView.jsx",
    sheetKey: "markets",
  },
  {
    id: "rich-table-activity",
    label: "Rich Table · activity",
    group: "Sheets",
    registryKey: "visual-table",
    view: "visual-table",
    source: "SAVED_VIEWS",
    path: "src/components/dashboardComposer/activityRichTableView.jsx",
    sheetKey: "trader_activity",
  },
  {
    id: "visual-table-leaderboard",
    label: "Visual Table · leaderboard",
    group: "Sheets",
    registryKey: "visual-table",
    view: "visual-table",
    source: "SAVED_VIEWS",
    path: VIEW_COMPONENTS["visual-table"],
    sheetKey: "leaderboard",
  },
  {
    id: "holder-heatmap",
    label: "Holder heatmap",
    group: "Holders",
    registryKey: "holders",
    view: "holder-heatmap",
    source: "holder",
    path: "src/components/terminals/holder/holderHeatmap.jsx",
    sheetKey: "",
  },
  {
    id: "holder-table",
    label: "Holders table",
    group: "Holders",
    registryKey: "holders",
    view: "holder-table",
    source: "holder",
    path: "src/components/terminals/holder/holderHoldersTable.jsx",
    sheetKey: "",
  },
  {
    id: "holder-supply",
    label: "Holder supply",
    group: "Holders",
    registryKey: "holders",
    view: "holder-supply",
    source: "holder",
    path: "src/components/terminals/holder/holderSupplyPanels.jsx",
    sheetKey: "",
  },
  {
    id: "holder-entry",
    label: "Holder entry histogram",
    group: "Holders",
    registryKey: "holders",
    view: "holder-entry",
    source: "holder",
    path: "src/components/terminals/holder/holderEntryHistogram.jsx",
    sheetKey: "",
  },
  {
    id: "holder-scores",
    label: "Holder skill scores",
    group: "Holders",
    registryKey: "holders",
    view: "holder-scores",
    source: "holder",
    path: "src/components/terminals/holder/holderScoreDistribution.jsx",
    sheetKey: "",
  },
];

function groupForPreset(key, view) {
  if (view === "stat-cards" || view === "metric" || view === "overview" || view === "quote" || view === "quote-table") return "Cards";
  if (view === "order-book" || view === "depth") return "Order books";
  if (key === "holders" || key === "holder_trades" || key.startsWith("trader_") || key.startsWith("positions_") || key === "leaderboard" || key === "biggest_wins") {
    return "Holders";
  }
  return "Charts";
}

function pathForView(view, datasetType) {
  if (view === "treemap" && datasetType === "trader_positions") {
    return "src/components/dashboardComposer/portfolioTreemapChart.jsx";
  }
  if (view === "treemap" && datasetType === "holders") {
    return "src/components/dashboardComposer/holderTreemapChart.jsx";
  }
  return VIEW_COMPONENTS[view] || "src/components/dashboardComposer/sheetBlockChart.jsx";
}

/**
 * @returns {Array<{
 *   id: string,
 *   label: string,
 *   group: string,
 *   registryKey: string,
 *   view: string,
 *   source: string,
 *   path: string,
 *   sheetKey: string,
 * }>}
 */
export function galleryEntries() {
  const seenViews = new Set();
  const entries = [];

  for (const [key, preset] of Object.entries(PRESETS)) {
    seenViews.add(preset.view);
    entries.push({
      id: `preset:${key}`,
      label: preset.label,
      group: groupForPreset(key, preset.view),
      registryKey: key,
      view: preset.view,
      source: "PRESETS",
      path: pathForView(preset.view, key.split(":")[0]),
      sheetKey: GALLERY_SHEETS[key] ? key : "",
    });
  }

  for (const view of savedChartViews()) {
    if (seenViews.has(view)) continue;
    if (EXTRA_ASSETS.some((asset) => asset.view === view && asset.source === "SAVED_VIEWS")) continue;
    entries.push({
      id: `saved:${view}`,
      label: view,
      group: view === "order-book" || view === "depth" ? "Order books" : view === "stat-cards" ? "Cards" : "Charts",
      registryKey: view,
      view,
      source: "SAVED_VIEWS",
      path: pathForView(view),
      sheetKey: SAVED_VIEW_SHEET[view] || "",
    });
    seenViews.add(view);
  }

  for (const extra of EXTRA_ASSETS) {
    if (entries.some((entry) => entry.id === extra.id)) continue;
    entries.push(extra);
  }

  return entries;
}

export function galleryDatasetTypes() {
  return [...DATASET_TYPES];
}

export function gallerySheetFor(entry) {
  if (!entry?.sheetKey) return null;
  if (entry.sheetKey === "liveline") return null;
  if (entry.sheetKey === "data-sheet") return null;
  if (entry.sheetKey === "market-summary") return null;
  return GALLERY_SHEETS[entry.sheetKey] || null;
}
