/**
 * One sports name resolver for Explore, cross-venue recipes, and War Room labels.
 *
 * Resolve competition from market metadata, then participants by venue ID,
 * verified abbreviation, or exact alias within that competition. Opponent +
 * game start can break collisions; ambiguous matches stay unresolved.
 */

import {
  getSportsDictionaryIndex,
} from "@/lib/sportsMatching/loadDictionary";
import {
  normalizeAbbreviation,
  normalizeSportsText,
  str,
} from "@/lib/sportsMatching/normalize";

/**
 * @typedef {import("@/lib/sportsMatching/loadDictionary").SportsDictionaryIndex} SportsDictionaryIndex
 * @typedef {import("@/lib/sportsMatching/loadDictionary").SportsParticipant} SportsParticipant
 * @typedef {import("@/lib/sportsMatching/loadDictionary").SportsCompetition} SportsCompetition
 * @typedef {import("@/lib/sportsMatching/loadDictionary").SportsVenue} SportsVenue
 */

/**
 * @typedef {{
 *   status: "resolved" | "ambiguous" | "unresolved";
 *   competition: SportsCompetition | null;
 *   participant: SportsParticipant | null;
 *   candidates: SportsParticipant[];
 *   reason: string;
 * }} ParticipantResolveResult
 */

/**
 * @param {unknown} value
 * @returns {number | null}
 */
function parseTimeMs(value) {
  if (value == null || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) {
    return value < 1e12 ? value * 1000 : value;
  }
  const ms = Date.parse(String(value));
  return Number.isFinite(ms) ? ms : null;
}

/**
 * @param {Record<string, unknown>} source
 * @returns {string}
 */
function seriesTickerFromSource(source) {
  const explicit = normalizeAbbreviation(source?.seriesTicker || source?.series_ticker);
  if (explicit) return explicit;
  const ticker = normalizeAbbreviation(source?.ticker || source?.eventTicker || source?.event_ticker);
  if (!ticker) return "";
  const dash = ticker.indexOf("-");
  return dash > 0 ? ticker.slice(0, dash) : ticker;
}

/**
 * @param {Record<string, unknown>} source
 * @returns {string[]}
 */
function tagTexts(source) {
  const tags = Array.isArray(source?.tags) ? source.tags : [];
  return tags
    .map((tag) => {
      if (typeof tag === "string") return tag;
      if (tag && typeof tag === "object") {
        return str(/** @type {Record<string, unknown>} */ (tag).label || /** @type {Record<string, unknown>} */ (tag).slug);
      }
      return "";
    })
    .filter(Boolean);
}

/**
 * Identify competition from venue market metadata (series, league, sport, tags).
 * @param {Record<string, unknown> | null | undefined} source
 * @param {{ index?: SportsDictionaryIndex }} [opts]
 * @returns {SportsCompetition | null}
 */
export function resolveCompetition(source, opts = {}) {
  const index = opts.index || getSportsDictionaryIndex();
  const market = source && typeof source === "object" ? source : {};

  const polySport = normalizeSportsText(
    market.sport || market.league || market.sportsMarketType || market.sports_market_type || "",
  );
  if (polySport && index.competitionByPolySport.has(polySport)) {
    return index.competitionsById.get(index.competitionByPolySport.get(polySport)) || null;
  }

  const kalshiLeague = normalizeSportsText(market.league || market.details?.league || "");
  if (kalshiLeague && index.competitionByKalshiLeague.has(kalshiLeague)) {
    return index.competitionsById.get(index.competitionByKalshiLeague.get(kalshiLeague)) || null;
  }

  const series = seriesTickerFromSource(market);
  if (series && index.competitionByKalshiSeries.has(series)) {
    return index.competitionsById.get(index.competitionByKalshiSeries.get(series)) || null;
  }

  // Series ticker often embeds league (KXNFLGAME → NFL).
  if (series) {
    for (const [leagueKey, competitionId] of index.competitionByKalshiLeague) {
      const compact = leagueKey.replace(/\s+/g, "");
      if (compact && series.includes(compact.toUpperCase())) {
        return index.competitionsById.get(competitionId) || null;
      }
    }
    for (const [sportKey, competitionId] of index.competitionByPolySport) {
      const compact = normalizeAbbreviation(sportKey);
      if (compact && compact.length >= 3 && series.includes(compact)) {
        return index.competitionsById.get(competitionId) || null;
      }
    }
  }

  for (const tag of tagTexts(market)) {
    const key = normalizeSportsText(tag);
    if (index.competitionByPolySport.has(key)) {
      return index.competitionsById.get(index.competitionByPolySport.get(key)) || null;
    }
    if (index.competitionByKalshiLeague.has(key)) {
      return index.competitionsById.get(index.competitionByKalshiLeague.get(key)) || null;
    }
  }

  const hay = normalizeSportsText(
    [market.title, market.question, market.eventTitle, market.seriesTitle, market.category]
      .filter(Boolean)
      .join(" "),
  );
  if (hay) {
    for (const competition of index.dictionary.competitions) {
      const names = [competition.displayName, competition.id, ...(competition.aliases || [])]
        .map(normalizeSportsText)
        .filter(Boolean);
      for (const name of names) {
        if (name.length >= 3 && (hay === name || hay.includes(` ${name} `) || hay.startsWith(`${name} `) || hay.endsWith(` ${name}`))) {
          return competition;
        }
      }
    }
  }

  return null;
}

