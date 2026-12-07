/**
 * Load the checked-in sports dictionary, apply overrides, and build lookup indexes.
 */

import dictionaryJson from "@/lib/sportsMatching/dictionary.json";
import overridesJson from "@/lib/sportsMatching/overrides.json";
import {
  normalizeAbbreviation,
  normalizeSportsText,
  str,
  uniqueNormalized,
} from "@/lib/sportsMatching/normalize";

/** @typedef {"team" | "individual"} ParticipantKind */
/** @typedef {"kalshi" | "polymarket"} SportsVenue */

/**
 * @typedef {{
 *   id: string;
 *   sport: string;
 *   displayName: string;
 *   aliases: string[];
 *   venues: {
 *     polymarket?: { sport?: string; seriesIds?: string[]; tagIds?: string[]; primaryTagId?: number | null };
 *     kalshi?: { leagues?: string[]; seriesTickers?: string[] };
 *   };
 * }} SportsCompetition
 */

/**
 * @typedef {{
 *   id: string;
 *   competitionId: string;
 *   kind: ParticipantKind;
 *   displayName: string;
 *   abbreviations: string[];
 *   aliases: string[];
 *   venues: {
 *     polymarket?: { teamId?: number | string; name?: string; abbreviation?: string; alias?: string; providerId?: number | string | null };
 *     kalshi?: { structuredTargetId?: string; name?: string; abbreviation?: string; market?: string; type?: string };
 *   };
 * }} SportsParticipant
 */

/**
 * @typedef {{
 *   version: number;
 *   generatedAt: string | null;
 *   competitions: SportsCompetition[];
 *   participants: SportsParticipant[];
 *   reports?: { missingMappings?: string[]; aliasCollisions?: string[] };
 * }} SportsDictionary
 */

/**
 * @typedef {{
 *   dictionary: SportsDictionary;
 *   competitionsById: Map<string, SportsCompetition>;
 *   participantsById: Map<string, SportsParticipant>;
 *   participantsByCompetition: Map<string, SportsParticipant[]>;
 *   competitionByPolySport: Map<string, string>;
 *   competitionByKalshiLeague: Map<string, string>;
 *   competitionByKalshiSeries: Map<string, string>;
 *   polyTeamIdToParticipant: Map<string, string>;
 *   kalshiIdToParticipant: Map<string, string>;
 *   aliasIndex: Map<string, Map<string, string[]>>;
 *   abbreviationIndex: Map<string, Map<string, string[]>>;
 *   ambiguousAliases: Map<string, Set<string>>;
 * }} SportsDictionaryIndex
 */

/** @type {SportsDictionaryIndex | null} */
let cachedIndex = null;

/**
 * @param {SportsDictionary} dict
 * @param {typeof overridesJson} overrides
 * @returns {SportsDictionary}
 */
export function applySportsOverrides(dict, overrides = overridesJson) {
  const competitions = (dict.competitions || []).map((row) => ({
    ...row,
    aliases: [...(row.aliases || [])],
    venues: {
      polymarket: row.venues?.polymarket ? { ...row.venues.polymarket } : undefined,
      kalshi: row.venues?.kalshi ? { ...row.venues.kalshi } : undefined,
    },
  }));
  const participants = (dict.participants || []).map((row) => ({
    ...row,
    abbreviations: [...(row.abbreviations || [])],
    aliases: [...(row.aliases || [])],
    venues: {
      polymarket: row.venues?.polymarket ? { ...row.venues.polymarket } : undefined,
      kalshi: row.venues?.kalshi ? { ...row.venues.kalshi } : undefined,
    },
  }));

  const competitionById = new Map(competitions.map((c) => [c.id, c]));
  const participantById = new Map(participants.map((p) => [p.id, p]));

  const competitionAliases = overrides?.competitionAliases || {};
  for (const [competitionId, aliases] of Object.entries(competitionAliases)) {
    const competition = competitionById.get(competitionId);
    if (!competition) continue;
    competition.aliases = uniqueNormalized([...(competition.aliases || []), ...aliases]);
  }

  for (const link of overrides?.forceLink || []) {
    let participant = participantById.get(str(link.participantId));
    if (!participant) {
      participant = {
        id: str(link.participantId),
        competitionId: str(link.competitionId) || str(link.participantId).split(":")[0],
        kind: /** @type {ParticipantKind} */ (str(link.kind) || "team"),
        displayName: str(link.displayName) || str(link.participantId),
        abbreviations: [],
        aliases: [],
        venues: {},
      };
      participants.push(participant);
      participantById.set(participant.id, participant);
    }
    if (str(link.displayName)) participant.displayName = str(link.displayName);
    if (str(link.kind)) participant.kind = /** @type {ParticipantKind} */ (str(link.kind));
    if (link.polymarketTeamId != null) {
      participant.venues.polymarket = {
        ...(participant.venues.polymarket || {}),
        teamId: link.polymarketTeamId,
      };
    }
    if (link.kalshiStructuredTargetId) {
      participant.venues.kalshi = {
        ...(participant.venues.kalshi || {}),
        structuredTargetId: link.kalshiStructuredTargetId,
      };
    }
  }

  for (const row of overrides?.participantAliases || []) {
    const participant = participantById.get(str(row.participantId));
    if (!participant) continue;
    if (row.competitionId && participant.competitionId !== row.competitionId) continue;
    participant.aliases = uniqueNormalized([...(participant.aliases || []), ...(row.aliases || [])]);
  }

  const ignorePoly = new Set((overrides?.ignorePolymarketTeamIds || []).map((id) => String(id)));
  const ignoreKalshi = new Set((overrides?.ignoreKalshiStructuredTargetIds || []).map((id) => String(id)));
  const filtered = participants.filter((participant) => {
    const polyId = participant.venues?.polymarket?.teamId;
    const kalshiId = participant.venues?.kalshi?.structuredTargetId;
    if (polyId != null && ignorePoly.has(String(polyId))) return false;
    if (kalshiId && ignoreKalshi.has(String(kalshiId))) return false;
    return true;
  });

  return {
    version: Number(dict.version) || 1,
    generatedAt: dict.generatedAt || null,
    competitions,
    participants: filtered,
    reports: dict.reports || {},
  };
}

