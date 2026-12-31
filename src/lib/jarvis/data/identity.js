import { inputVenue, resolveHistoricalMarkets } from "@/lib/mcp/data/historicalMarkets";
import { lookupPolymarketWallets, searchKalshi, searchKalshiEvents, searchPolymarket } from "@/lib/mcp/data/providers";
import { dataResult, errorResult } from "./result.js";

const ARBITRARY_URL = /^https?:\/\//i;
const KNOWN_MARKET_HOST = /^(https?:\/\/)?(www\.)?(polymarket\.com|kalshi\.com)\//i;

function operationId(command, fallback) {
  return command.operationId || command.commandId || fallback;
}

function rejectArbitraryUrl(text) {
  const value = String(text || "").trim();
  if (!ARBITRARY_URL.test(value)) return null;
  if (KNOWN_MARKET_HOST.test(value)) return null;
  return "Only Polymarket and Kalshi market URLs can be resolved. Arbitrary URLs are not fetched.";
}

export function marketRefFromResolved(market) {
  if (!market) return null;
  return {
    kind: "market",
    venue: market.venue,
    marketId: String(market.id),
    ...(market.event ? { eventId: String(market.event) } : {}),
    ...(market.series ? { seriesId: String(market.series) } : {}),
  };
}

export function identityFromMarket(market) {
  return {
    venue: market.venue,
    marketId: market.id,
    title: market.title,
    eventId: market.event || null,
    eventTitle: market.event_title || null,
    seriesId: market.series || null,
    slug: market.slug || null,
    closed: Boolean(market.closed),
    result: market.result ?? null,
    volume: market.volume ?? null,
    open: market.open ?? null,
    close: market.close ?? null,
    outcomes: market.outcomes || null,
    tokens: market.tokens || null,
    label: market.label || null,
  };
}

export async function resolveEntity(command, deps = {}) {
  const args = command.args || {};
  const query = args.query || args.marketId || args.condition_id || args.ticker || args.url || "";
  const blocked = rejectArbitraryUrl(query);
  if (blocked) {
    return errorResult({
      capabilityId: command.capabilityId || "research.resolve_entity",
      operationId: operationId(command, "resolve-entity"),
      explanation: blocked,
      errorCode: "invalid_url",
    });
  }
  if (!String(query).trim()) {
    return dataResult({
      status: "needs_clarification",
      capabilityId: command.capabilityId || "research.resolve_entity",
      operationId: operationId(command, "resolve-entity"),
      explanation: "Provide a market name, Polymarket condition id, Kalshi ticker, or venue URL.",
    });
  }

  const venueHint = args.venue && args.venue !== "both" ? args.venue : inputVenue(query);
  const venues = venueHint ? [venueHint] : ["polymarket", "kalshi"];
  const resolve = deps.resolveHistoricalMarkets || resolveHistoricalMarkets;
  const ctx = { deadline: Date.now() + 20000 };
  const matches = [];
  const warnings = [];

  for (const venue of venues) {
    const exactId = venue === "polymarket" ? args.condition_id : args.ticker;
    const input = exactId || query;
    try {
      const result = await resolve(venue, input, ctx, { exact: Boolean(exactId || inputVenue(query)) });
      for (const market of result.markets || []) matches.push(market);
    } catch (err) {
      warnings.push(`${venue}: ${err.message}`);
    }
  }

  if (!matches.length) {
    return dataResult({
      status: warnings.length ? "error" : "no_data",
      capabilityId: command.capabilityId || "research.resolve_entity",
      operationId: operationId(command, "resolve-entity"),
      explanation: warnings.length
        ? `Market lookup failed. ${warnings.join(" ")}`
        : `No matching event or market for "${query}".`,
      data: { query, warnings },
    });
  }

  if (matches.length > 1 && !args.condition_id && !args.ticker && !args.acceptBest) {
    return dataResult({
      status: "needs_clarification",
      capabilityId: command.capabilityId || "research.resolve_entity",
      operationId: operationId(command, "resolve-entity"),
      explanation: `Multiple markets matched "${query}". Choose an exact venue id.`,
      refs: matches.slice(0, 8).map(marketRefFromResolved).filter(Boolean),
      counts: { matched: matches.length, returned: Math.min(8, matches.length) },
      data: { matches: matches.slice(0, 8).map(identityFromMarket), warnings },
    });
  }

  const chosen = matches[0];
  return dataResult({
    status: "success",
    capabilityId: command.capabilityId || "research.resolve_entity",
    operationId: operationId(command, "resolve-entity"),
    explanation: `Resolved ${chosen.venue} market ${chosen.id}.`,
    refs: [marketRefFromResolved(chosen)].filter(Boolean),
    counts: { matched: matches.length, returned: 1 },
    data: { market: identityFromMarket(chosen), warnings },
  });
}

