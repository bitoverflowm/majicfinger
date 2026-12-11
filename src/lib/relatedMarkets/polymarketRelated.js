import { dedupeRelatedMarkets } from "@/lib/relatedMarkets/dedupe";
import { polymarketRelatedLabel } from "@/lib/relatedMarkets/labels";

export const POLY_SAME_OCCURRENCE_MARKET_CAP = 120;
export const POLY_BROADER_MARKET_CAP = 40;
export const POLY_BROADER_PER_EVENT = 2;

function sportsTypeRank(type) {
  const t = String(type || "").toLowerCase();
  if (t === "moneyline" || t === "ml") return 0;
  if (t.includes("spread")) return 1;
  if (t.includes("total")) return 2;
  return 5;
}

function preferMainMarkets(markets) {
  return [...markets].sort((a, b) => sportsTypeRank(a?.sportsMarketType) - sportsTypeRank(b?.sportsMarketType));
}

async function polymarketGet(query, params = {}, { signal } = {}) {
  const search = new URLSearchParams({ query, skipFlatten: "true" });
  for (const [key, value] of Object.entries(params)) {
    if (value != null && String(value).trim() !== "") search.set(key, String(value));
  }
  const res = await fetch(`/api/integrations/polymarket?${search}`, {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
    signal,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json.message || json.error || "Polymarket request failed");
  }
  return json;
}

function asObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function firstMarketRow(payload) {
  if (Array.isArray(payload)) return asObject(payload[0]);
  if (asObject(payload)?.id || asObject(payload)?.slug) return asObject(payload);
  const data = asArray(payload?.data);
  return asObject(data[0]);
}

function eventsFromKeyset(payload) {
  if (Array.isArray(payload)) return payload.filter(asObject);
  if (asArray(payload?.events).length) return payload.events.filter(asObject);
  if (asArray(payload?.data).length) return payload.data.filter(asObject);
  return [];
}

/**
 * Prefer slug endpoint for parent event (plan: /markets/{id} often omits events[]).
 * @param {{
 *   polymarketId?: string,
 *   slug?: string,
 *   conditionId?: string,
 *   token?: string,
 *   eventId?: string,
 *   signal?: AbortSignal,
 * }} seed
 */
export async function resolvePolymarketParentEvent(seed) {
  const signal = seed?.signal;
  const knownEventId = String(seed?.eventId || "").trim();
  if (knownEventId) {
    const event = asObject(await polymarketGet("getEvent", { id: knownEventId }, { signal }));
    if (event?.id) {
      return {
        event,
        marketId: String(seed?.polymarketId || "").trim(),
        slug: String(seed?.slug || "").trim(),
      };
    }
  }

  let market = null;
  const slug = String(seed?.slug || "").trim();
  if (slug) {
    try {
      market = firstMarketRow(await polymarketGet("getMarketBySlug", { slug }, { signal }));
    } catch {
      market = null;
    }
  }

  if (!market) {
    const id = String(seed?.polymarketId || "").trim();
    if (id) {
      try {
        market = firstMarketRow(await polymarketGet("getMarket", { id }, { signal }));
      } catch {
        market = null;
      }
    }
  }

  if (!market && seed?.conditionId) {
    const rows = asArray(
      await polymarketGet(
        "listMarkets",
        { condition_ids: String(seed.conditionId), limit: "1" },
        { signal },
      ),
    );
    market = asObject(rows[0]);
  }

  if (!market && seed?.token) {
    const rows = asArray(
      await polymarketGet(
        "listMarkets",
        { clob_token_ids: String(seed.token), limit: "1" },
        { signal },
      ),
    );
    market = asObject(rows[0]);
  }

  if (!market) {
    return { event: null, marketId: "", slug, unresolved: true };
  }

  const parent = asArray(market.events).map(asObject).find(Boolean);
  const parentId = parent?.id != null ? String(parent.id) : "";
  if (!parentId) {
    // Do not guess a parent from slug prefixes — leave unresolved per plan.
    return {
      event: null,
      marketId: String(market.id || seed?.polymarketId || "").trim(),
      slug: String(market.slug || slug).trim(),
      unresolved: true,
    };
  }

  const event = asObject(await polymarketGet("getEvent", { id: parentId }, { signal }));
  return {
    event,
    marketId: String(market.id || seed?.polymarketId || "").trim(),
    slug: String(market.slug || slug).trim(),
    unresolved: !event?.id,
  };
}

/**
 * Light check that a game_id sibling still looks like the same occurrence.
 * @param {Record<string, unknown>} seedEvent
 * @param {Record<string, unknown>} candidate
 */
export function polymarketEventsLookSameOccurrence(seedEvent, candidate) {
  if (!seedEvent || !candidate) return false;
  const seedGame = seedEvent.gameId != null ? String(seedEvent.gameId) : "";
  const candGame = candidate.gameId != null ? String(candidate.gameId) : "";
  if (seedGame && candGame && seedGame === candGame) return true;
  if (seedGame || candGame) return false;

  const seedTeams = new Set(
    [...asArray(seedEvent.teams), ...asArray(seedEvent.teamNames)]
      .map((t) => String(typeof t === "object" ? t?.name || t?.abbreviation || "" : t).trim().toLowerCase())
      .filter(Boolean),
  );
  const candTeams = [
    ...asArray(candidate.teams),
    ...asArray(candidate.teamNames),
  ]
    .map((t) => String(typeof t === "object" ? t?.name || t?.abbreviation || "" : t).trim().toLowerCase())
    .filter(Boolean);
  if (seedTeams.size >= 2 && candTeams.length) {
    const overlap = candTeams.filter((t) => seedTeams.has(t)).length;
    if (overlap < 2) return false;
  }

  const seedKick = Date.parse(String(seedEvent.startTime || seedEvent.startDate || ""));
  const candKick = Date.parse(String(candidate.startTime || candidate.startDate || ""));
  if (Number.isFinite(seedKick) && Number.isFinite(candKick)) {
    if (Math.abs(seedKick - candKick) > 36 * 60 * 60 * 1000) return false;
  }
  return true;
}

