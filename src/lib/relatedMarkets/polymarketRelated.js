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

/** Soft totals kept for meta; display caps apply per group after grouping. */
export const POLY_SAME_OCCURRENCE_MARKET_CAP = 400;
export const POLY_SAME_OCCURRENCE_PER_GROUP_CAP = 80;
export const POLY_BROADER_MARKET_CAP = 40;
export const POLY_BROADER_PER_GROUP_CAP = 6;

/** Generic Gamma tags — never use for Broader topic expansion. */
const GENERIC_POLYMARKET_TAG_SLUGS = new Set([
  "sports",
  "politics",
  "crypto",
  "pop-culture",
  "pop culture",
  "business",
  "science",
  "culture",
  "all",
]);

/** Gamma market/event slugs are lowercase kebab; never invent from Lychee block ids. */
const GAMMA_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)+$/;
const LYCHEE_SLUG_NOISE =
  /^(?:run|sheet|chart|block|trade|xvenue|lychee|canvas|figma|summary|trades?)(?:-|$)|(?:^|-)(?:xvenue|lychee|trade-line|generated)(?:-|$)/i;

function sportsTypeRank(type) {
  const t = String(type || "").toLowerCase();
  if (t === "moneyline" || t === "ml") return 0;
  if (t.includes("spread")) return 1;
  if (t.includes("total")) return 2;
  if (/td|touchdown|scorer|prop|yards|points|reception|passing|rushing/i.test(t)) return 3;
  return 5;
}

