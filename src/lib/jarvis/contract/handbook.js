import { ENDPOINTS } from "@/components/integrationsView/integrationPlayground/integrations/polymarket/config";
import { KALSHI_LIVE_MARKET_STATUS_OPTIONS } from "@/lib/kalshiLive/marketsColumns";
import { JARVIS_CONTRACT_VERSION } from "./version.js";
import { KALSHI_VOLUME_WINDOWS, POLY_VOLUME_WINDOWS } from "../data/marketList.js";

export const JARVIS_HANDBOOK_VERSION = "1.2.0";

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
        historical: {
          integrations: ["polymarketHistorical", "kalshiHistorical", "kalshiHistoricalV2"],
          parameters: ["query", "condition_id", "ticker", "data_type", "start_utc", "end_utc", "limit", "markets_per_venue"],
          note: "Historical pulls use the existing materialize service and require a resolved market identity.",
        },
        unavailable: ["binance", "chainlink", "coinGecko", "twitter", "geckoDex", "wallStreetBets", "noaa", "spc", "novig"],
        refused: ["getTradesByMarket", "getTradesByUser", "getPricesHistory", "websocket operations", "outcomeOptimizedFormat"],
        liveVolume: "getLiveVolume is a playground operation. The configured Data API /live-volume route currently reports that v1 is retired, so the query returns unavailable instead of a volume.",
        note: "start_date and end_date filter market schedules. Trade min_ts and max_ts, and candlestick start_ts and end_ts, are observation bounds. fields projects returned columns after the pull.",
      },
      "data.query": {
        note: "Catalog preview. start_utc and end_utc are refused here because the preview resolver does not apply them.",
      },
      "data.materialize": {
        parameters: ["query", "condition_id", "ticker", "venue", "data_type", "start_utc", "end_utc", "limit", "markets_per_venue"],
        note: "Requires a market identity. markets_per_venue can include sibling markets from the same event. This is not an exchange-wide ranking.",
      },
      trades: {
        polymarketPlayground: trades,
        historical: "Historical trade pulls require a resolved market id and optional start_utc/end_utc. They are not an exchange-wide ranking.",
      },
    },
  };
}

export function handbookPromptText() {
  const handbook = buildOperationalHandbook();
  const rank = handbook.operations["research.rank_markets"];
  return [
    `Lychee operational handbook ${handbook.handbookVersion}.`,
    "Use research.search_markets only when the user supplied a market keyword, ticker, or name.",
    "Use research.list_markets to list or filter markets with venue and integration parameters.",
    "Use research.rank_markets for highest-volume, most-active, or price-change questions. Pass windowHours and metric from the request.",
    "Use data.integration_query for a live or historical integration operation and its own parameters. Do not substitute keyword search.",
    "Binance and Chainlink are manual live price streams. Their catalog datasets are still marked next, so do not invent a snapshot.",
    "Use data.materialize for time-bounded trades of a resolved market. data.query is a capped preview and does not apply start_utc.",
    `Supported Polymarket volume windows: lifetime volume, ${Object.keys(POLY_VOLUME_WINDOWS).join(", ")} hours.`,
    `Supported Kalshi volume windows: lifetime volume_fp, ${Object.keys(KALSHI_VOLUME_WINDOWS).join(", ")} hours.`,
    rank.unsupported,
    rank.units.polymarket,
    rank.units.kalshi,
    "Do not treat a failed tool call as user ambiguity. Do not repeat an identical failed call.",
    "Numerical claims must come from tool results, including the measurement field, unit, UTC window, and coverage.",
  ].join(" ");
}