/**
 * @param {SportsDictionary} dict
 * @param {typeof overridesJson} [overrides]
 * @returns {SportsDictionaryIndex}
 */
export function buildSportsDictionaryIndex(dict, overrides = overridesJson) {
  const dictionary = applySportsOverrides(dict, overrides);
  /** @type {SportsDictionaryIndex} */
  const index = {
    dictionary,
    competitionsById: new Map(),
    participantsById: new Map(),
    participantsByCompetition: new Map(),
    competitionByPolySport: new Map(),
    competitionByKalshiLeague: new Map(),
    competitionByKalshiSeries: new Map(),
    polyTeamIdToParticipant: new Map(),
    kalshiIdToParticipant: new Map(),
    aliasIndex: new Map(),
    abbreviationIndex: new Map(),
    ambiguousAliases: new Map(),
  };

  for (const competition of dictionary.competitions) {
    index.competitionsById.set(competition.id, competition);
    const polySport = normalizeSportsText(competition.venues?.polymarket?.sport || competition.id);
    if (polySport) index.competitionByPolySport.set(polySport, competition.id);
    for (const league of competition.venues?.kalshi?.leagues || []) {
      const key = normalizeSportsText(league);
      if (key) index.competitionByKalshiLeague.set(key, competition.id);
    }
    for (const series of competition.venues?.kalshi?.seriesTickers || []) {
      const key = normalizeAbbreviation(series);
      if (key) index.competitionByKalshiSeries.set(key, competition.id);
    }
    for (const alias of competition.aliases || []) {
      const key = normalizeSportsText(alias);
      if (key) index.competitionByPolySport.set(key, competition.id);
    }
  }

  for (const row of overrides?.ambiguousExactAliases || []) {
    const competitionId = str(row.competitionId);
    const alias = normalizeSportsText(row.alias);
    if (!competitionId || !alias) continue;
    if (!index.ambiguousAliases.has(competitionId)) index.ambiguousAliases.set(competitionId, new Set());
    index.ambiguousAliases.get(competitionId).add(alias);
  }

  for (const participant of dictionary.participants) {
    index.participantsById.set(participant.id, participant);
    if (!index.participantsByCompetition.has(participant.competitionId)) {
      index.participantsByCompetition.set(participant.competitionId, []);
    }
    index.participantsByCompetition.get(participant.competitionId).push(participant);

    const polyId = participant.venues?.polymarket?.teamId;
    if (polyId != null) index.polyTeamIdToParticipant.set(String(polyId), participant.id);
    const kalshiId = participant.venues?.kalshi?.structuredTargetId;
    if (kalshiId) index.kalshiIdToParticipant.set(String(kalshiId), participant.id);

    if (!index.aliasIndex.has(participant.competitionId)) {
      index.aliasIndex.set(participant.competitionId, new Map());
    }
    if (!index.abbreviationIndex.has(participant.competitionId)) {
      index.abbreviationIndex.set(participant.competitionId, new Map());
    }
    const aliasMap = index.aliasIndex.get(participant.competitionId);
    const abbrMap = index.abbreviationIndex.get(participant.competitionId);

    /** @type {string[]} */
    const aliasValues = [
      participant.displayName,
      ...(participant.aliases || []),
      participant.venues?.polymarket?.name,
      participant.venues?.polymarket?.alias,
      participant.venues?.kalshi?.name,
      participant.venues?.kalshi?.market,
    ].filter(Boolean);

    for (const alias of uniqueNormalized(aliasValues)) {
      const key = normalizeSportsText(alias);
      if (!key) continue;
      if (!aliasMap.has(key)) aliasMap.set(key, []);
      if (!aliasMap.get(key).includes(participant.id)) aliasMap.get(key).push(participant.id);
    }

    for (const abbr of participant.abbreviations || []) {
      const key = normalizeAbbreviation(abbr);
      if (!key) continue;
      if (!abbrMap.has(key)) abbrMap.set(key, []);
      if (!abbrMap.get(key).includes(participant.id)) abbrMap.get(key).push(participant.id);
    }
    const polyAbbr = participant.venues?.polymarket?.abbreviation;
    const kalshiAbbr = participant.venues?.kalshi?.abbreviation;
    for (const abbr of [polyAbbr, kalshiAbbr]) {
      const key = normalizeAbbreviation(abbr);
      if (!key) continue;
      if (!abbrMap.has(key)) abbrMap.set(key, []);
      if (!abbrMap.get(key).includes(participant.id)) abbrMap.get(key).push(participant.id);
    }
  }

  return index;
}

/**
 * @param {{ dictionary?: SportsDictionary; overrides?: typeof overridesJson; forceReload?: boolean }} [opts]
 * @returns {SportsDictionaryIndex}
 */
export function getSportsDictionaryIndex(opts = {}) {
  if (!opts.forceReload && !opts.dictionary && !opts.overrides && cachedIndex) {
    return cachedIndex;
  }
  const index = buildSportsDictionaryIndex(
    opts.dictionary || /** @type {SportsDictionary} */ (dictionaryJson),
    opts.overrides || overridesJson,
  );
  if (!opts.dictionary && !opts.overrides) cachedIndex = index;
  return index;
}

export function resetSportsDictionaryCache() {
  cachedIndex = null;
}
