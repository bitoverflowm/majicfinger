/**
 * Shared native placement for manual integration runs and Jarvis.
 * Sheet descriptors, presentation flags, chart specs, and layout come from the
 * existing registry. This module does not invent a second chart mapping.
 */

import { stampDataset, columnKey } from "@/lib/visualizations/datasetDescriptor";
import {
  chartDesignForSheet,
  chartSpecsForSheet,
  presentationForRunSheet,
} from "@/lib/visualizations/sheetCharts";
import { forcedViewForDataset, isTableOnlyDatasetType } from "@/lib/visualizations/presentationOverrides";
import { layoutRunCharts, layoutRunSheets, recordsFromRows } from "@/components/dashboardComposer/integrationRunSheets";
import { CHART_CREATION_SOURCE } from "@/lib/chartSources";

const RANK_TABLE = Object.freeze({
  polymarket: { integrationId: "polymarket", table: "getMarkets" },
  kalshi: { integrationId: "kalshiLive", table: "markets" },
  kalshiLive: { integrationId: "kalshiLive", table: "markets" },
});

function nativeRankRows(identity, rows) {
  const list = Array.isArray(rows) ? rows : [];
  if (identity?.integrationId === "polymarket" && (identity.table === "getMarkets" || identity.table === "listMarkets")) {
    return list.map((row) => ({
      ...row,
      question: row.question || row.title || "",
      conditionId: row.conditionId || row.marketId || "",
      volume24hr: row.volume24hr ?? row.rankedValue ?? null,
    }));
  }
  if (identity?.integrationId === "kalshiLive" && identity.table === "markets") {
    return list.map((row) => ({
      ...row,
      ticker: row.ticker || row.marketId || "",
      yes_sub_title: row.yes_sub_title || row.title || "",
      volume_24h_fp: row.volume_24h_fp ?? row.volume24hr ?? row.rankedValue ?? null,
    }));
  }
  return list;
}

const KALSHI_TABLE = Object.freeze({
  markets: "markets",
  events: "events",
  series: "series",
  trades: "trades",
  orderbook: "orderbook",
  candlesticks: "candlesticks",
  leaderboard: "leaderboard",
});

function text(value) {
  return String(value || "").trim();
}

/**
 * Map an owned dataset record onto the same integration/table identity the
 * manual pull stamps, so describeSheet and chartSpecsForSheet can run.
 */
function datasetQuery(record) {
  if (record?.query && typeof record.query === "object") return record.query;
  if (typeof record?.query === "string") {
    const raw = record.query.trim();
    if (raw.startsWith("{")) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") return parsed;
      } catch {
        return {};
      }
    }
  }
  return {};
}

export function identityFromDatasetRecord(record) {
  const catalogId = text(record?.catalogId);
  const query = datasetQuery(record);
  const provenance = record?.provenance && typeof record.provenance === "object" ? record.provenance : {};

  if (catalogId.startsWith("research.rank_markets.")) {
    const venue = catalogId.slice("research.rank_markets.".length) || text(query.venue);
    const mapped = RANK_TABLE[venue] || RANK_TABLE.polymarket;
    return {
      integrationId: mapped.integrationId,
      table: mapped.table,
      pull: {
        lake: mapped.integrationId === "kalshiLive" ? "kalshi" : "polymarket",
        table: mapped.table,
        metric: query.metric || "",
        windowHours: query.measuredWindowHours ?? query.windowHours ?? null,
        requestedWindowHours: query.requestedWindowHours ?? null,
        qualified: Boolean(query.qualified),
        label: query.label || "",
        unit: query.unit || "",
      },
    };
  }

  if (catalogId === "historical.trades") {
    const queryText = typeof record?.query === "string" && !record.query.trim().startsWith("{")
      ? record.query.trim()
      : text(query.condition_id || query.ticker || query.market || query.query);
    const kalshi = Boolean(queryText) && !queryText.startsWith("0x");
    if (kalshi) {
      return {
        integrationId: "kalshiHistorical",
        table: "trades",
        pull: { lake: "kalshi", table: "trades", query: { ticker: queryText } },
      };
    }
    return {
      integrationId: "polymarket",
      table: "getTradesByMarket",
      pull: { lake: "polymarket", table: "getTradesByMarket", query: { condition_id: queryText } },
    };
  }

  const dot = catalogId.indexOf(".");
  if (dot > 0) {
    const integrationId = catalogId.slice(0, dot);
    const operation = catalogId.slice(dot + 1);
    if (integrationId === "kalshiLive" || integrationId === "kalshi") {
      return {
        integrationId: "kalshiLive",
        table: KALSHI_TABLE[operation] || operation,
        pull: { table: KALSHI_TABLE[operation] || operation, query },
      };
    }
    return {
      integrationId,
      table: operation,
      pull: {
        lake: integrationId === "kalshiLive" || integrationId === "kalshi" ? "kalshi" : integrationId,
        table: operation,
        query,
      },
    };
  }

  if (text(query.integrationId) && text(query.operation || query.table)) {
    return {
      integrationId: text(query.integrationId),
      table: text(query.operation || query.table),
      pull: { table: text(query.operation || query.table), query },
    };
  }

  if (text(provenance.integrationId) && text(provenance.table)) {
    return {
      integrationId: text(provenance.integrationId),
      table: text(provenance.table),
      pull: { table: text(provenance.table) },
    };
  }

  return { integrationId: "", table: "", pull: null };
}

