/**
 * Canonical sports display labels for Market Explore cards and War Room pins.
 */

import { getSportsDictionaryIndex } from "@/lib/sportsMatching/loadDictionary";
import { normalizeSportsText, str } from "@/lib/sportsMatching/normalize";
import {
  resolveMarketSportsEntities,
  resolveSportsSearchQuery,
} from "@/lib/sportsMatching/resolve";

/**
 * @typedef {import("@/lib/sportsMatching/loadDictionary").SportsVenue} SportsVenue
 */

/**
 * Replace known aliases in text with canonical participant display names.
 * Leaves ambiguous aliases untouched.
 * @param {string} text
 * @param {{ competitionId?: string | null; index?: import("@/lib/sportsMatching/loadDictionary").SportsDictionaryIndex }} [opts]
 */
export function canonicalizeSportsText(text, opts = {}) {
  const index = opts.index || getSportsDictionaryIndex();
  let out = str(text);
  if (!out) return "";

  const competitionIds = opts.competitionId
    ? [opts.competitionId]
    : [...index.participantsByCompetition.keys()];

  /** @type {{ start: number; end: number; replacement: string }[]} */
  const replacements = [];
  for (const competitionId of competitionIds) {
    const aliasMap = index.aliasIndex.get(competitionId);
    if (!aliasMap) continue;
    const ambiguous = index.ambiguousAliases.get(competitionId) || new Set();
    for (const [aliasKey, participantIds] of aliasMap) {
      if (!aliasKey || ambiguous.has(aliasKey) || participantIds.length !== 1) continue;
      const participant = index.participantsById.get(participantIds[0]);
      if (!participant) continue;
      if (normalizeSportsText(participant.displayName) === aliasKey) continue;
      const pattern = new RegExp(`\\b${escapeRegExp(aliasKey)}\\b`, "ig");
      let match;
      while ((match = pattern.exec(out)) != null) {
        replacements.push({
          start: match.index,
          end: match.index + match[0].length,
          replacement: participant.displayName,
        });
      }
    }
  }

  if (!replacements.length) return out;
  replacements.sort((a, b) => b.start - a.start || b.end - a.end);
  /** @type {{ start: number; end: number; replacement: string }[]} */
  const chosen = [];
  for (const row of replacements) {
    if (chosen.some((other) => !(row.end <= other.start || row.start >= other.end))) continue;
    chosen.push(row);
  }
  let result = out;
  for (const row of chosen) {
    result = `${result.slice(0, row.start)}${row.replacement}${result.slice(row.end)}`;
  }
  return result;
}

/**
 * @param {string} value
 */
function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Canonical pin / card label for a market when sports entities resolve.
 * Falls back to the original title.
 * @param {Record<string, unknown>} market
 * @param {{ venue?: SportsVenue; index?: import("@/lib/sportsMatching/loadDictionary").SportsDictionaryIndex }} [opts]
 * @returns {{ label: string; canonical: boolean; competitionId: string | null }}
 */
export function canonicalSportsMarketLabel(market, opts = {}) {
  const index = opts.index || getSportsDictionaryIndex();
  const title = str(market?.title || market?.question || market?.eventTitle || "");
  const entities = resolveMarketSportsEntities(market, {
    venue: opts.venue,
    index,
  });

  if (entities.resolvedParticipants.length >= 2) {
    const [a, b] = entities.resolvedParticipants;
    const league = entities.competition?.displayName;
    const matchup = `${a.displayName} vs ${b.displayName}`;
    return {
      label: league ? `${league}: ${matchup}` : matchup,
      canonical: true,
      competitionId: entities.competition?.id || null,
    };
  }

  if (entities.resolvedParticipants.length === 1) {
    const participant = entities.resolvedParticipants[0];
    const canonicalTitle = canonicalizeSportsText(title, {
      competitionId: entities.competition?.id,
      index,
    });
    if (canonicalTitle && canonicalTitle !== title) {
      return {
        label: canonicalTitle,
        canonical: true,
        competitionId: entities.competition?.id || null,
      };
    }
    if (title && normalizeSportsText(title).includes(normalizeSportsText(participant.displayName))) {
      return { label: title, canonical: true, competitionId: entities.competition?.id || null };
    }
    return {
      label: participant.displayName,
      canonical: true,
      competitionId: entities.competition?.id || null,
    };
  }

  return {
    label: title,
    canonical: false,
    competitionId: entities.competition?.id || null,
  };
}

/**
 * Explore search helper: if the query resolves, return canonical display name.
 * @param {string} query
 * @param {{ index?: import("@/lib/sportsMatching/loadDictionary").SportsDictionaryIndex }} [opts]
 */
export function canonicalSportsSearchLabel(query, opts = {}) {
  const resolution = resolveSportsSearchQuery(query, opts);
  if (resolution.status === "resolved" && resolution.participant) {
    return resolution.participant.displayName;
  }
  return null;
}
