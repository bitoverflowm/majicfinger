import { ENDPOINTS } from "@/components/integrationsView/integrationPlayground/integrations/polymarket/config";
import { KALSHI_LIVE_MARKET_STATUS_OPTIONS } from "@/lib/kalshiLive/marketsColumns";
import { FORMULA_FUNCTIONS, FORMULA_CATALOG_EXTRA, FORMULA_REFERENCE_NOTES } from "@/lib/columnFormula";
import { priceStreamFeeds, priceStreamPairs, PRICE_STREAM_SOCKET_URL } from "@/lib/priceStreams";
import { JARVIS_CONTRACT_VERSION } from "./version.js";
import { KALSHI_VOLUME_WINDOWS, POLY_VOLUME_WINDOWS } from "../data/marketList.js";

export const JARVIS_HANDBOOK_VERSION = "1.4.1";

function endpointSummary(query) {
  const endpoint = ENDPOINTS.find((row) => row.query === query);
  if (!endpoint) return null;
  return summarizeEndpoint(endpoint);
}

function summarizeEndpoint(endpoint) {
  return {
    query: endpoint.query,
    name: endpoint.name,
    description: endpoint.description,
    broken: Boolean(endpoint.broken),
    hidden: Boolean(endpoint.hidden),
    websocket: Boolean(endpoint.wsType),
    parameters: (endpoint.params || []).map((param) => ({
      key: param.key,
      required: Boolean(param.required),
      type: param.type,
      default: param.default ?? null,
      hint: param.hint || null,
    })),
    responseFields: endpoint.responseFields || [],
  };
}

function streamSummary(integrationId) {
  return {
    integrationId,
    transport: "client_websocket",
    socketUrl: PRICE_STREAM_SOCKET_URL,
    operations: ["describe", "feeds", "stream"],
    unavailableOperations: ["snapshot", "prices"],
    feeds: priceStreamFeeds(integrationId).map((feed) => ({
      id: feed.id,
      topic: feed.topic,
      label: feed.label,
      windowSeconds: feed.windowSeconds,
    })),
    pairs: priceStreamPairs(integrationId).map((pair) => pair.id),
    columns: ["time", "symbol", "price"],
    note: "Manual Binance and Chainlink sheets subscribe on the browser socket. describe returns those parameters. A one-shot snapshot is not available.",
  };
}

/**
 * Versioned operational handbook derived from canonical Lychee integration
 * definitions. Semantic notes are limited to measurement meaning the source
 * fields do not name themselves.
 */