/**
 * @param {SportsDictionaryIndex} index
 * @param {string} competitionId
 * @param {string[]} participantIds
 * @returns {SportsParticipant[]}
 */
function participantsFromIds(index, competitionId, participantIds) {
  /** @type {SportsParticipant[]} */
  const out = [];
  const seen = new Set();
  for (const id of participantIds || []) {
    if (!id || seen.has(id)) continue;
    const row = index.participantsById.get(id);
    if (!row || row.competitionId !== competitionId) continue;
    seen.add(id);
    out.push(row);
  }
  return out;
}

/**
 * Resolve a participant inside a competition.
 * @param {{
 *   competitionId?: string | null;
 *   competition?: SportsCompetition | null;
 *   venue?: SportsVenue | null;
 *   venueId?: string | number | null;
 *   abbreviation?: string | null;
 *   text?: string | null;
 *   opponentText?: string | null;
 *   opponentVenueId?: string | number | null;
 *   gameStartMs?: number | null;
 *   index?: SportsDictionaryIndex;
 * }} input
 * @returns {ParticipantResolveResult}
 */
export function resolveParticipant(input = {}) {
  const index = input.index || getSportsDictionaryIndex();
  const competition =
    input.competition ||
    (input.competitionId ? index.competitionsById.get(str(input.competitionId)) : null) ||
    null;
  if (!competition) {
    return {
      status: "unresolved",
      competition: null,
      participant: null,
      candidates: [],
      reason: "Competition unknown",
    };
  }

  const competitionId = competition.id;
  const ambiguousSet = index.ambiguousAliases.get(competitionId) || new Set();

  if (input.venue && input.venueId != null && str(input.venueId)) {
    const map =
      input.venue === "polymarket" ? index.polyTeamIdToParticipant : index.kalshiIdToParticipant;
    const participantId = map.get(String(input.venueId));
    const participant = participantId ? index.participantsById.get(participantId) : null;
    if (participant && participant.competitionId === competitionId) {
      return {
        status: "resolved",
        competition,
        participant,
        candidates: [participant],
        reason: `Venue id ${input.venue}:${input.venueId}`,
      };
    }
  }

  const abbr = normalizeAbbreviation(input.abbreviation);
  if (abbr) {
    const hits = participantsFromIds(
      index,
      competitionId,
      index.abbreviationIndex.get(competitionId)?.get(abbr) || [],
    );
    if (hits.length === 1) {
      return {
        status: "resolved",
        competition,
        participant: hits[0],
        candidates: hits,
        reason: `Abbreviation ${abbr}`,
      };
    }
    if (hits.length > 1) {
      const narrowed = narrowWithOpponent(hits, input, index, competitionId);
      if (narrowed.status !== "ambiguous") return narrowed;
      return {
        status: "ambiguous",
        competition,
        participant: null,
        candidates: hits,
        reason: `Abbreviation ${abbr} matches ${hits.length} participants`,
      };
    }
  }

  const textKey = normalizeSportsText(input.text);
  if (textKey) {
    if (ambiguousSet.has(textKey)) {
      const hits = participantsFromIds(
        index,
        competitionId,
        index.aliasIndex.get(competitionId)?.get(textKey) || [],
      );
      const narrowed = narrowWithOpponent(hits.length ? hits : listCompetitionParticipants(index, competitionId), input, index, competitionId);
      if (narrowed.status === "resolved") return narrowed;
      return {
        status: "ambiguous",
        competition,
        participant: null,
        candidates: hits.length ? hits : narrowed.candidates,
        reason: `Alias "${input.text}" is marked ambiguous for ${competitionId}`,
      };
    }

    const hits = participantsFromIds(
      index,
      competitionId,
      index.aliasIndex.get(competitionId)?.get(textKey) || [],
    );
    if (hits.length === 1) {
      return {
        status: "resolved",
        competition,
        participant: hits[0],
        candidates: hits,
        reason: `Exact alias "${input.text}"`,
      };
    }
    if (hits.length > 1) {
      const narrowed = narrowWithOpponent(hits, input, index, competitionId);
      if (narrowed.status !== "ambiguous") return narrowed;
      return {
        status: "ambiguous",
        competition,
        participant: null,
        candidates: hits,
        reason: `Alias "${input.text}" matches ${hits.length} participants`,
      };
    }
  }

  return {
    status: "unresolved",
    competition,
    participant: null,
    candidates: [],
    reason: "No venue id, abbreviation, or exact alias match",
  };
}

