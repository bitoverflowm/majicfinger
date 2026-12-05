/**
 * MatchStep / Enrich candidate row labels: event/market title, sports-politics
 * matchup, selected outcome, open + close dates, plus distinguishing meta
 * (series/league, game time, criteria snippet, ticker/id).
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

/** True when the instant carries a real clock (not midnight UTC / bare YYYY-MM-DD). */
export function matchCandidateHasClock(value) {
  if (value == null || value === "") return false;
  if (typeof value === "string") {
    const text = str(value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  }
  const ms = matchCandidateTimeMs(value);
  if (!ms) return false;
  const d = new Date(ms);
  // Use UTC so Asia/Katmandu (+5:45) doesn't turn midnight-Z into a fake game time.
  return d.getUTCHours() !== 0 || d.getUTCMinutes() !== 0 || d.getUTCSeconds() !== 0;
}

/** Date + time when the source carries a real clock; otherwise date-only. */
export function formatMatchCandidateDateTime(value) {
  const ms = matchCandidateTimeMs(value);
  if (!ms) return "";
  if (!matchCandidateHasClock(value)) return formatMatchCandidateDate(ms);
  return new Date(ms).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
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

function sameFold(a, b) {
  return str(a).toLowerCase() === str(b).toLowerCase();
}

function includesFold(hay, needle) {
  const h = str(hay).toLowerCase();
  const n = str(needle).toLowerCase();
  return Boolean(h && n && h.includes(n));
}

/** Clip criteria / description without mid-word cuts when possible. */
export function clipMatchCandidateText(text, max = 96) {
  const raw = str(text).replace(/\s+/g, " ");
  if (!raw) return "";
  if (raw.length <= max) return raw;
  const cut = raw.slice(0, max - 1);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > 40 ? cut.slice(0, sp) : cut).trim()}…`;
}

/**
 * Series / league / category label that distinguishes near-duplicate windows.
 * @param {"kalshi" | "polymarket"} venue
 * @param {Record<string, unknown>} row
 */
export function matchCandidateSeriesLabel(venue, row) {
  const seriesTitle = str(row.seriesTitle || row.series_title);
  if (seriesTitle && !isGenericKalshiSeriesTitle(seriesTitle)) return seriesTitle;

  const seriesTicker = str(row.seriesTicker || row.series_ticker).toUpperCase();
  if (seriesTicker) return seriesTicker;

  const category = str(row.category || row.groupItemTitle);
  if (category && !looksLikeBareOutcome(category) && category.length < 64) return category;

  if (venue === "polymarket") {
    const eventSlug = str(row.eventSlug || row.seriesSlug);
    if (eventSlug && eventSlug.length >= 4 && eventSlug.length <= 64) return eventSlug;
    const marketSlug = str(row.slug);
    // btc-updown-15m-1764950400 → series head before the window id.
    const seriesHead = marketSlug
      .replace(/-\d{8,}.*$/, "")
      .replace(/-(bo\d|map-\d+|moneyline)$/i, "")
      .trim();
    if (
      seriesHead &&
      seriesHead !== marketSlug &&
      seriesHead.length >= 4 &&
      seriesHead.length <= 48
    ) {
      return seriesHead;
    }
  }

  const eventTicker = str(row.eventTicker || row.event_ticker).toUpperCase();
  if (eventTicker && eventTicker !== seriesTicker) return eventTicker;
  return "";
}

/**
 * Game / window start when it carries a useful clock (not creation-midnight noise).
 * @param {Record<string, unknown>} row
 * @param {number} openMs
 */
export function matchCandidateGameTimeMs(row, openMs = 0) {
  const candidates = [
    row.gameStartTime,
    row.game_start_time,
    row.gameStart,
    row.eventStartTime,
    row.event_start_time,
    row.expected_expiration_ts,
    row.expected_expiration_time,
    row.startDate,
    row.start_date,
    row.startTime,
    row.start_time,
    row.openTime,
    row.open_time,
  ];
  for (const value of candidates) {
    const ms = matchCandidateTimeMs(value);
    if (!ms) continue;
    // Prefer timestamps with a real clock — those distinguish near-duplicate windows.
    if (matchCandidateHasClock(value)) return ms;
    if (!openMs) continue;
    const openDate = formatMatchCandidateDate(openMs);
    const thisDate = formatMatchCandidateDate(ms);
    if (thisDate && openDate && thisDate !== openDate) return ms;
  }
  // Fall back to open when it itself carries a distinguishing clock.
  if (openMs && matchCandidateHasClock(openMs)) return openMs;
  return 0;
}

/**
 * Subtitle / resolution criteria snippet that isn't just the title or outcome.
 * @param {Record<string, unknown>} row
 * @param {{ title: string; matchup: string; outcome: string }} parts
 */
export function matchCandidateCriteria(row, parts) {
  const rawCandidates = [
    row.rules_primary,
    row.rulesPrimary,
    row.rules,
    row.description,
    row.resolutionSource,
    row.groupItemTitle,
    row.subtitle,
    row.yes_sub_title,
    row.yesSubtitle,
  ];
  for (const value of rawCandidates) {
    const text = clipMatchCandidateText(value, 96);
    if (!text) continue;
    if (/^(yes|no)$/i.test(text)) continue;
    if (sameFold(text, parts.title) || sameFold(text, parts.matchup) || sameFold(text, parts.outcome)) {
      continue;
    }
    if (includesFold(parts.title, text) || includesFold(parts.matchup, text)) continue;
    // Skip ultra-short labels already shown as Outcome.
    if (parts.outcome && sameFold(text, parts.outcome)) continue;
    if (text.length < 4) continue;
    return text;
  }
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
 *   seriesLabel: string;
 *   gameTimeLabel: string;
 *   gameTimeMs: number;
 *   criteria: string;
 * }}
 */
export function matchCandidateDisplayParts(venue, market) {
  const row = market && typeof market === "object" ? market : {};
  const ticker = str(
    venue === "kalshi"
      ? row.marketTicker || row.ticker || row.eventTicker
      : row.slug || row.conditionId || row.eventSlug || "",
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
    matchCandidateTimeMs(row.expected_expiration_ts) ||
    0;

  const openLabel = formatMatchCandidateDate(openMs || undefined);
  const closeLabel = formatMatchCandidateDate(closeMs || undefined);
  const gameTimeMs = matchCandidateGameTimeMs(row, openMs);
  const gameTimeRaw = gameTimeMs ? formatMatchCandidateDateTime(gameTimeMs) : "";
  // Hide when it adds nothing beyond the open date line.
  const gameTimeLabel = gameTimeRaw && gameTimeRaw !== openLabel ? gameTimeRaw : "";

  const seriesLabel = matchCandidateSeriesLabel(venue, row);
  const criteria = matchCandidateCriteria(row, { title, matchup, outcome });

  return {
    title,
    matchup,
    outcome,
    openLabel,
    closeLabel,
    openMs,
    closeMs,
    ticker,
    seriesLabel,
    gameTimeLabel,
    gameTimeMs: gameTimeLabel ? gameTimeMs : 0,
    criteria,
  };
}