export function buildOperationalHandbook() {
  const listMarkets = endpointSummary("listMarkets");
  const listEvents = endpointSummary("listEvents");
  const trades = endpointSummary("getTradesByMarket");
  return {
    handbookVersion: JARVIS_HANDBOOK_VERSION,
    contractVersion: JARVIS_CONTRACT_VERSION,
    sources: [
      "src/components/integrationsView/integrationPlayground/integrations/polymarket/config.js",
      "src/lib/kalshiLive/marketDiscovery.js",
      "src/lib/kalshiLive/fetchKalshiLiveFeaturedMarkets.js",
      "src/lib/mcp/data/historical.js",
      "src/lib/columnFormula.js",
      "src/lib/priceStreams.js",
      "src/lib/sheetFunctionColumn.js",
    ],
    operations: {
      "research.search_markets": {
        useWhen: "The user named a market, event, ticker, or topic to find.",
        notWhen: "The user asked for highest volume, most active, or a ranking with no keyword.",
        required: ["query"],
        parameters: ["query", "venue", "status", "eventId", "limit"],
      },
      "research.list_markets": {
        useWhen: "The user wants markets listed or filtered with integration parameters and no keyword.",
        canonical: {
          polymarket: listMarkets,
          kalshi: {
            operation: "GET /markets discovery",
            parameters: [
              "status",
              "eventTicker",
              "seriesTicker",
              "tickers",
              "limit",
              "cursor",
              "minCreatedTs",
              "maxCreatedTs",
              "minCloseTs",
              "maxCloseTs",
            ],
            statusValues: KALSHI_LIVE_MARKET_STATUS_OPTIONS,
            volumeSort: false,
          },
        },
      },
      "research.rank_markets": {
        useWhen: "The user asked for highest volume, most active, or largest price-change markets over a stated window.",
        convenience: "Ranking delegates to the same list and discovery builders. It is optional. The same result can be composed from source order, then filter, sort, and limit, with coverage labeled.",
        priceChangeWindows: { polymarketHours: [1, 24, 168, 720, 8760], kalshi: "previous_price_dollars is not a price-change window" },
        parameters: ["venue", "windowHours", "metric", "limit", "includeQualifiedAlternative", "timeZone"],
        supportedWindows: {
          polymarket: { lifetime: "volume", ...POLY_VOLUME_WINDOWS },
          kalshi: { lifetime: "volume_fp", ...KALSHI_VOLUME_WINDOWS },
        },
        unsupported:
          "A requested hour window that is not one of those fields is not ranked by substituting volume24hr, lifetime volume, or created time. Report the limitation and a labeled alternative.",
        units: {
          polymarket: "Gamma volume fields are Polymarket USD volume.",
          kalshi: "Kalshi volume_fp and volume_24h_fp are fixed-point contract volume, not the same unit as Polymarket USD volume.",
        },
      },
      "research.search_events": {
        canonical: listEvents,
        note: "Current event search applies query, venue, and limit. Category and date-window arguments are rejected until the search service applies them.",
      },
      "data.integration_query": {
        useWhen: "The user wants the same operation and parameters a person sets in a live or historical integration panel.",
        polymarket: ENDPOINTS.map(summarizeEndpoint),
        kalshiLive: {
          markets: ["status", "eventTicker", "seriesTicker", "tickers", "limit", "cursor", "minCreatedTs", "maxCreatedTs", "minUpdatedTs", "maxUpdatedTs", "minCloseTs", "maxCloseTs", "minSettledTs", "maxSettledTs", "mveFilter"],
          events: ["status", "seriesTicker", "tickers", "limit", "cursor", "minCloseTs", "minUpdatedTs", "withNestedMarkets"],
          market: ["ticker"],
          event: ["ticker", "withNestedMarkets"],
          series: ["category", "tag", "includeVolume", "includeProductMetadata", "minUpdatedTs", "cursor"],
          trades: ["ticker", "limit", "cursor", "min_ts", "max_ts"],
          orderbook: ["ticker", "depth"],
          candlesticks: ["market_tickers", "start_ts", "end_ts", "period_interval", "include_latest_before_start"],
          leaderboard: ["metric_name", "time_period", "category", "limit"],
        },
        binance: streamSummary("binance"),
        chainlink: streamSummary("chainlink"),
        historical: {
          integrations: ["polymarketHistorical", "kalshiHistorical", "kalshiHistoricalV2"],
          parameters: ["query", "condition_id", "ticker", "data_type", "start_utc", "end_utc", "limit", "markets_per_venue"],
          note: "Historical pulls use the existing materialize service and require a resolved market identity.",
        },
        unavailable: ["coinGecko", "twitter", "geckoDex", "wallStreetBets", "noaa", "spc", "novig"],
        refused: ["getTradesByMarket", "getTradesByUser", "getPricesHistory", "websocket operations", "outcomeOptimizedFormat"],
        liveVolume: "getLiveVolume is a playground operation. The configured Data API /live-volume route currently reports that v1 is retired, so the query returns unavailable instead of a volume.",
        note: "start_date and end_date filter market schedules. Trade min_ts and max_ts, and candlestick start_ts and end_ts, are observation bounds. fields projects returned columns after the pull. Polymarket listMarkets and listEvents, and Kalshi markets, use the same query builders as research.list_markets.",
      },
      "data.query": {
        note: "Catalog preview. start_utc and end_utc are refused here because the preview resolver does not apply them.",
      },
      "data.materialize": {
        parameters: ["query", "condition_id", "ticker", "venue", "data_type", "start_utc", "end_utc", "limit", "markets_per_venue"],
        note: "Requires a market identity. markets_per_venue can include sibling markets from the same event. This is not an exchange-wide ranking.",
      },
      "data.filter": {
        parameters: ["datasetId", "columnId", "op", "value", "predicates", "selectColumns"],
        note: "Filters an owned dataset. Coverage stays that of the source pull.",
      },
      "data.sort": {
        parameters: ["datasetId", "columnId", "direction", "limit"],
        note: "Sorts a retrieved dataset. An incomplete source stays incomplete. This is not an exchange-wide ranking.",
      },
      "data.join": {
        parameters: ["leftDatasetId", "rightDatasetId", "leftKey", "rightKey"],
      },
      "data.aggregate": {
        parameters: ["datasetId", "groupBy", "metrics"],
        note: "Groups and aggregates owned rows. Methodology is the group keys and metric operators.",
      },
      "data.derive": {
        parameters: ["datasetId", "formula", "columnId", "title"],
        note: "Evaluates columnFormula against dataset column ids and stores the formula in dataset provenance. Materialize the result with sheets.derive or sheets.create when the user needs an editable sheet formula.",
      },
      "sheets.create": {
        parameters: ["title", "datasetId", "columns", "records"],
        note: "When datasetId is set and records are omitted, the sheet loads the owned dataset rows. Native placement stamps the dataset descriptor, presentation, and default charts from the existing visualization registry. A successful sheet must have a positive rowCount when bound to a dataset.",
      },
      presentation: {
        note: "Do not guess chart type or field mapping. Native placement resolves defaults from datasetDescriptor, presetRegistry, and sheetCharts. Explicit user chart type or style overrides those defaults.",
        handbook: "docs/JARVIS_PRESENTATION_HANDBOOK.md",
        version: "1.0.0",
      },
      pulse: {
        note: "Pulse preferences are read and written with pulse.read_preferences and pulse.write_preferences. Narrow preferences are eligibility filters. Automatic briefings use labeled 24h snapshots when a requested interval has no exact volume field.",
      },
      canvas: {
        default:
          "When a dashboard is open and the user asks to retrieve, rank, or analyze tabular data, materialize populated sheets and appropriate charts on the active project without waiting for a separate place-on-dashboard request. Reuse datasetId values from research.rank_markets or other data tools. Do not ask permission for trivial formatting such as title abbreviations.",
        verify:
          "After sheets.create or charts.create, confirm rowCount, dataset binding, and clientApplied true from the tool result. If clientApplied is false or status is partial, do not tell the user the sheet or chart is visible. Say the revision is saved and the open dashboard still needs to apply it. Do not instruct a refresh after a normal action.",
      },
      "sheets.derive": {
        parameters: ["sheetId", "formula", "columnId", "title", "sheetTitle", "placement", "tabName"],
        placement: {
          column: "Add the calculated column to the existing sheet.",
          sheet: "Create a derived sheet on the same tab and leave the source sheet unchanged.",
          tab: "Create a research tab with the derived sheet.",
        },
        defaultPlacement: "sheet",
        persistence: "Computed values are stored with enrichment.operation function and enrichment.detail.formula, matching manual function columns. Recalc is snapshot. Editing a source cell on that sheet, or a live row commit, recomputes the column with columnFormula.",
      },
      "sheets.formula": {
        parameters: ["sheetId", "columnId", "row", "formula"],
        note: "Writes one cell formula. Live cell formulas use the sheet formula runtime. WHERE sugar stays on the column formula path.",
      },
      "sheets.bucket": {
        parameters: ["sheetId", "bucketColumn", "valueColumn", "op", "bucketMode"],
        note: "Buckets or time-aligns sheet rows with the existing bucket operation.",
      },
      trades: {
        polymarketPlayground: trades,
        historical: "Historical trade pulls require a resolved market id and optional start_utc/end_utc. They are not an exchange-wide ranking.",
        units: {
          polymarket: "Polymarket trade price is a probability in dollars per share. Size is shares. Notional is Price * Size.",
          kalshi: "Kalshi trade price and count use the venue fields on that tape. Do not treat Kalshi count as Polymarket USD size without checking the returned columns.",
        },
      },
      formulas: {
        engine: "columnFormula",
        runtimeFunctions: FORMULA_FUNCTIONS,
        catalogOnlyFunctions: FORMULA_CATALOG_EXTRA.map((item) => ({
          name: item.name,
          format: item.format,
          available: false,
          reason: "Listed in the equations catalog. The columnFormula parser rejects this name until the Formualizer path evaluates it.",
        })),
        patterns: FORMULA_REFERENCE_NOTES,
        references: "Sheet formulas address column titles. Dataset derive addresses column ids. Cross-sheet refs use 'Sheet'!Column. Cell refs use Column[2].",
        missingValues: "Missing operands stay missing in add, subtract, multiply, divide, and power. Division by zero returns null. SUM skips blank cells. Row errors become null.",
        aggregates: "SUM(Size), AVERAGE(Size), MIN(Size), and MAX(Size) total that column. SUM(Yes price, Size) adds those columns on the same row. WHERE totals matching rows and broadcasts the total.",
        rules: [
          "Inspect columns, types, and units before writing a formula.",
          "Validate the formula with the native evaluator. Do not calculate the result in the reply.",
          "Persist the equation on the sheet. Do not store only computed numbers.",
          "Do not use eval, SQL, or generated code.",
        ],
      },
    },
  };
}

