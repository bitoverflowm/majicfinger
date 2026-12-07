/**
 * Shared sports name matching — dictionary, resolver, search expansion, labels.
 *
 * Refresh the checked-in dictionary with:
 *   node --import ./scripts/register-alias.mjs ./scripts/refresh-sports-dictionary.mjs
 */

export {
  applySportsOverrides,
  buildSportsDictionaryIndex,
  getSportsDictionaryIndex,
  resetSportsDictionaryCache,
} from "@/lib/sportsMatching/loadDictionary";

export {
  normalizeAbbreviation,
  normalizeSportsText,
  str as sportsStr,
  uniqueNormalized,
} from "@/lib/sportsMatching/normalize";

export {
  participantMentionTexts,
  resolveCompetition,
  resolveMarketSportsEntities,
  resolveParticipant,
  resolveSportsSearchQuery,
} from "@/lib/sportsMatching/resolve";

export {
  destinationNamesForParticipant,
  expandCrossVenueSportsQueries,
  expandSportsSearchQueries,
} from "@/lib/sportsMatching/searchExpand";

export {
  applySportsVerificationToCandidates,
  sportsGameStartMs,
  verifyCrossVenueSportsCandidate,
} from "@/lib/sportsMatching/verifyMatch";

export {
  canonicalSportsMarketLabel,
  canonicalSportsSearchLabel,
  canonicalizeSportsText,
} from "@/lib/sportsMatching/labels";
