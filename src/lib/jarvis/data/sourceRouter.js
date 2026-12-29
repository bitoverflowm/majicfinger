import { planHistoricalSources } from "@/lib/mcp/data/historical";
import { lakeConfigured } from "@/lib/mcp/data/historicalLake";
import { LAKE_END, parseRange } from "@/lib/mcp/data/historicalCommon";
import { describeCatalogSource } from "./catalog.js";
import { dataResult, unavailableResult } from "./result.js";

export function routeDataSource({
  venue,
  market = null,
  start_utc = null,
  end_utc = null,
  mode = "auto",
  cutoff = null,
  sourceId = null,
} = {}) {
  if (sourceId) {
    const described = describeCatalogSource(sourceId);
    if (!described.found || described.availability === "unavailable") {
      return {
        status: "unavailable",
        sourceId,
        reason: described.reason || `Source ${sourceId} is unavailable.`,
        phases: [],
      };
    }
  }

  const range = parseRange(start_utc, end_utc);
  const now = Date.now() / 1000;
  const liveRequested = mode === "live" || (mode === "auto" && range.start != null && range.start > now - 2 * 24 * 3600 && range.end == null);

  if (liveRequested && market?.closed) {
    return {
      status: "historical",
      reason: "Closed or settled markets use historical sources.",
      phases: market ? planHistoricalSources(market, range, cutoff) : [],
      lakeConfigured: venue ? lakeConfigured(venue) : false,
      lakeEnd: LAKE_END,
    };
  }

  if (mode === "live" || liveRequested) {
    if (venue === "kalshi") {
      return {
        status: "live",
        transport: "rest_poll",
        sourceId: "kalshi-live:trades",
        note: "Kalshi live data uses the existing REST poll path.",
        phases: ["kalshi_live"],
      };
    }
    return {
      status: "live",
      transport: "client_websocket",
      sourceId: "polymarket:trades",
      note: "Polymarket live data uses the existing shared feed registry.",
      phases: ["poly_api"],
    };
  }

  if (!market) {
    return {
      status: "historical",
      phases: [],
      lakeConfigured: venue ? lakeConfigured(venue) : false,
      lakeEnd: LAKE_END,
      range,
    };
  }

  const phases = planHistoricalSources(market, range, cutoff);
  const lakeNeeded = phases.some((phase) => phase === "lake" || phase === "lake_fallback");
  if (lakeNeeded && !lakeConfigured(market.venue) && phases.length === 1) {
    const fallback = market.venue === "polymarket" ? "poly_api" : "kalshi_historical";
    return {
      status: "historical",
      phases: [fallback],
      lakeConfigured: false,
      warning: "Historical archive is not configured; routing to the venue history API.",
      lakeEnd: LAKE_END,
      range,
    };
  }

  return {
    status: "historical",
    phases,
    lakeConfigured: lakeConfigured(market.venue),
    lakeEnd: LAKE_END,
    range,
    cutoff,
  };
}

export function routeSourceCommand(command) {
  const args = command.args || {};
  const routed = routeDataSource(args);
  if (routed.status === "unavailable") {
    return unavailableResult({
      capabilityId: command.capabilityId || "data.query",
      operationId: command.operationId || command.commandId || "source-route",
      explanation: routed.reason,
      data: routed,
    });
  }
  return dataResult({
    status: "success",
    capabilityId: command.capabilityId || "data.query",
    operationId: command.operationId || command.commandId || "source-route",
    explanation: `Routed to ${routed.status} sources${routed.phases?.length ? `: ${routed.phases.join(", ")}` : ""}.`,
    data: routed,
  });
}