export function handbookPromptText({ families } = {}) {
  const handbook = buildOperationalHandbook();
  const rank = handbook.operations["research.rank_markets"];
  const formulas = handbook.operations.formulas;
  const open = Array.isArray(families) && families.length ? ` Open families this step: ${families.join(", ")}.` : "";
  return [
    open,
    `Lychee operational handbook ${handbook.handbookVersion}.`,
    "Use research.search_markets only when the user supplied a market keyword, ticker, or name.",
    "Use research.list_markets or data.integration_query to list or filter markets with venue and integration parameters, including order, filters, dates, fields, and limits.",
    "research.rank_markets is an optional convenience for highest-volume, most-active, or price-change questions. Pass windowHours and metric from the request. The same question can be composed from source sorting plus filter, sort, and limit.",
    "Use data.integration_query for a live or historical integration operation and its own parameters. Do not substitute keyword search.",
    "Binance and Chainlink are manual live price streams. Use data.integration_query with operation describe to read pairs, feeds, and the socket. Do not invent a snapshot.",
    "Compose analysis from data.filter, data.sort, data.join, data.derive, data.aggregate, sheets.bucket, sheets.derive, and charts. Keep dataset ids. Label incomplete coverage. Sorting a retrieved page is not an exchange-wide ranking.",
    "Use data.materialize for time-bounded trades of a resolved market. data.query is a capped preview and does not apply start_utc, except news sources which filter publication timestamps.",
    "Use data.query with sourceId lychee.newsPulse for the live matched headline feed. Use data.query with sourceId news.archive and a query for keyword headline search. research.search_events searches markets and events, not headlines.",
    "Inspect sheet columns and units, compose a columnFormula expression, validate it, and apply sheets.derive. The formula stays on the sheet. Default placement is a derived sheet. Use placement column or tab when the user chooses.",
    `Executable formula functions: ${formulas.runtimeFunctions.map((item) => item.name).join(", ")}.`,
    `Catalog-only functions that the parser rejects: ${formulas.catalogOnlyFunctions.map((item) => item.name).join(", ")}.`,
    "Patterns include Price * Size, Size / SUM(Size), SUM(Size WHERE Outcome = B2), and 'Sheet'!Column. SUM(Size) totals the column. SUM of two columns adds them on the same row.",
    "Polymarket notional uses price times size. Kalshi historical trades store yes price in dollars and size in contracts, so dollar notional is price times size. Raw Kalshi live trades use the returned price and count fields. Missing scalar operands stay missing. Division by zero returns null.",
    `Supported Polymarket volume windows: lifetime volume, ${Object.keys(POLY_VOLUME_WINDOWS).join(", ")} hours.`,
    `Supported Kalshi volume windows: lifetime volume_fp, ${Object.keys(KALSHI_VOLUME_WINDOWS).join(", ")} hours.`,
    handbook.operations.canvas.default,
    handbook.operations.canvas.verify,
    "research.rank_markets persists each venue ranking as an owned dataset with datasetId for sheets.create.",
    "sheets.create uses the same native descriptor, presentation, layout, and chart defaults as a manual integration run. Do not ask the user to place results after a substantive research pull.",
    "charts.create without an explicit type uses the sheet native chart spec. A market-summary sheet stays a market card.",
    "Do not claim Kalshi exchange-wide ranking rows unless rank_markets returned a Kalshi block with rowCount and a live dataset.",
    rank.unsupported,
    rank.units.polymarket,
    rank.units.kalshi,
    "Do not treat a failed tool call as user ambiguity. Do not repeat an identical failed call.",
    "Numerical claims must come from tool results, including the measurement field, unit, UTC window, and coverage.",
    "A successful tool call or an empty sheet is not completion. Continue until the requested populated sheet, chart, or a genuine blocker exists.",
    "Follow-ups such as plot that operate on the preceding owned datasetId. Do not invent sample rows.",
    "Use research playbooks as optional methods. Compose validated capabilities when no playbook fits. A large number alone is not an anomaly. Compare equivalent windows. Temporal news association is not causation. Cross-venue last-price gaps are not executable arbitrage.",
    "Do not ask for a search keyword when the objective is a listing, ranking, or filter.",
    "Call tool.discover with a family name to expand another family. Expanding one family does not remove the others.",
  ].filter(Boolean).join(" ");
}
