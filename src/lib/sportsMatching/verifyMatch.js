/**
 * Verify a cross-venue candidate against resolved participants and game timing.
 */

import { getSportsDictionaryIndex } from "@/lib/sportsMatching/loadDictionary";
import { normalizeSportsText, str } from "@/lib/sportsMatching/normalize";
import { resolveMarketSportsEntities } from "@/lib/sportsMatching/resolve";

/**
 * @typedef {import("@/lib/sportsMatching/loadDictionary").SportsVenue} SportsVenue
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
 * @param {Record<string, unknown>} market
 * @returns {number | null}
 */
export function sportsGameStartMs(market) {
  return (
    parseTimeMs(market?.gameAt) ||
    parseTimeMs(market?.eventStartTime) ||
    parseTimeMs(market?.startTime) ||
    parseTimeMs(market?.open_time) ||
    parseTimeMs(market?.openTime) ||
    parseTimeMs(market?.start_date) ||
    null
  );
}

/**
 * @param {import("@/lib/sportsMatching/loadDictionary").SportsParticipant[]} participants
 * @param {Record<string, unknown>} candidate
 * @param {SportsVenue} candidateVenue
 */
function candidateCoversParticipants(participants, candidate, candidateVenue) {
  if (!participants.length) return { ok: true, covered: 0, reasons: [] };
  const entities = resolveMarketSportsEntities(candidate, { venue: candidateVenue });
  const candidateIds = new Set(entities.resolvedParticipants.map((row) => row.id));
  const hay = normalizeSportsText(
    [
      candidate.title,
      candidate.question,
      candidate.eventTitle,
      candidate.yesSubtitle,
      candidate.noSubtitle,
      ...(Array.isArray(candidate.outcomes) ? candidate.outcomes : []),
    ]
      .filter(Boolean)
      .join(" "),
  );

  /** @type {string[]} */
  const reasons = [];
  let covered = 0;
  for (const participant of participants) {
    if (candidateIds.has(participant.id)) {
      covered += 1;
      reasons.push(`Candidate resolved to ${participant.displayName}`);
      continue;
    }
    const aliases = [
      participant.displayName,
      ...(participant.aliases || []),
      participant.venues?.polymarket?.name,
      participant.venues?.polymarket?.alias,
      participant.venues?.kalshi?.name,
      ...(participant.abbreviations || []),
    ]
      .map(normalizeSportsText)
      .filter(Boolean);
    const hit = aliases.some((alias) => alias.length >= 2 && (hay === alias || hay.includes(alias)));
    if (hit) {
      covered += 1;
      reasons.push(`Candidate text mentions ${participant.displayName}`);
    }
  }
  return { ok: covered > 0, covered, reasons };
}

/**
 * @param {{
 *   sourceMarket: Record<string, unknown>;
 *   sourceVenue: SportsVenue;
 *   candidateMarket: Record<string, unknown>;
 *   candidateVenue: SportsVenue;
 *   maxStartDeltaMs?: number;
 *   index?: import("@/lib/sportsMatching/loadDictionary").SportsDictionaryIndex;
 * }} input
 * @returns {{
 *   ok: boolean;
 *   ambiguous: boolean;
 *   scoreBonus: number;
 *   reasons: string[];
 *   warnings: string[];
 * }}
 */