export async function searchEvents(command, deps = {}) {
  const query = String(command.args?.query || "").trim();
  if (!query) {
    return dataResult({
      status: "needs_clarification",
      capabilityId: command.capabilityId || "research.search_events",
      operationId: operationId(command, "search-events"),
      explanation: "Provide an event or series query.",
    });
  }
  if (command.args?.category || command.args?.start_utc || command.args?.end_utc) {
    return dataResult({
      status: "unavailable",
      capabilityId: command.capabilityId || "research.search_events",
      operationId: operationId(command, "search-events"),
      explanation:
        "Event search currently applies query, venue, and limit. Category and date-window filters are declared but not applied by the search service, so they are not silently ignored.",
      errorCode: "filter_not_applied",
    });
  }
  const blocked = rejectArbitraryUrl(query);
  if (blocked) {
    return errorResult({
      capabilityId: command.capabilityId || "research.search_events",
      operationId: operationId(command, "search-events"),
      explanation: blocked,
      errorCode: "invalid_url",
    });
  }
  const searchPoly = deps.searchPolymarket || searchPolymarket;
  const searchKalshiEv = deps.searchKalshiEvents || searchKalshiEvents;
  const events = [];
  const warnings = [];
  const venue = String(command.args?.venue || "both");
  const wantPoly = venue !== "kalshi";
  const wantKalshi = venue !== "polymarket";
  try {
    if (!wantPoly) throw Object.assign(new Error("skip"), { skip: true });
    const poly = await searchPoly(query, { limit: command.args?.limit || 8 });
    const polyRows = Array.isArray(poly) ? poly : poly?.rows || poly?.markets || [];
    for (const row of polyRows) {
      events.push({
        venue: "polymarket",
        eventId: row.event_slug || row.slug || row.condition_id || row.id,
        title: row.event_title || row.title,
        marketId: row.condition_id || row.id,
      });
    }
  } catch (err) {
    if (!err.skip) warnings.push(`polymarket: ${err.message}`);
  }
  try {
    if (!wantKalshi) throw Object.assign(new Error("skip"), { skip: true });
    const kalshi = await searchKalshiEv(query, { limit: command.args?.limit || 6 });
    const kalshiRows = Array.isArray(kalshi) ? kalshi : kalshi?.rows || kalshi?.events || [];
    for (const row of kalshiRows) {
      events.push({
        venue: "kalshi",
        eventId: row.event_ticker || row.ticker,
        title: row.event_title || row.title,
        seriesId: row.series_ticker || null,
      });
    }
  } catch (err) {
    if (!err.skip) warnings.push(`kalshi: ${err.message}`);
  }
  if (!events.length) {
    return dataResult({
      status: warnings.length && warnings.length === Number(wantPoly) + Number(wantKalshi) ? "error" : "no_data",
      capabilityId: command.capabilityId || "research.search_events",
      operationId: operationId(command, "search-events"),
      explanation: `No events matched "${query}".`,
      data: { query, warnings },
    });
  }
  return dataResult({
    status: warnings.length ? "partial" : "success",
    capabilityId: command.capabilityId || "research.search_events",
    operationId: operationId(command, "search-events"),
    explanation: `Found ${events.length} event candidates.`,
    counts: { matched: events.length, returned: events.length },
    data: { events, warnings },
  });
}