const RAW_SHEET_COLUMN = /^(condition_id|conditionId|token_id|transaction_hash|proxy_wallet|timestamp_unix|marketId|slug|gammaId|association|causation|trade_id|url|ticker|contracts|usdNotional|marketTitle)$/i;
const SHEET_COLUMN_TITLES = Object.freeze({
  timestamp: "Time",
  market_title: "Market",
  marketTitle: "Market",
  market: "Market",
  title: "Market",
  question: "Market",
  venue: "Venue",
  side: "Side",
  outcome: "Outcome",
  price: "Price",
  size: "Size",
  rank: "Rank",
  volume24hr: "24h volume",
  volume_24h_fp: "24h volume",
  rankedValue: "Ranked value",
  oneDayPriceChange: "1-day price change",
  headline: "Headline",
  source: "Source",
  publishedAt: "Published",
  price_change: "Price change",
  price_change_window: "Change window",
  price_as_of: "Price as of",
  currentValue: "This window",
  baselineValue: "Prior window",
  ratio: "Ratio",
  unusual: "Unusual",
  reason: "Reason",
});

function sheetColumnWidth(id, width) {
  const key = String(id || "");
  const current = Number(width);
  const floor =
    key === "headline" ? 480
      : key === "market" || key === "title" || key === "question" || key === "market_title" || key === "marketTitle" || key === "reason" ? 360
        : key === "source" || key === "venue" || key === "side" || key === "outcome" ? 140
          : key === "publishedAt" || key === "price_as_of" || key === "timestamp" ? 240
            : key === "price_change_window" ? 168
              : key === "price_change" ? 120
                : 0;
  if (floor) return Number.isFinite(current) && current > floor ? current : floor;
  if (Number.isFinite(current) && current > 128) return current;
  return Number.isFinite(current) && current > 40 ? current : 128;
}

function presentColumn(column) {
  const id = String(column?.id || "");
  const rawTitle = String(column?.title || "").trim();
  const title = !rawTitle || rawTitle === id ? SHEET_COLUMN_TITLES[id] || id : rawTitle;
  return {
    id,
    title,
    width: sheetColumnWidth(id, column?.width),
    type: column?.type || "text",
    ...(RAW_SHEET_COLUMN.test(id) || column?.hidden ? { hidden: true } : {}),
  };
}

const NEWS_COLUMN_ORDER = ["headline", "price_change", "price_change_window", "price", "outcome", "venue", "price_as_of", "publishedAt", "source"];

function headlineColumnWidth(width, headline = "") {
  const fitted = Math.min(560, Math.max(480, Math.ceil(String(headline || "").length * 7.5) + 28));
  const current = Number(width);
  if (Number.isFinite(current) && current > fitted && current <= 560) return current;
  return fitted;
}

