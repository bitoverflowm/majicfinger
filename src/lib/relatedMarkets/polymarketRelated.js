import { dedupeRelatedMarkets } from "@/lib/relatedMarkets/dedupe";
import { polymarketRelatedLabel } from "@/lib/relatedMarkets/labels";
import { venueFetchJson } from "@/lib/relatedMarkets/venueFetch";
import { parseOutcomeList, parseTokenIdList } from "@/lib/polymarketLive/orderbooksCompose";
import { resolvePolymarketMarketIconUrl } from "@/lib/markets/marketOutcomeIcons";

/** Normalize Gamma / list price fields to 0–1 fractions. */
function asPrice01(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  if (n > 1 && n <= 100) return n / 100;
  if (n < 0 || n > 1) return null;
  return n;
}

function parsePolymarketPrices(market) {
  const fromList = Array.isArray(market?.prices) ? market.prices : null;
  if (fromList?.length) {
    return fromList.map(asPrice01).filter((n) => n != null);
  }
  const raw = market?.outcomePrices ?? market?.outcome_prices;
  if (Array.isArray(raw)) return raw.map(asPrice01).filter((n) => n != null);
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(asPrice01).filter((n) => n != null);
    } catch {
      /* ignore */
    }
  }
  return [];
}

export const POLY_SAME_OCCURRENCE_MARKET_CAP = 120;
export const POLY_BROADER_MARKET_CAP = 40;
export const POLY_BROADER_PER_EVENT = 2;

/** Gamma market/event slugs are lowercase kebab; never invent from Lychee block ids. */
const GAMMA_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)+$/;
const LYCHEE_SLUG_NOISE =
  /^(?:run|sheet|chart|block|trade|xvenue|lychee|canvas|figma|summary|trades?)(?:-|$)|(?:^|-)(?:xvenue|lychee|trade-line|generated)(?:-|$)/i;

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

/**
 * True when `value` looks like a real Gamma market/event slug — not a Lychee block,
 * trade-line, or generated chart id.
 * @param {unknown} value
 */
export function isCredibleGammaSlug(value) {
  const slug = String(value || "").trim();
  if (!slug || !GAMMA_SLUG.test(slug)) return false;
  if (LYCHEE_SLUG_NOISE.test(slug)) return false;
  if (slug.length > 120) return false;
  return true;
}

/**
 * @param {unknown} value
 */
export function isGammaEventId(value) {
  const id = String(value || "").trim();
  return /^\d{4,}$/.test(id);
}

/**
 * @param {unknown} value
 */
export function isGammaMarketId(value) {
  const id = String(value || "").trim();
  return /^\d{4,}$/.test(id);
}

function asObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

/**
 * `skipFlatten=true` wraps a single Gamma object as `[row]`. Keep markets[] / gameId.
 * @param {unknown} payload
 */
export function unwrapSkipFlatten(payload) {
  if (Array.isArray(payload)) {
    const first = payload[0];
    if (asObject(first)) return first;
    return null;
  }
  return asObject(payload);
}

function firstMarketRow(payload) {
  const unwrapped = unwrapSkipFlatten(payload);
  if (unwrapped?.id || unwrapped?.slug || unwrapped?.conditionId || unwrapped?.condition_id) {
    return unwrapped;
  }
  const data = asArray(payload?.data);
  return asObject(data[0]);
}

function eventsFromKeyset(payload) {
  if (Array.isArray(payload)) return payload.filter(asObject);
  if (asArray(payload?.events).length) return payload.events.filter(asObject);
  if (asArray(payload?.data).length) return payload.data.filter(asObject);
  return [];
}

function isNotFoundError(err) {
  const status = Number(err?.status);
  if (status === 404) return true;
  const message = String(err?.message || "");
  return /\b404\b|not found|no event|no market/i.test(message);
}

export function isPolymarketTimeoutError(err) {
  if (!err) return false;
  if (err.name === "AbortError" || err.name === "TimeoutError") return true;
  const message = String(err.message || err || "");
  return /timeout|timed out|aborted|deadline/i.test(message);
}

async function polymarketGet(query, params = {}, { signal } = {}) {
  const search = new URLSearchParams({ query, skipFlatten: "true" });
  for (const [key, value] of Object.entries(params)) {
    if (value != null && String(value).trim() !== "") search.set(key, String(value));
  }
  const url = `/api/integrations/polymarket?${search}`;
  const started = Date.now();
  try {
    const { res, body } = await venueFetchJson(url, {
      signal,
      minGapMs: 60,
    });
    const durationMs = Date.now() - started;
    console.info(
      `[related-markets:polymarket] ${query}`,
      `status=${res.status}`,
      `durationMs=${durationMs}`,
      params,
    );
    return body;
  } catch (err) {
    const durationMs = Date.now() - started;
    console.info(
      `[related-markets:polymarket] ${query}`,
      `status=${err?.status || "error"}`,
      `durationMs=${durationMs}`,
      params,
      String(err?.message || err),
    );
    throw err;
  }
}