export async function searchMarkets(command, deps = {}) {
  const query = String(command.args?.query || "").trim();
  if (!query) {
    return dataResult({
      status: "needs_clarification",
      capabilityId: command.capabilityId || "research.search_markets",
      operationId: operationId(command, "search-markets"),
      explanation: "Provide a market query.",
    });
  }
  const searchPoly = deps.searchPolymarket || searchPolymarket;
  const searchKalshiFn = deps.searchKalshi || searchKalshi;
  const markets = [];
  const warnings = [];
  const venue = String(command.args?.venue || "both");
  const status = String(command.args?.status || "").trim().toLowerCase();
  const limit = Number.isFinite(Number(command.args?.limit)) ? Math.min(40, Math.max(1, Number(command.args.limit))) : 12;
  const eventId = String(command.args?.eventId || "").trim();
  const wantPoly = venue !== "kalshi";
  const wantKalshi = venue !== "polymarket";
  const activeOnly = status === "open" || status === "active";
  try {
    if (!wantPoly) throw Object.assign(new Error("skip"), { skip: true });
    const poly = await searchPoly(query, { limit, activeOnly });
    const polyRows = Array.isArray(poly) ? poly : poly?.rows || [];
    for (const row of polyRows) {
      if (status === "closed" && row.closed !== true) continue;
      if (eventId && String(row.event_slug || row.eventId || "") !== eventId) continue;
      markets.push({
        venue: "polymarket",
        marketId: row.condition_id || row.id,
        title: row.title,
        eventId: row.event_slug || null,
        closed: row.closed ?? null,
        volume: row.volume ?? null,
        volume24hr: row.volume_24h ?? null,
      });
    }
  } catch (err) {
    if (!err.skip) warnings.push(`polymarket: ${err.message}`);
  }
  try {
    if (!wantKalshi) throw Object.assign(new Error("skip"), { skip: true });
    const kalshi = await searchKalshiFn(query, { limit });
    const kalshiRows = Array.isArray(kalshi) ? kalshi : kalshi?.rows || [];
    for (const row of kalshiRows) {
      if (eventId && String(row.event_ticker || "") !== eventId) continue;
      if (status && row.status && String(row.status).toLowerCase() !== status) continue;
      markets.push({
        venue: "kalshi",
        marketId: row.ticker || row.id,
        title: row.title,
        eventId: row.event_ticker || null,
        status: row.status || null,
        volume24hr: row.volume_24h ?? null,
      });
    }
  } catch (err) {
    if (!err.skip) warnings.push(`kalshi: ${err.message}`);
  }
  if (!markets.length) {
    const attempted = Number(wantPoly) + Number(wantKalshi);
    return dataResult({
      status: warnings.length && warnings.length === attempted ? "error" : "no_data",
      capabilityId: command.capabilityId || "research.search_markets",
      operationId: operationId(command, "search-markets"),
      explanation: `No markets matched "${query}".`,
      data: { query, venue, status: status || null, warnings },
    });
  }
  return dataResult({
    status: warnings.length ? "partial" : "success",
    capabilityId: command.capabilityId || "research.search_markets",
    operationId: operationId(command, "search-markets"),
    explanation: `Found ${markets.length} markets.`,
    refs: markets
      .filter((m) => m.marketId)
      .slice(0, 20)
      .map((m) => ({
        kind: "market",
        venue: m.venue,
        marketId: String(m.marketId),
        ...(m.eventId ? { eventId: String(m.eventId) } : {}),
      })),
    counts: { matched: markets.length, returned: markets.length },
    data: { markets, warnings },
  });
}

export async function searchWallets(command, deps = {}) {
  const query = String(command.args?.query || command.args?.wallet || command.args?.q || "").trim();
  if (!query) {
    return errorResult({
      capabilityId: command.capabilityId || "research.search_wallets",
      operationId: operationId(command, "search-wallets"),
      explanation: "Wallet search needs a display name, @handle, or 0x proxy wallet.",
      errorCode: "needs_clarification",
    });
  }
  const lookup = deps.lookupPolymarketWallets || lookupPolymarketWallets;
  try {
    const found = await lookup({
      query,
      include_positions: command.args?.include_positions !== false,
      include_closed: Boolean(command.args?.include_closed),
      limit: command.args?.limit,
    });
    if (!found?.found && !(found?.matches || []).length) {
      return dataResult({
        status: "no_data",
        capabilityId: command.capabilityId || "research.search_wallets",
        operationId: operationId(command, "search-wallets"),
        explanation: found?.note || `No wallets matched "${query}".`,
        data: found || { query, matches: [] },
      });
    }
    const wallet = found.best?.proxy_wallet || found.matches?.[0]?.proxy_wallet || null;
    return dataResult({
      status: "success",
      capabilityId: command.capabilityId || "research.search_wallets",
      operationId: operationId(command, "search-wallets"),
      explanation: wallet ? `Resolved wallet ${wallet}.` : `Found ${(found.matches || []).length} wallet matches.`,
      refs: wallet ? [{ kind: "wallet", walletId: String(wallet), venue: "polymarket" }] : [],
      data: found,
    });
  } catch (err) {
    return errorResult({
      capabilityId: command.capabilityId || "research.search_wallets",
      operationId: operationId(command, "search-wallets"),
      explanation: err.message || "Wallet lookup failed.",
      errorCode: "wallet_lookup_failed",
    });
  }
}
