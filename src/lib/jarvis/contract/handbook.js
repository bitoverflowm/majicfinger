import { ENDPOINTS } from "@/components/integrationsView/integrationPlayground/integrations/polymarket/config";
import { KALSHI_LIVE_MARKET_STATUS_OPTIONS } from "@/lib/kalshiLive/marketsColumns";
import { JARVIS_CONTRACT_VERSION } from "./version.js";
import { KALSHI_VOLUME_WINDOWS, POLY_VOLUME_WINDOWS } from "../data/marketList.js";

export const JARVIS_HANDBOOK_VERSION = "1.1.0";

function endpointSummary(query) {
  const endpoint = ENDPOINTS.find((row) => row.query === query);
  if (!endpoint) return null;
  return {
    query: endpoint.query,
    name: endpoint.name,
    description: endpoint.description,
    broken: Boolean(endpoint.broken),
    hidden: Boolean(endpoint.hidden),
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
        useWhen: "The user asked for highest volume or most active markets over a stated window.",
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
    "Use research.rank_markets for highest-volume or most-active questions. Pass windowHours from the request.",
    `Supported Polymarket volume windows: lifetime volume, ${Object.keys(POLY_VOLUME_WINDOWS).join(", ")} hours.`,
    `Supported Kalshi volume windows: lifetime volume_fp, ${Object.keys(KALSHI_VOLUME_WINDOWS).join(", ")} hours.`,
    rank.unsupported,
    rank.units.polymarket,
    rank.units.kalshi,
    "Do not treat a failed tool call as user ambiguity. Do not repeat an identical failed call.",
    "Numerical claims must come from tool results, including the measurement field, unit, UTC window, and coverage.",
  ].join(" ");
}
