/**
 * Expand search queries with the destination venue’s names/codes.
 * Used by Market Explore and the Kalshi ↔ Polymarket recipe.
 */

import { getSportsDictionaryIndex } from "@/lib/sportsMatching/loadDictionary";
import {
  normalizeSportsText,
  str,
  uniqueNormalized,
} from "@/lib/sportsMatching/normalize";
import {
  resolveMarketSportsEntities,
  resolveSportsSearchQuery,
} from "@/lib/sportsMatching/resolve";

/**
 * @typedef {import("@/lib/sportsMatching/loadDictionary").SportsVenue} SportsVenue
 * @typedef {import("@/lib/sportsMatching/loadDictionary").SportsParticipant} SportsParticipant
 */

/**
 * Destination-venue display names / abbreviations for a participant.
 * @param {SportsParticipant} participant
 * @param {SportsVenue} destVenue
 * @returns {string[]}
 */
export function destinationNamesForParticipant(participant, destVenue) {
  if (!participant) return [];
  /** @type {string[]} */
  const names = [];
  if (destVenue === "polymarket") {
    const poly = participant.venues?.polymarket;
    if (poly?.name) names.push(poly.name);
    if (poly?.alias) names.push(poly.alias);
    if (poly?.abbreviation) names.push(String(poly.abbreviation).toUpperCase());
  } else if (destVenue === "kalshi") {
    const kalshi = participant.venues?.kalshi;
    if (kalshi?.name) names.push(kalshi.name);
    if (kalshi?.abbreviation) names.push(String(kalshi.abbreviation).toUpperCase());
    // Prefer nickname/alias over shared city "market" labels when searching.
    for (const alias of participant.aliases || []) names.push(alias);
  }
  names.push(participant.displayName);
  for (const abbr of participant.abbreviations || []) names.push(abbr);
  return uniqueNormalized(names);
}

/**
 * Build destination-venue search queries from a resolved source market.
 * @param {Record<string, unknown>} sourceMarket
 * @param {{
 *   sourceVenue: SportsVenue;
 *   destVenue: SportsVenue;
 *   index?: import("@/lib/sportsMatching/loadDictionary").SportsDictionaryIndex;
 * }} opts
 * @returns {{ queries: string[]; resolvedParticipants: SportsParticipant[]; ambiguous: boolean; competitionId: string | null }}
 */
export function expandCrossVenueSportsQueries(sourceMarket, opts) {
  const index = opts.index || getSportsDictionaryIndex();
  const entities = resolveMarketSportsEntities(sourceMarket, {
    venue: opts.sourceVenue,
    index,
  });
  /** @type {string[]} */
  const queries = [];
  const push = (q) => {
    const next = str(q);
    if (next.length < 2) return;
    if (queries.some((existing) => existing.toLowerCase() === next.toLowerCase())) return;
    queries.push(next);
  };

  const namesPerParticipant = entities.resolvedParticipants.map((participant) =>
    destinationNamesForParticipant(participant, opts.destVenue),
  );

  for (const names of namesPerParticipant) {
    for (const name of names.slice(0, 3)) push(name);
  }

  if (namesPerParticipant.length >= 2) {
    const a = namesPerParticipant[0][0];
    const b = namesPerParticipant[1][0];
    if (a && b) {
      push(`${a} vs ${b}`);
      push(`${b} vs ${a}`);
    }
  } else if (namesPerParticipant.length === 1 && entities.competition) {
    const name = namesPerParticipant[0][0];
    if (name) push(`${name} ${entities.competition.displayName}`);
  }

  return {
    queries,
    resolvedParticipants: entities.resolvedParticipants,
    ambiguous: entities.ambiguous,
    competitionId: entities.competition?.id || null,
  };
}

/**
 * Expand a free-text Explore / War Room search with canonical + venue aliases.
 * Ambiguous aliases (e.g. bare "New York" in NFL) do not invent a single team query.
 * @param {string} query
 * @param {{ index?: import("@/lib/sportsMatching/loadDictionary").SportsDictionaryIndex }} [opts]
 * @returns {{ queries: string[]; resolution: ReturnType<typeof resolveSportsSearchQuery>; displayName: string | null }}
 */
export function expandSportsSearchQueries(query, opts = {}) {
  const index = opts.index || getSportsDictionaryIndex();
  const raw = str(query);
  const resolution = resolveSportsSearchQuery(raw, { index });
  /** @type {string[]} */
  const queries = [];
  const push = (q) => {
    const next = str(q);
    if (next.length < 2) return;
    if (queries.some((existing) => normalizeSportsText(existing) === normalizeSportsText(next))) return;
    queries.push(next);
  };
  push(raw);

  if (resolution.status === "resolved" && resolution.participant) {
    push(resolution.participant.displayName);
    for (const alias of resolution.participant.aliases || []) push(alias);
    for (const abbr of resolution.participant.abbreviations || []) push(abbr);
    const poly = resolution.participant.venues?.polymarket;
    const kalshi = resolution.participant.venues?.kalshi;
    if (poly?.name) push(poly.name);
    if (poly?.alias) push(poly.alias);
    if (kalshi?.name) push(kalshi.name);
    if (kalshi?.abbreviation) push(String(kalshi.abbreviation).toUpperCase());
    return {
      queries,
      resolution,
      displayName: resolution.participant.displayName,
    };
  }

  return {
    queries,
    resolution,
    displayName: null,
  };
}