/**
 * @param {Record<string, unknown>} market
 * @param {Record<string, unknown>} event
 */
export function normalizePolymarketRelatedMarket(market, event) {
  const id = String(market?.id || "").trim();
  if (!id) return null;
  const sportsMarketType = String(market?.sportsMarketType || market?.sports_market_type || "").trim();
  const line = market?.line ?? market?.spread ?? null;
  const title = String(market?.question || market?.groupItemTitle || market?.slug || id).trim();
  return {
    venue: "polymarket",
    id,
    marketId: id,
    slug: String(market?.slug || "").trim(),
    conditionId: String(market?.conditionId || market?.condition_id || "").trim(),
    eventId: String(event?.id || "").trim(),
    eventSlug: String(event?.slug || "").trim(),
    sportsMarketType,
    line,
    label: polymarketRelatedLabel({ sportsMarketType, line }),
    title,
    closed: market?.closed === true || market?.active === false,
  };
}

function flattenEventMarkets(events, seedEvent) {
  const out = [];
  for (const event of events) {
    if (seedEvent && !polymarketEventsLookSameOccurrence(seedEvent, event)) continue;
    for (const market of asArray(event?.markets)) {
      const row = normalizePolymarketRelatedMarket(market, event);
      if (row) out.push(row);
    }
  }
  return out;
}

/**
 * @param {{
 *   polymarketId?: string,
 *   slug?: string,
 *   conditionId?: string,
 *   token?: string,
 *   eventId?: string,
 *   signal?: AbortSignal,
 * }} seed
 */
export async function fetchPolymarketRelatedMarkets(seed) {
  const signal = seed?.signal;
  const resolved = await resolvePolymarketParentEvent(seed);
  if (resolved.unresolved || !resolved.event?.id) {
    return {
      sameOccurrence: [],
      broader: [],
      meta: {
        venue: "polymarket",
        marketId: resolved.marketId || String(seed?.polymarketId || ""),
        unresolvedParent: true,
      },
    };
  }

  const event = resolved.event;
  const eventId = String(event.id);
  const gameId = event.gameId != null && String(event.gameId).trim() ? String(event.gameId) : "";
  const excludeId = String(resolved.marketId || seed?.polymarketId || "").trim();

  let sameEvents = [event];
  if (gameId) {
    try {
      const keyset = await polymarketGet(
        "listEventsKeyset",
        { game_id: gameId, limit: "20" },
        { signal },
      );
      const siblings = eventsFromKeyset(keyset);
      if (siblings.length) sameEvents = siblings;
    } catch {
      sameEvents = [event];
    }
  }

  const sameOccurrence = preferMainMarkets(
    dedupeRelatedMarkets(flattenEventMarkets(sameEvents, event), {
      excludePolymarketId: excludeId,
    }),
  ).slice(0, POLY_SAME_OCCURRENCE_MARKET_CAP);
  const sameEventIds = new Set(
    sameEvents.map((row) => String(row?.id || "").trim()).filter(Boolean),
  );

  const seriesList = asArray(event.series).map(asObject).filter(Boolean);
  const seriesId = seriesList[0]?.id != null ? String(seriesList[0].id) : "";
  let broader = [];

  function broaderFromEvents(events) {
    const broaderRaw = [];
    for (const row of events) {
      const markets = preferMainMarkets(
        asArray(row?.markets)
          .map((market) => normalizePolymarketRelatedMarket(market, row))
          .filter(Boolean),
      ).slice(0, POLY_BROADER_PER_EVENT);
      broaderRaw.push(...markets);
    }
    return dedupeRelatedMarkets(broaderRaw, {
      excludePolymarketId: excludeId,
    }).slice(0, POLY_BROADER_MARKET_CAP);
  }

  if (seriesId) {
    try {
      const keyset = await polymarketGet(
        "listEventsKeyset",
        { series_id: seriesId, closed: "false", limit: "20" },
        { signal },
      );
      const events = eventsFromKeyset(keyset).filter((row) => !sameEventIds.has(String(row?.id || "")));
      broader = broaderFromEvents(events);
    } catch {
      broader = [];
    }
  } else {
    // Topic discovery only when no series — use a specific tag_id if present on the event.
    const tagId =
      asArray(event.tags)
        .map(asObject)
        .map((tag) => (tag?.id != null ? String(tag.id) : ""))
        .find(Boolean) || "";
    if (tagId) {
      try {
        const keyset = await polymarketGet(
          "listEventsKeyset",
          { tag_id: tagId, closed: "false", limit: "20" },
          { signal },
        );
        const events = eventsFromKeyset(keyset).filter((row) => !sameEventIds.has(String(row?.id || "")));
        broader = broaderFromEvents(events);
      } catch {
        broader = [];
      }
    }
  }

  return {
    sameOccurrence,
    broader,
    meta: {
      venue: "polymarket",
      eventId,
      gameId,
      seriesId,
      marketId: excludeId,
      unresolvedParent: false,
    },
  };
}