export function verifyCrossVenueSportsCandidate(input) {
  const index = input.index || getSportsDictionaryIndex();
  const source = resolveMarketSportsEntities(input.sourceMarket, {
    venue: input.sourceVenue,
    index,
  });
  /** @type {string[]} */
  const reasons = [];
  /** @type {string[]} */
  const warnings = [];

  if (source.ambiguous && !source.resolvedParticipants.length) {
    return {
      ok: false,
      ambiguous: true,
      scoreBonus: 0,
      reasons: [],
      warnings: ["Source sports participants are ambiguous — refusing silent match"],
    };
  }

  if (!source.competition || !source.resolvedParticipants.length) {
    return {
      ok: true,
      ambiguous: false,
      scoreBonus: 0,
      reasons: [],
      warnings: ["No sports dictionary resolution on source — leaving fuzzy match unchanged"],
    };
  }

  const coverage = candidateCoversParticipants(
    source.resolvedParticipants,
    input.candidateMarket,
    input.candidateVenue,
  );
  if (!coverage.ok) {
    return {
      ok: false,
      ambiguous: false,
      scoreBonus: 0,
      reasons: [],
      warnings: [`Candidate missing resolved participants (${source.resolvedParticipants.map((p) => p.displayName).join(", ")})`],
    };
  }
  reasons.push(...coverage.reasons);

  let scoreBonus = 0.18 * coverage.covered;
  if (source.competition) {
    const candidateCompetition = resolveMarketSportsEntities(input.candidateMarket, {
      venue: input.candidateVenue,
      index,
    }).competition;
    if (candidateCompetition && candidateCompetition.id === source.competition.id) {
      scoreBonus += 0.12;
      reasons.push(`Same competition (${source.competition.displayName})`);
    }
  }

  const sourceStart = sportsGameStartMs(input.sourceMarket);
  const candidateStart = sportsGameStartMs(input.candidateMarket);
  const maxDelta = Number.isFinite(input.maxStartDeltaMs) ? Number(input.maxStartDeltaMs) : 6 * 60 * 60 * 1000;
  if (sourceStart != null && candidateStart != null) {
    const delta = Math.abs(sourceStart - candidateStart);
    if (delta <= maxDelta) {
      scoreBonus += 0.14;
      reasons.push("Game start times align");
    } else {
      warnings.push(`Game start mismatch (${Math.round(delta / 60000)}m)`);
      scoreBonus -= 0.2;
    }
  }

  return {
    ok: true,
    ambiguous: false,
    scoreBonus,
    reasons,
    warnings,
  };
}

/**
 * Drop / demote candidates that fail sports verification when the source resolved cleanly.
 * @param {object[]} candidates
 * @param {(row: object) => Record<string, unknown>} getMarket
 * @param {{
 *   sourceMarket: Record<string, unknown>;
 *   sourceVenue: SportsVenue;
 *   candidateVenue: SportsVenue;
 *   index?: import("@/lib/sportsMatching/loadDictionary").SportsDictionaryIndex;
 * }} opts
 */
export function applySportsVerificationToCandidates(candidates, getMarket, opts) {
  const source = resolveMarketSportsEntities(opts.sourceMarket, {
    venue: opts.sourceVenue,
    index: opts.index,
  });
  if (source.ambiguous && !source.resolvedParticipants.length) {
    return {
      candidates: [],
      blocked: true,
      reason: "Ambiguous sports source — no auto-selection",
    };
  }
  if (!source.resolvedParticipants.length) {
    return { candidates: candidates || [], blocked: false, reason: null };
  }

  /** @type {object[]} */
  const kept = [];
  for (const row of candidates || []) {
    const market = getMarket(row);
    const verified = verifyCrossVenueSportsCandidate({
      sourceMarket: opts.sourceMarket,
      sourceVenue: opts.sourceVenue,
      candidateMarket: market,
      candidateVenue: opts.candidateVenue,
      index: opts.index,
    });
    if (!verified.ok) continue;
    const next = { ...row };
    if (typeof next.score === "number") next.score = next.score + verified.scoreBonus;
    if (Array.isArray(next.reasons)) next.reasons = [...next.reasons, ...verified.reasons];
    else if (verified.reasons.length) next.reasons = [...verified.reasons];
    if (Array.isArray(next.warnings) && verified.warnings.length) {
      next.warnings = [...next.warnings, ...verified.warnings];
    }
    kept.push(next);
  }
  return { candidates: kept, blocked: false, reason: null };
}

/**
 * @param {unknown} value
 */
export function sportsVerifyDebugLabel(value) {
  return str(value);
}
