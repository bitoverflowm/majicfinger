/**
 * MatchStep / Enrich candidate row labels: event/market title, sports-politics
 * matchup, selected outcome, open + close dates.
 */

import {
  isGenericKalshiSeriesTitle,
  matchupFromKalshiWinLabels,
} from "@/lib/markets/dualVenueExplore";

function str(value) {
  return String(value ?? "").trim();
}

/** Epoch ms from ISO / epoch seconds / ms. */
export function matchCandidateTimeMs(value) {
  if (value == null || value === "") return 0;
  if (typeof value === "number" && Number.isFinite(value)) {
    if (value <= 0) return 0;
    return value > 1e12 ? value : value * 1000;
  }
  const text = str(value);
  if (/^\d{10,13}$/.test(text)) {
    const n = Number(text);
    return n > 1e12 ? n : n * 1000;
  }
  const parsed = Date.parse(text.replace(" ", "T").replace(/\+00$/, "Z"));
  return Number.isFinite(parsed) ? parsed : 0;
}

export function formatMatchCandidateDate(value) {
  const ms = matchCandidateTimeMs(value);
  if (!ms) return "";
  return new Date(ms).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** "MOUZ vs 100 Thieves BO3" / "Utah vs. Denver — Utah wins" → matchup head. */
export function extractVsMatchup(text) {
  const raw = str(text);
  if (!raw) return "";
  const head = raw.includes(" — ") ? raw.split(" — ")[0].trim() : raw;
  if (!/\bvs\.?\b/i.test(head)) return "";
  return head.replace(/\s+/g, " ").trim();
}

function looksLikeBareOutcome(text) {
  const q = str(text);
  if (!q) return true;
  if (isGenericKalshiSeriesTitle(q)) return true;
  if (/\bvs\.?\b/i.test(q)) return false;
  if (q.includes(" — ")) return false;
  if (/^[A-Z]{2,5}:\s+.+\s+vs\s+/i.test(q)) return false;
  if (/\b(wins?|beat|cover|over|under|spread|moneyline)\b/i.test(q) && q.length < 72) return true;
  return q.length < 40;
}

function outcomeFromMarket(market) {
  const yes = str(market?.yesSubtitle || market?.yes_sub_title || market?.subtitle);
  if (yes && !/^(yes|no)$/i.test(yes)) return yes;
  const outcomes = Array.isArray(market?.outcomes) ? market.outcomes.map(str).filter(Boolean) : [];
  const meaningful = outcomes.filter((row) => row && !/^(yes|no)$/i.test(row));
  if (meaningful.length) return meaningful[0];
  if (looksLikeBareOutcome(str(market?.title || market?.question)) && yes) return yes;
  return "";
}

/**
 * @param {"kalshi" | "polymarket"} venue
 * @param {Record<string, unknown> | null | undefined} market
 * @returns {{
 *   title: string;
 *   matchup: string;
 *   outcome: string;
 *   openLabel: string;
 *   closeLabel: string;
 *   openMs: number;
 *   closeMs: number;
 *   ticker: string;
 * }}
 */
export function matchCandidateDisplayParts(venue, market) {
  const row = market && typeof market === "object" ? market : {};
  const ticker = str(
    venue === "kalshi"
      ? row.marketTicker || row.ticker
      : row.slug || row.conditionId || "",
  );
  const marketTitle = str(row.title || row.question || row.groupItemTitle || "");
  const eventRaw = str(
    row.eventTitle ||
      row.event_title ||
      row.suggestionTitle ||
      (venue === "polymarket" ? row.eventSlug : ""),
  );
  const eventTitle = eventRaw && !isGenericKalshiSeriesTitle(eventRaw) ? eventRaw : "";
  const yes = str(row.yesSubtitle || row.yes_sub_title || row.subtitle);
  const no = str(row.noSubtitle || row.no_sub_title);
  const outcomes = Array.isArray(row.outcomes) ? row.outcomes.map(str).filter(Boolean) : [];
  const winMatchup = matchupFromKalshiWinLabels(yes || outcomes[0], no || outcomes[1]);
  const vsMatchup =
    extractVsMatchup(eventTitle) ||
    extractVsMatchup(marketTitle) ||
    extractVsMatchup(str(row.suggestionTitle));

  let matchup = "";
  if (vsMatchup) matchup = vsMatchup;
  else if (winMatchup) matchup = winMatchup;
  else if (eventTitle && /\bvs\.?\b/i.test(eventTitle)) matchup = eventTitle;

  // Event/market title: prefer real event name, then market title, never a bare ticker alone when title exists.
  let title = "";
  if (eventTitle && !looksLikeBareOutcome(eventTitle)) title = eventTitle;
  else if (marketTitle && !looksLikeBareOutcome(marketTitle)) title = marketTitle;
  else if (eventTitle) title = eventTitle;
  else if (marketTitle) title = marketTitle;
  else title = ticker || "Market";

  // If title collapsed to the outcome-only line, promote matchup/event as the title.
  if (looksLikeBareOutcome(title) && matchup && matchup.toLowerCase() !== title.toLowerCase()) {
    title = matchup;
  }

  // Keep matchup visible even when it equals the title for sports/politics (user asked always).
  if (!matchup && extractVsMatchup(title)) matchup = extractVsMatchup(title);
  if (!matchup && winMatchup) matchup = winMatchup;

  let outcome = outcomeFromMarket(row);
  const outcomeKey = outcome.toLowerCase();
  if (
    outcome &&
    (outcomeKey === title.toLowerCase() || (matchup && outcomeKey === matchup.toLowerCase()))
  ) {
    outcome = "";
  }

  const openMs =
    matchCandidateTimeMs(row.openTime) ||
    matchCandidateTimeMs(row.open_time) ||
    matchCandidateTimeMs(row.openAt) ||
    matchCandidateTimeMs(row.startDate) ||
    matchCandidateTimeMs(row.start_date) ||
    matchCandidateTimeMs(row.created_time) ||
    0;
  const closeMs =
    matchCandidateTimeMs(row.closeTime) ||
    matchCandidateTimeMs(row.close_time) ||
    matchCandidateTimeMs(row.closeAt) ||
    matchCandidateTimeMs(row.endDate) ||
    matchCandidateTimeMs(row.endDateIso) ||
    matchCandidateTimeMs(row.end_date) ||
    matchCandidateTimeMs(row.endAt) ||
    matchCandidateTimeMs(row.expected_expiration_time) ||
    0;

  return {
    title,
    matchup,
    outcome,
    openLabel: formatMatchCandidateDate(openMs || undefined),
    closeLabel: formatMatchCandidateDate(closeMs || undefined),
    openMs,
    closeMs,
    ticker,
  };
}