function preferMainMarkets(markets) {
  return [...markets].sort((a, b) => {
    const rank = sportsTypeRank(a?.sportsMarketType) - sportsTypeRank(b?.sportsMarketType);
    if (rank !== 0) return rank;
    const al = a?.line != null && a.line !== "" ? Number(a.line) : NaN;
    const bl = b?.line != null && b.line !== "" ? Number(b.line) : NaN;
    if (Number.isFinite(al) && Number.isFinite(bl) && al !== bl) return al - bl;
    return String(a?.title || a?.id || "").localeCompare(String(b?.title || b?.id || ""));
  });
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

function keysetNextCursor(payload) {
  if (!payload || typeof payload !== "object") return "";
  return String(payload.next_cursor || payload.nextCursor || payload.cursor || "").trim();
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
 * Prefer the event tied to the selected listing; never guess among multiples.
 * @param {Record<string, unknown> | null} market
 * @param {string} [seedEventId]
 */
export function pickParentEventFromMarket(market, seedEventId) {
  const events = asArray(market?.events)
    .map(asObject)
    .filter((row) => row?.id != null);
  if (!events.length) return null;
  const want = isGammaEventId(seedEventId) ? String(seedEventId).trim() : "";
  if (want) {
    const match = events.find((row) => String(row.id) === want);
    if (match) return match;
  }
  if (events.length === 1) return events[0];
  return null;
}

/**
 * Skip generic topic tags (sports, politics, …). Prefer specific tags like nfl.
 * @param {unknown} tag
 */
export function isSpecificPolymarketTag(tag) {
  const row = asObject(tag);
  if (!row || row.id == null) return false;
  const slug = String(row.slug || row.label || "")
    .trim()
    .toLowerCase()
    .replace(/_/g, "-");
  if (!slug) return false;
  if (GENERIC_POLYMARKET_TAG_SLUGS.has(slug)) return false;
  if (slug === "all" || slug.length < 2) return false;
  return true;
}

/**
 * Collect explicit parent/child event ids from a Gamma event payload.
 * @param {Record<string, unknown>} event
 */
export function collectLinkedPolymarketEventIds(event) {
  const ids = new Set();
  const push = (raw) => {
    if (raw == null) return;
    if (typeof raw === "string" || typeof raw === "number") {
      if (isGammaEventId(raw)) ids.add(String(raw).trim());
      return;
    }
    const row = asObject(raw);
    if (row?.id != null && isGammaEventId(row.id)) ids.add(String(row.id).trim());
  };
  push(event?.parentEvent);
  push(event?.parent_event);
  push(event?.parentEventId);
  push(event?.parent_event_id);
  for (const item of [...asArray(event?.subEvents), ...asArray(event?.sub_events), ...asArray(event?.childEvents)]) {
    push(item);
  }
  const selfId = event?.id != null ? String(event.id).trim() : "";
  if (selfId) ids.delete(selfId);
  return [...ids];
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

  const parent = pickParentEventFromMarket(market, seed?.eventId);
  const parentId = parent?.id != null ? String(parent.id) : "";
  if (!isGammaEventId(parentId)) {
    return {
      event: null,
      marketId: String(market.id || "").trim(),
      slug: String(market.slug || slug).trim(),
      unresolved: true,
      ambiguousParent: asArray(market.events).length > 1,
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
 * Matching gameId is authoritative; otherwise require sport/teams/kickoff overlap.
 * @param {Record<string, unknown>} seedEvent
 * @param {Record<string, unknown>} candidate
 */
export function polymarketEventsLookSameOccurrence(seedEvent, candidate) {
  if (!seedEvent || !candidate) return false;
  const seedGame = seedEvent.gameId != null ? String(seedEvent.gameId) : "";
  const candGame = candidate.gameId != null ? String(candidate.gameId) : "";
  if (seedGame && candGame && seedGame === candGame) return true;
  if (seedGame || candGame) return false;

  const seedSport = String(seedEvent.sport || seedEvent.category || "")
    .trim()
    .toLowerCase();
  const candSport = String(candidate.sport || candidate.category || "")
    .trim()
    .toLowerCase();
  if (seedSport && candSport && seedSport !== candSport) return false;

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
    closeAt: market?.endDate || market?.end_date || event?.endDate || event?.end_date || null,
    volume: finiteOrNull(market?.volumeNum ?? market?.volume),
    volume24h: finiteOrNull(market?.volume24hr ?? market?.volume24h),
    liquidity: finiteOrNull(market?.liquidityNum ?? market?.liquidity),
    change24h: finiteOrNull(market?.oneDayPriceChange ?? market?.change24h),
    bestBid: finiteOrNull(market?.bestBid),
    bestAsk: finiteOrNull(market?.bestAsk),
    tags: relatedTagLabels(event?.tags || market?.tags),
  };
}

function finiteOrNull(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function relatedTagLabels(tags) {
  if (!Array.isArray(tags)) return [];
  const labels = [];
  for (const tag of tags) {
    const label = typeof tag === "string" ? tag.trim() : String(tag?.label || tag?.name || tag?.slug || "").trim();
    if (label && !labels.includes(label)) labels.push(label);
  }
  return labels;
}

function flattenEventMarkets(events, seedEvent, { verifySameOccurrence = true } = {}) {
  const out = [];
  for (const event of events) {
    if (verifySameOccurrence && seedEvent && !polymarketEventsLookSameOccurrence(seedEvent, event)) {
      continue;
    }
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

/**
 * Group key for display caps — sports by sportsMarketType; else by event.id.
 * groupItemTitle is never a group key (option label only).
 * @param {Record<string, unknown>} market
 * @param {{ sports?: boolean }} [opts]
 */
export function polymarketDisplayGroupKey(market, opts = {}) {
  const sports =
    opts.sports != null
      ? Boolean(opts.sports)
      : Boolean(String(market?.sportsMarketType || "").trim() || market?.gameId);
  if (sports) {
    const raw = String(market?.sportsMarketType || "other").trim().toLowerCase() || "other";
    return `type:${raw}`;
  }
  return `event:${String(market?.eventId || "unknown").trim()}`;
}

/**
 * Cap after grouping so Moneyline / Totals / Spreads / First TD all survive.
 * @param {Array<Record<string, unknown>>} markets
 * @param {{
 *   perGroupCap?: number,
 *   totalCap?: number,
 *   sports?: boolean,
 *   excludePolymarketId?: string,
 * }} [opts]
 */
export function capPolymarketRelatedAfterGrouping(markets, opts = {}) {
  const perGroupCap = Math.max(1, Number(opts.perGroupCap) || POLY_SAME_OCCURRENCE_PER_GROUP_CAP);
  const totalCap = Math.max(1, Number(opts.totalCap) || POLY_SAME_OCCURRENCE_MARKET_CAP);
  const deduped = preferMainMarkets(
    dedupeRelatedMarkets(markets, { excludePolymarketId: opts.excludePolymarketId || "" }),
  );
  const total = deduped.length;
  /** @type {Map<string, typeof deduped>} */
  const buckets = new Map();
  for (const market of deduped) {
    const key = polymarketDisplayGroupKey(market, { sports: opts.sports });
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(market);
  }
  const capped = [];
  for (const rows of buckets.values()) {
    capped.push(...rows.slice(0, perGroupCap));
  }
  const ordered = preferMainMarkets(capped).slice(0, totalCap);
  return {
    markets: ordered,
    total,
    truncated: total > ordered.length,
    groupCount: buckets.size,
  };
}

function sameOccurrenceFromEvents(events, seedEvent, excludeId) {
  const sports = Boolean(
    (seedEvent?.gameId != null && String(seedEvent.gameId).trim()) ||
      events.some((event) =>
        asArray(event?.markets).some((market) => String(market?.sportsMarketType || "").trim()),
      ),
  );
  return capPolymarketRelatedAfterGrouping(flattenEventMarkets(events, seedEvent), {
    perGroupCap: POLY_SAME_OCCURRENCE_PER_GROUP_CAP,
    totalCap: POLY_SAME_OCCURRENCE_MARKET_CAP,
    sports,
    excludePolymarketId: excludeId,
  });
}

function broaderFromEvents(events, excludeId, sameEventIds) {
  const rows = [];
  for (const event of events) {
    const eventId = event?.id != null ? String(event.id).trim() : "";
    if (eventId && sameEventIds.has(eventId)) continue;
    for (const market of asArray(event?.markets)) {
      const row = normalizePolymarketRelatedMarket(market, event);
      if (row) rows.push(row);
    }
  }
  // Broader is event-scoped (series/tag siblings), never same-occurrence sports families.
  return capPolymarketRelatedAfterGrouping(rows, {
    perGroupCap: POLY_BROADER_PER_GROUP_CAP,
    totalCap: POLY_BROADER_MARKET_CAP,
    sports: false,
    excludePolymarketId: excludeId,
  });
}

async function loadEventById(eventId, { signal } = {}) {
  if (!isGammaEventId(eventId)) return null;
  try {
    return unwrapSkipFlatten(await polymarketGet("getEvent", { id: String(eventId) }, { signal }));
  } catch (err) {
    if (isNotFoundError(err)) return null;
    throw err;
  }
}

async function listEventsKeysetPages(params, { signal, maxPages = 2 } = {}) {
  const events = [];
  let afterCursor = "";
  for (let page = 0; page < maxPages; page += 1) {
    const query = { ...params };
    if (afterCursor) query.after_cursor = afterCursor;
    const keyset = await polymarketGet("listEventsKeyset", query, { signal });
    const batch = eventsFromKeyset(keyset);
    events.push(...batch);
    const next = keysetNextCursor(keyset);
    if (!next || !batch.length || next === afterCursor) break;
    afterCursor = next;
  }
  return events;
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
        ambiguousParent: Boolean(resolved.ambiguousParent),
      },
    };
  }

  const event = resolved.event;
  const eventId = String(event.id);
  const gameId = event.gameId != null && String(event.gameId).trim() ? String(event.gameId) : "";
  const excludeId = String(
    resolved.marketId || (isGammaMarketId(seed?.polymarketId) ? seed.polymarketId : "") || "",
  ).trim();

  // Parent markets first — every markets[] row, group-then-cap (no first-120 before grouping).
  let sameEvents = [event];
  let samePack = sameOccurrenceFromEvents(sameEvents, event, excludeId);
  let sameOccurrence = samePack.markets;
  const parentMarketCount = samePack.total;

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
      sameOccurrenceTotal: samePack.total,
      sameOccurrenceTruncated: samePack.truncated,
      siblingsFailed: false,
    },
  });

  let siblingsFailed = false;

  // Explicit linked parent/child events → same occurrence only when they describe it.
  const linkedIds = collectLinkedPolymarketEventIds(event);
  if (linkedIds.length) {
    try {
      const linkedEvents = [];
      for (const linkedId of linkedIds) {
        const linked = await loadEventById(linkedId, { signal });
        if (linked?.id) linkedEvents.push(linked);
      }
      sameEvents = mergePolymarketOccurrenceEvents(event, linkedEvents);
      samePack = sameOccurrenceFromEvents(sameEvents, event, excludeId);
      sameOccurrence = samePack.markets;
    } catch (err) {
      siblingsFailed = true;
      console.info("[related-markets:polymarket] linked events failed; keeping parent", {
        eventId,
        error: String(err?.message || err),
      });
      sameEvents = [event];
      samePack = sameOccurrenceFromEvents(sameEvents, event, excludeId);
      sameOccurrence = samePack.markets;
    }
  }

  // Sports: also expand via events/keyset?game_id (not /markets?game_id).
  if (gameId) {
    try {
      const siblings = await listEventsKeysetPages(
        { game_id: gameId, limit: "50" },
        { signal, maxPages: 1 },
      );
      sameEvents = mergePolymarketOccurrenceEvents(event, [
        ...sameEvents.filter((row) => String(row?.id) !== eventId),
        ...siblings,
      ]);
      samePack = sameOccurrenceFromEvents(sameEvents, event, excludeId);
      sameOccurrence = samePack.markets;
    } catch (err) {
      siblingsFailed = true;
      console.info("[related-markets:polymarket] siblings failed; keeping parent", {
        eventId,
        gameId,
        error: String(err?.message || err),
      });
      // Keep whatever we already have (parent ± links).
      samePack = sameOccurrenceFromEvents(sameEvents, event, excludeId);
      sameOccurrence = samePack.markets;
    }
  }

  const sameEventIds = new Set(
    sameEvents.map((row) => String(row?.id || "").trim()).filter(Boolean),
  );

  const seriesList = asArray(event.series)
    .map(asObject)
    .filter((row) => row?.id != null && /^\d+$/.test(String(row.id).trim()));
  const seriesIds = [...new Set(seriesList.map((row) => String(row.id).trim()))];
  const seriesId = seriesIds[0] || "";

  const specificTags = asArray(event.tags).map(asObject).filter(isSpecificPolymarketTag);
  const tagIds = [
    ...new Set(
      specificTags
        .map((tag) => (tag?.id != null ? String(tag.id).trim() : ""))
        .filter(Boolean),
    ),
  ].slice(0, 2);

  /** @type {Record<string, unknown>[]} */
  const broaderEvents = [];
  const seenBroaderEvent = new Set();

  function pushBroaderEvents(batch) {
    for (const row of batch) {
      const id = row?.id != null ? String(row.id).trim() : "";
      if (!id || sameEventIds.has(id) || seenBroaderEvent.has(id)) continue;
      seenBroaderEvent.add(id);
      broaderEvents.push(row);
    }
  }

  // Series: recurring events; exclude Same Occurrence; keep event+markets together.
  for (const sid of seriesIds) {
    try {
      const batch = await listEventsKeysetPages(
        { series_id: sid, closed: "false", limit: "20" },
        { signal, maxPages: 2 },
      );
      pushBroaderEvents(batch);
    } catch (err) {
      console.info("[related-markets:polymarket] series failed; keeping parent", {
        eventId,
        seriesId: sid,
        error: String(err?.message || err),
      });
    }
  }

  // Broader tags even when series exists — never merge tag results into Same Occurrence.
  for (const tid of tagIds) {
    try {
      const batch = await listEventsKeysetPages(
        { tag_id: tid, closed: "false", limit: "20" },
        { signal, maxPages: 1 },
      );
      pushBroaderEvents(batch);
    } catch (err) {
      console.info("[related-markets:polymarket] tag failed; keeping parent", {
        eventId,
        tagId: tid,
        error: String(err?.message || err),
      });
    }
  }

  const broaderPack = broaderFromEvents(broaderEvents, excludeId, sameEventIds);
  const broader = broaderPack.markets;

  return {
    sameOccurrence,
    broader,
    meta: {
      venue: "polymarket",
      eventId,
      gameId,
      seriesId,
      seriesIds,
      tagIds,
      marketId: excludeId,
      unresolvedParent: false,
      parentOnly: false,
      parentMarketCount,
      siblingsFailed,
      occurrenceEventIds: [...sameEventIds],
      sameOccurrenceTotal: samePack.total,
      sameOccurrenceTruncated: samePack.truncated,
      broaderTotal: broaderPack.total,
      broaderTruncated: broaderPack.truncated,
    },
  };
}