export function columnsFromDataset(record, rows) {
  const schema = Array.isArray(record?.schema) ? record.schema : [];
  const sample = Array.isArray(rows) && rows[0] && typeof rows[0] === "object" ? rows[0] : {};
  const source = schema.length
    ? schema
    : Object.keys(sample).map((id) => ({
        id,
        title: id,
        width: 128,
        type: typeof sample[id] === "number" ? "number" : "text",
      }));
  const longestHeadline = (Array.isArray(rows) ? rows : []).reduce((max, row) => Math.max(max, String(row?.headline || "").length), 0);
  const newsSheet = source.some((column) => column?.id === "headline") && source.some((column) => column?.id === "price_change");
  return source
    .map((column) => {
      const presented = presentColumn(column);
      if (presented.id === "headline") presented.width = headlineColumnWidth(column?.width, "x".repeat(longestHeadline));
      if (newsSheet && presented.id === "price") presented.width = 80;
      if (newsSheet && presented.id === "outcome") presented.width = 88;
      if (newsSheet && presented.id === "price_change") presented.width = 120;
      if (newsSheet && presented.id === "price_change_window") presented.width = 168;
      return presented;
    })
    .sort((a, b) => {
      const ai = NEWS_COLUMN_ORDER.indexOf(a.id);
      const bi = NEWS_COLUMN_ORDER.indexOf(b.id);
      if (ai === -1 && bi === -1) return 0;
      if (ai === -1) return 1;
      if (bi === -1) return -1;
      return ai - bi;
    });
}

export function draftSheetFromDataset({ record, rows, title, datasetId }) {
  const identity = identityFromDatasetRecord(record);
  const nativeRows = nativeRankRows(identity, rows);
  const columns = columnsFromDataset(
    nativeRows === rows ? record : { ...record, schema: null },
    nativeRows,
  );
  return {
    id: undefined,
    title: title || record?.query?.label || identity.table || "Sheet",
    columns,
    rows: nativeRows,
    keepAllRows: true,
    rowCount: nativeRows.length,
    datasetId: datasetId || record?.datasetId || "",
    integrationId: identity.integrationId,
    table: identity.table,
    pull: identity.pull,
    query: record?.query || null,
    provenance: {
      ...(record?.provenance && typeof record.provenance === "object" ? record.provenance : {}),
      catalogId: record?.catalogId || "",
      datasetId: datasetId || record?.datasetId || "",
      complete: record?.complete !== false,
      sources: record?.sources || [],
    },
    span: "full",
  };
}

export function nativeChartBlocksForSheet(sheet, { priorById } = {}) {
  const forced = forcedViewForDataset(sheet?.dataset);
  if (isTableOnlyDatasetType(sheet?.dataset?.datasetType)) return [];
  const specs = chartSpecsForSheet(sheet, forced || undefined);
  return specs.map((spec) => {
    const chartId = `chart-${sheet.id}-${spec.chartView || "view"}`;
    const prior = priorById?.get(chartId);
    const design = chartDesignForSheet(sheet, spec.chartView);
    return {
      ...(prior || {}),
      id: chartId,
      type: "chart",
      source: "sheet-chart",
      sourceSheetId: sheet.id,
      ...(sheet.datasetId ? { datasetId: sheet.datasetId } : {}),
      ...(spec.chartView ? { chartView: spec.chartView } : {}),
      title: spec.title,
      w: spec.w || 540,
      h: spec.h || 360,
      body: "",
      chartDesign: {
        ...design,
        options: { ...(design.options || {}), title: spec.title },
      },
    };
  });
}

function originBelow(existing) {
  const blocks = Array.isArray(existing) ? existing : [];
  if (!blocks.length) return 88;
  return blocks.reduce((max, block) => Math.max(max, (block.y || 0) + (block.h || 0) + 24), 88);
}

function occupiedIds(existing) {
  return new Set((existing || []).map((block) => String(block.id)));
}