/**
 * @param {SportsDictionaryIndex} index
 * @param {string} competitionId
 */
function listCompetitionParticipants(index, competitionId) {
  return index.participantsByCompetition.get(competitionId) || [];
}

/**
 * @param {SportsParticipant[]} candidates
 * @param {Parameters<typeof resolveParticipant>[0]} input
 * @param {SportsDictionaryIndex} index
 * @param {string} competitionId
 * @returns {ParticipantResolveResult}
 */
function narrowWithOpponent(candidates, input, index, competitionId) {
  const competition = index.competitionsById.get(competitionId) || null;
  if (!candidates.length) {
    return {
      status: "unresolved",
      competition,
      participant: null,
      candidates: [],
      reason: "No candidates",
    };
  }

  let narrowed = candidates;
  if (input.opponentVenueId != null && input.venue) {
    const opp = resolveParticipant({
      competitionId,
      venue: input.venue,
      venueId: input.opponentVenueId,
      index,
    });
    if (opp.status === "resolved" && opp.participant) {
      narrowed = narrowed.filter((row) => row.id !== opp.participant.id);
    }
  } else if (input.opponentText) {
    const opp = resolveParticipant({
      competitionId,
      text: input.opponentText,
      abbreviation: input.opponentText,
      index,
    });
    if (opp.status === "resolved" && opp.participant) {
      narrowed = narrowed.filter((row) => row.id !== opp.participant.id);
    }
  }

  // gameStartMs is reserved for future fixture indexes; presence alone does not
  // silently pick among city-name collisions.
  if (narrowed.length === 1) {
    return {
      status: "resolved",
      competition,
      participant: narrowed[0],
      candidates: narrowed,
      reason: "Narrowed with opponent context",
    };
  }
  return {
    status: "ambiguous",
    competition,
    participant: null,
    candidates: narrowed.length ? narrowed : candidates,
    reason: "Multiple participants remain after opponent narrowing",
  };
}

/**
 * Extract likely participant mention strings from a market.
 * @param {Record<string, unknown>} source
 * @returns {string[]}
 */
export function participantMentionTexts(source) {
  const market = source && typeof source === "object" ? source : {};
  /** @type {string[]} */
  const raw = [];
  const push = (value) => {
    const text = str(value);
    if (text) raw.push(text);
  };

  push(market.yesSubtitle || market.yes_sub_title || market.yes_subtitle);
  push(market.noSubtitle || market.no_sub_title || market.no_subtitle);
  const outcomes = Array.isArray(market.outcomes) ? market.outcomes : [];
  for (const outcome of outcomes.slice(0, 4)) {
    if (typeof outcome === "string") push(outcome);
    else if (outcome && typeof outcome === "object") {
      push(/** @type {Record<string, unknown>} */ (outcome).label || /** @type {Record<string, unknown>} */ (outcome).name);
    }
  }

  const title = str(market.title || market.question || "");
  const eventTitle = str(market.eventTitle || market.event_title || market.sub_title || "");
  for (const blob of [eventTitle, title]) {
    const vs = blob.split(/\s+vs\.?\s+/i);
    if (vs.length === 2) {
      push(vs[0]);
      push(vs[1].replace(/\s*\(.*\)\s*$/, ""));
    }
    const at = blob.split(/\s+at\s+/i);
    if (at.length === 2) {
      push(at[0]);
      push(at[1].replace(/\s*\(.*\)\s*$/, ""));
    }
  }

  // Kalshi game tickers often end with TEAMTEAM or TEAM-ABBR.
  const ticker = str(market.ticker || market.eventTicker || market.event_ticker);
  const m = ticker.match(/-(\d{2}[A-Z]{3}\d{2})([A-Z]{2,6})([A-Z]{2,6})$/i);
  if (m) {
    push(m[2]);
    push(m[3]);
  } else {
    const tail = ticker.match(/-([A-Z]{2,4})([A-Z]{2,4})$/i);
    if (tail) {
      push(tail[1]);
      push(tail[2]);
    }
  }

  const seen = new Set();
  /** @type {string[]} */
  const out = [];
  for (const item of raw) {
    const cleaned = item.replace(/\b(wins?|win|moneyline|ml)\b/gi, "").replace(/\s+/g, " ").trim();
    if (!cleaned || /^(yes|no)$/i.test(cleaned)) continue;
    const key = normalizeSportsText(cleaned);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
  }
  return out;
}