/**
 * Prefer saved Gamma parent event id; else resolve via real market slug → events[].
 * Never sends Lychee block / trade-line / chart ids as Gamma slugs.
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
  const knownEventId = isGammaEventId(seed?.eventId) ? String(seed.eventId).trim() : "";
  if (knownEventId) {
    try {
      const event = unwrapSkipFlatten(await polymarketGet("getEvent", { id: knownEventId }, { signal }));
      if (event?.id != null) {
        return {
          event,
          marketId: isGammaMarketId(seed?.polymarketId) ? String(seed.polymarketId).trim() : "",
          slug: isCredibleGammaSlug(seed?.slug) ? String(seed.slug).trim() : "",
        };
      }
    } catch (err) {
      if (isNotFoundError(err)) {
        return {
          event: null,
          marketId: "",
          slug: isCredibleGammaSlug(seed?.slug) ? String(seed.slug).trim() : "",
          unresolved: true,
        };
      }
      throw err;
    }
  }

  let market = null;
  const slug = isCredibleGammaSlug(seed?.slug) ? String(seed.slug).trim() : "";
  if (slug) {
    try {
      market = firstMarketRow(await polymarketGet("getMarketBySlug", { slug }, { signal }));
    } catch (err) {
      if (!isNotFoundError(err)) throw err;
      market = null;
    }
  }

  if (!market && isGammaMarketId(seed?.polymarketId)) {
    try {
      market = firstMarketRow(
        await polymarketGet("getMarket", { id: String(seed.polymarketId).trim() }, { signal }),
      );
    } catch (err) {
      if (!isNotFoundError(err)) throw err;
      market = null;
    }
  }

  if (!market && seed?.conditionId) {
    try {
      const rows = asArray(
        await polymarketGet(
          "listMarkets",
          { condition_ids: String(seed.conditionId), limit: "1" },
          { signal },
        ),
      );
      market = asObject(rows[0]) || firstMarketRow(rows);
    } catch (err) {
      if (!isNotFoundError(err)) throw err;
      market = null;
    }
  }

  if (!market && seed?.token) {
    try {
      const rows = asArray(
        await polymarketGet(
          "listMarkets",
          { clob_token_ids: String(seed.token), limit: "1" },
          { signal },
        ),
      );
      market = asObject(rows[0]) || firstMarketRow(rows);
    } catch (err) {
      if (!isNotFoundError(err)) throw err;
      market = null;
    }
  }

  if (!market) {
    return { event: null, marketId: "", slug, unresolved: true };
  }

  const parent = asArray(market.events).map(asObject).find(Boolean);
  const parentId = parent?.id != null ? String(parent.id) : "";
  if (!isGammaEventId(parentId)) {
    return {
      event: null,
      marketId: String(market.id || "").trim(),
      slug: String(market.slug || slug).trim(),
      unresolved: true,
    };
  }

  try {
    const event = unwrapSkipFlatten(await polymarketGet("getEvent", { id: parentId }, { signal }));
    return {
      event,
      marketId: String(market.id || seed?.polymarketId || "").trim(),
      slug: String(market.slug || slug).trim(),
      unresolved: !event?.id,
    };
  } catch (err) {
    if (isNotFoundError(err)) {
      return {
        event: null,
        marketId: String(market.id || "").trim(),
        slug: String(market.slug || slug).trim(),
        unresolved: true,
      };
    }
    throw err;
  }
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
  // groupItemTitle is an option label only — never a group id (threshold neither).
  const groupItemTitle = String(market?.groupItemTitle || market?.group_item_title || "").trim();
  const title = String(market?.question || groupItemTitle || market?.slug || id).trim();
  const gameId =
    market?.gameId != null && String(market.gameId).trim()
      ? String(market.gameId)
      : event?.gameId != null && String(event.gameId).trim()
        ? String(event.gameId)
        : "";
  const tokenIds = parseTokenIdList(
    market?.clobTokenIds || market?.clob_token_ids || market?.tokenIds,
  );
  const outcomes = parseOutcomeList(market?.outcomes || market?.outcome);
  const prices = parsePolymarketPrices(market);
  const yesPrice = prices[0] ?? null;
  const noPrice = prices[1] ?? (yesPrice != null ? Math.max(0, Math.min(1, 1 - yesPrice)) : null);
  const icon = resolvePolymarketMarketIconUrl(market, event);
  return {
    venue: "polymarket",
    id,
    marketId: id,
    slug: String(market?.slug || "").trim(),
    conditionId: String(market?.conditionId || market?.condition_id || "").trim(),
    eventId: String(event?.id || "").trim(),
    eventSlug: String(event?.slug || "").trim(),
    eventTitle: String(event?.title || "").trim(),
    gameId,
    sportsMarketType,
    line,
    groupItemTitle,
    // Kept for diagnostics only — never used as a grouping key.
    groupItemThreshold: market?.groupItemThreshold ?? market?.group_item_threshold ?? null,
    athleteId: market?.athleteId ?? market?.athlete_id ?? null,
    playerId: market?.playerId ?? market?.player_id ?? null,
    participantId: market?.participantId ?? market?.participant_id ?? null,
    teamId: market?.teamId ?? market?.team_id ?? null,
    // Match/Place inputs when Gamma nested markets already include CLOB tokens.
    tokenIds,
    clobTokenIds: tokenIds,
    outcomes: outcomes.length ? outcomes : ["Yes", "No"],
    prices,
    yesPrice,
    noPrice,
    lastPrice: yesPrice,
    label: polymarketRelatedLabel({ sportsMarketType, line }),
    title,
    icon,
    imageUrl: icon,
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
 * Merge parent + sibling events; always keep parent even when siblings are empty/invalid.
 * Dedupe by Gamma event id, parent first.
 * @param {Record<string, unknown>} parent
 * @param {Record<string, unknown>[]} siblings
 */