/**
 * Place native sheets and their default charts using the same helpers as a
 * manual integration run. Existing blocks stay put; new blocks land below them.
 */
export function placeNativeSheets(drafts, options = {}) {
  const existing = Array.isArray(options.existing) ? options.existing : [];
  const originY = options.originY ?? originBelow(existing);
  const identified = (drafts || []).map((draft, index) => ({
    ...draft,
    id: draft.id || `sheet-native-${index + 1}-${String(draft.datasetId || draft.title || "sheet").slice(0, 24)}`,
  }));
  const placedSheets = layoutRunSheets(identified, {
    originY,
    ownerScope: options.ownerScope || "local",
    ...(Number.isFinite(options.halfW) ? { halfW: options.halfW } : {}),
    ...(Number.isFinite(options.halfH) ? { halfH: options.halfH } : {}),
    ...(Number.isFinite(options.fullH) ? { fullH: options.fullH } : {}),
    ...(Number.isFinite(options.gap) ? { gap: options.gap } : {}),
    ...(Number.isFinite(options.x0) ? { x0: options.x0 } : {}),
  });
  const used = occupiedIds(existing);
  const sheets = placedSheets.map((block) => {
    let id = String(block.id);
    if (used.has(id)) {
      let n = 2;
      while (used.has(`${id}-${n}`)) n += 1;
      id = `${id}-${n}`;
    }
    used.add(id);
    const stamped = stampDataset({ ...block, type: "sheet" });
    const presentation = presentationForRunSheet(stamped);
    return {
      ...stamped,
      id,
      ...(presentation ? { presentation } : {}),
    };
  });
  const chartsBySheet = new Map();
  const priorById = new Map(existing.map((block) => [block.id, block]));
  for (const sheet of sheets) {
    chartsBySheet.set(sheet.id, nativeChartBlocksForSheet(sheet, { priorById }));
  }
  const laid = layoutRunCharts(sheets, chartsBySheet, {
    chartsFirst: Boolean(options.chartsFirst),
    ...(Number.isFinite(options.gap) ? { gap: options.gap } : {}),
    ...(Number.isFinite(options.x0) ? { x0: options.x0 } : {}),
    ...(Number.isFinite(options.halfW) ? { halfW: options.halfW } : {}),
  });
  const charts = (laid.charts || []).map((chart) => {
    let id = String(chart.id);
    if (used.has(id)) {
      let n = 2;
      while (used.has(`${id}-${n}`)) n += 1;
      id = `${id}-${n}`;
    }
    used.add(id);
    return { ...chart, id, source: chart.source || "sheet-chart" };
  });
  return {
    sheets: laid.sheets,
    charts,
    blocks: [...laid.sheets, ...charts],
  };
}

export function nativeBlocksOverlap(blocks) {
  const list = Array.isArray(blocks) ? blocks : [];
  for (let i = 0; i < list.length; i += 1) {
    const a = list[i];
    const ax2 = (a.x || 0) + (a.w || 0);
    const ay2 = (a.y || 0) + (a.h || 0);
    for (let j = i + 1; j < list.length; j += 1) {
      const b = list[j];
      const bx2 = (b.x || 0) + (b.w || 0);
      const by2 = (b.y || 0) + (b.h || 0);
      const overlap = (a.x || 0) < bx2 && ax2 > (b.x || 0) && (a.y || 0) < by2 && ay2 > (b.y || 0);
      if (overlap) return true;
    }
  }
  return false;
}

export function editorChartFromNativeSheet(sheet, args = {}) {
  const forced = text(args.chartView);
  const specs = chartSpecsForSheet(sheet, forced || undefined);
  const spec = specs[0];
  if (args.type) return null;
  if (!spec) return null;
  return {
    spec,
    design: chartDesignForSheet(sheet, spec.chartView),
    source: spec.chartView ? "sheet-chart" : CHART_CREATION_SOURCE,
  };
}

export function recordsForNativeSheet(columns, rows) {
  return recordsFromRows(columns, rows);
}

export function sheetColumnIds(sheet) {
  return (sheet?.columns || []).map((column) => columnKey(column)).filter(Boolean);
}