/**
 * Resolve competition + participants mentioned by a source market.
 * @param {Record<string, unknown>} source
 * @param {{ venue?: SportsVenue; index?: SportsDictionaryIndex }} [opts]
 */
export function resolveMarketSportsEntities(source, opts = {}) {
  const index = opts.index || getSportsDictionaryIndex();
  const competition = resolveCompetition(source, { index });
  /** @type {ParticipantResolveResult[]} */
  const resolutions = [];
  if (!competition) {
    return { competition: null, resolutions, resolvedParticipants: [], ambiguous: false };
  }

  const venue = opts.venue || null;
  const homeId = source?.homeTeamId || source?.home_team_id || source?.details?.home_team_id;
  const awayId = source?.awayTeamId || source?.away_team_id || source?.details?.away_team_id;
  if (venue && (homeId != null || awayId != null)) {
    if (homeId != null) {
      resolutions.push(
        resolveParticipant({
          competition,
          venue,
          venueId: homeId,
          opponentVenueId: awayId,
          index,
        }),
      );
    }
    if (awayId != null) {
      resolutions.push(
        resolveParticipant({
          competition,
          venue,
          venueId: awayId,
          opponentVenueId: homeId,
          index,
        }),
      );
    }
  }

  const mentions = participantMentionTexts(source);
  for (let i = 0; i < mentions.length; i += 1) {
    const text = mentions[i];
    const opponentText = mentions.length === 2 ? mentions[1 - i] : null;
    resolutions.push(
      resolveParticipant({
        competition,
        venue,
        text,
        abbreviation: text,
        opponentText,
        gameStartMs: parseTimeMs(source?.gameAt || source?.eventStartTime || source?.startTime || source?.open_time),
        index,
      }),
    );
  }

  /** @type {SportsParticipant[]} */
  const resolvedParticipants = [];
  const seen = new Set();
  let ambiguous = false;
  for (const row of resolutions) {
    if (row.status === "ambiguous") ambiguous = true;
    if (row.status === "resolved" && row.participant && !seen.has(row.participant.id)) {
      seen.add(row.participant.id);
      resolvedParticipants.push(row.participant);
    }
  }

  return { competition, resolutions, resolvedParticipants, ambiguous };
}

/**
 * Resolve a free-text search query (optional competition hint).
 * @param {string} query
 * @param {{ competitionId?: string | null; index?: SportsDictionaryIndex }} [opts]
 * @returns {ParticipantResolveResult}
 */
export function resolveSportsSearchQuery(query, opts = {}) {
  const index = opts.index || getSportsDictionaryIndex();
  const text = str(query);
  if (!text) {
    return {
      status: "unresolved",
      competition: null,
      participant: null,
      candidates: [],
      reason: "Empty query",
    };
  }

  /** @type {SportsCompetition[]} */
  const competitions = [];
  if (opts.competitionId && index.competitionsById.has(opts.competitionId)) {
    competitions.push(index.competitionsById.get(opts.competitionId));
  } else {
    const fromText = resolveCompetition({ title: text, tags: [text] }, { index });
    if (fromText) competitions.push(fromText);
    else competitions.push(...index.dictionary.competitions);
  }

  /** @type {SportsParticipant[]} */
  const allHits = [];
  /** @type {SportsCompetition | null} */
  let hitCompetition = null;
  for (const competition of competitions) {
    const result = resolveParticipant({
      competition,
      text,
      abbreviation: text,
      index,
    });
    if (result.status === "resolved" && result.participant) {
      return result;
    }
    if (result.status === "ambiguous") {
      return result;
    }
    if (result.candidates.length) {
      allHits.push(...result.candidates);
      hitCompetition = competition;
    }
  }

  if (allHits.length > 1) {
    return {
      status: "ambiguous",
      competition: hitCompetition,
      participant: null,
      candidates: allHits,
      reason: `Query "${text}" matches multiple participants`,
    };
  }
  if (allHits.length === 1) {
    return {
      status: "resolved",
      competition: hitCompetition || index.competitionsById.get(allHits[0].competitionId) || null,
      participant: allHits[0],
      candidates: allHits,
      reason: `Query "${text}"`,
    };
  }
  return {
    status: "unresolved",
    competition: competitions.length === 1 ? competitions[0] : null,
    participant: null,
    candidates: [],
    reason: `No exact sports match for "${text}"`,
  };
}