export function mergePolymarketOccurrenceEvents(parent, siblings) {
  const byId = new Map();
  if (parent?.id != null) byId.set(String(parent.id), parent);
  for (const sibling of Array.isArray(siblings) ? siblings : []) {
    if (!sibling?.id) continue;
    if (parent && !polymarketEventsLookSameOccurrence(parent, sibling)) continue;
    const id = String(sibling.id);
    if (!byId.has(id)) byId.set(id, sibling);
  }
  return [...byId.values()];
}

function sameOccurrenceFromEvents(events, seedEvent, excludeId) {
  return preferMainMarkets(
    dedupeRelatedMarkets(flattenEventMarkets(events, seedEvent), {
      excludePolymarketId: excludeId,
    }),
  ).slice(0, POLY_SAME_OCCURRENCE_MARKET_CAP);
}

/**
 * @param {{
 *   polymarketId?: string,
 *   slug?: string,
 *   conditionId?: string,
 *   token?: string,
 *   eventId?: string,
 *   signal?: AbortSignal,
 *   onPartial?: (partial: object) => void,
 * }} seed
 */
export async function fetchPolymarketRelatedMarkets(seed) {
  const signal = seed?.signal;
  const onPartial = typeof seed?.onPartial === "function" ? seed.onPartial : null;

  const hasLookup =
    isGammaEventId(seed?.eventId) ||
    isCredibleGammaSlug(seed?.slug) ||
    isGammaMarketId(seed?.polymarketId) ||
    String(seed?.conditionId || "").trim() ||
    String(seed?.token || "").trim();

  if (!hasLookup) {
    return {
      sameOccurrence: [],
      broader: [],
      meta: {
        venue: "polymarket",
        marketId: "",
        unresolvedParent: true,
      },
    };
  }

  const resolved = await resolvePolymarketParentEvent(seed);
  if (resolved.unresolved || !resolved.event?.id) {
    return {
      sameOccurrence: [],
      broader: [],
      meta: {
        venue: "polymarket",
        marketId: resolved.marketId || (isGammaMarketId(seed?.polymarketId) ? String(seed.polymarketId) : ""),
        unresolvedParent: true,
      },
    };
  }

  const event = resolved.event;
  const eventId = String(event.id);
  const gameId = event.gameId != null && String(event.gameId).trim() ? String(event.gameId) : "";
  const excludeId = String(resolved.marketId || (isGammaMarketId(seed?.polymarketId) ? seed.polymarketId : "") || "").trim();

  // Parent markets first — render immediately even if siblings fail later.
  let sameEvents = [event];
  let sameOccurrence = sameOccurrenceFromEvents(sameEvents, event, excludeId);
  const parentMarketCount = sameOccurrence.length;

  onPartial?.({
    sameOccurrence,
    broader: [],
    meta: {
      venue: "polymarket",
      eventId,
      gameId,
      seriesId: "",
      marketId: excludeId,
      unresolvedParent: false,
      parentOnly: true,
      parentMarketCount,
      siblingsFailed: false,
    },
  });

  let siblingsFailed = false;
  if (gameId) {
    try {
      const keyset = await polymarketGet(
        "listEventsKeyset",
        { game_id: gameId, limit: "20" },
        { signal },
      );
      const siblings = eventsFromKeyset(keyset);
      sameEvents = mergePolymarketOccurrenceEvents(event, siblings);
      sameOccurrence = sameOccurrenceFromEvents(sameEvents, event, excludeId);
    } catch (err) {
      siblingsFailed = true;
      console.info(
        "[related-markets:polymarket] siblings failed; keeping parent",
        { eventId, gameId, error: String(err?.message || err) },
      );
      // Keep parent sameOccurrence — do not clear.
      sameEvents = [event];
      sameOccurrence = sameOccurrenceFromEvents(sameEvents, event, excludeId);
    }
  }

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
      parentOnly: false,
      parentMarketCount,
      siblingsFailed,
      occurrenceEventIds: [...sameEventIds],
    },
  };
}
