/**
 * Reusable Polymarket ↔ Kalshi Live market matching.
 *
 * Kalshi natural-language search (embedding-suggestions) accepts only a free-text
 * `q` string — not structured event metadata. We pack title, outcomes, category,
 * and dates into that query, then score returned series/markets locally.
 *
 * Known data incompatibilities (do not paper over):
 * - Embedding hits are series/event bundles with nested markets; no API match score.
 * - Resolution rules / settlement conditions are not returned by search — exact
 *   contractual equivalence cannot be proven from search payloads alone.
 * - Volume units differ (Kalshi contracts vs Polymarket USDC notionals).
 * - Multi-outcome Polymarket markets rarely map 1:1 to binary Kalshi YES/NO.
 * - Close/expiration fields use different shapes and may be missing on either side.
 */

import {
  clipKalshiEmbeddingSearchQuery,
  isKalshiEmbeddingSearchEligible,
  KALSHI_EMBEDDING_SEARCH_QUERY_MAX,
} from "@/lib/kalshiLive/kalshiLiveEmbeddingSearch";
import { impliedChancePctFromMarketRow } from "@/lib/kalshiLive/eventCandlesticksPowerMove";
import {
  expandCrossVenueSportsQueries,
  applySportsVerificationToCandidates,
} from "@/lib/sportsMatching";

/** @typedef {"exact" | "close" | "related" | "none"} MatchTier */

/**
 * @typedef {{
 *   marketTicker: string;
 *   title: string;
 *   eventTicker?: string;
 *   seriesTicker?: string;
 *   category?: string;
 *   status?: string;
 *   openTime?: string;
 *   closeTime?: string;
 *   yesSubtitle?: string;
 *   noSubtitle?: string;
 *   chancePct?: number | null;
 *   volume?: number | null;
 *   suggestionTitle?: string;
 *   eventTitle?: string;
 *   seriesTitle?: string;
 *   raw: Record<string, unknown>;
 * }} KalshiMatchCandidateMarket
 */

/**
 * @typedef {{
 *   market: KalshiMatchCandidateMarket;
 *   score: number;
 *   tier: MatchTier;
 *   reasons: string[];
 *   warnings: string[];
 * }} KalshiMatchCandidate
 */

/**
 * @typedef {{
 *   query: string;
 *   candidates: KalshiMatchCandidate[];
 *   preselected: KalshiMatchCandidate | null;
 *   requiresUserChoice: boolean;
 *   emptyMessage: string | null;
 * }} KalshiMatchResult
 */

const STOP = new Set([
  "a",
  "an",
  "the",
  "of",
  "on",
  "in",
  "to",
  "for",
  "and",
  "or",
  "will",
  "be",
  "by",
  "at",
  "is",
  "are",
  "was",
  "were",
  "next",
  "before",
  "after",
  "with",
  "from",
  "that",
  "this",
  "market",
  "yes",
  "no",
]);

/**
 * @param {unknown} value
 * @returns {string}
 */
function str(value) {
  return String(value ?? "").trim();
}

/**
 * @param {string} text
 * @returns {string[]}
 */
export function tokenizeMatchText(text) {
  return str(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP.has(t));
}

/**
 * @param {Iterable<string>} a
 * @param {Iterable<string>} b
 */
function jaccard(a, b) {
  const A = new Set(a);
  const B = new Set(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter += 1;
  return inter / (A.size + B.size - inter);
}

/**
 * @param {unknown} value
 * @returns {number | null}
 */
function parseTimeMs(value) {
  const raw = str(value);
  if (!raw) return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * @param {Record<string, unknown>} polymarket
 * @returns {string}
 */
/**
 * Pull "Will {Candidate} win the {Election}?" → election event phrase for a
 * second embedding query (candidate-only titles poison series ranking).
 * @param {string} title
 * @returns {{ candidate: string; event: string } | null}
 */
export function parseWinElectionTitle(title) {
  const raw = str(title);
  if (!raw) return null;
  const match = raw.match(
    /^will\s+(.+?)\s+win\s+(?:the\s+)?(.+?)(?:\?|$)/i,
  );
  if (!match) return null;
  const candidate = str(match[1]);
  const event = str(match[2]).replace(/\?+\s*$/, "");
  if (!candidate || !event || event.length < 8) return null;
  return { candidate, event };
}

export function buildKalshiMatchQueryFromPolymarket(polymarket) {
  const market = polymarket && typeof polymarket === "object" ? polymarket : {};
  const sports = expandCrossVenueSportsQueries(market, {
    sourceVenue: "polymarket",
    destVenue: "kalshi",
  });
  // Prefer destination-venue sports names/codes when the dictionary resolves cleanly.
  if (!sports.ambiguous && sports.queries[0]) {
    const sportsQuery = clipKalshiEmbeddingSearchQuery(sports.queries[0]);
    if (sportsQuery && isKalshiEmbeddingSearchEligible(sportsQuery)) return sportsQuery;
  }

  const title = str(market.title || market.question || market.slug);
  const outcomes = Array.isArray(market.outcomes)
    ? market.outcomes.map((o) => str(o)).filter(Boolean)
    : [];
  // Prefer a concrete outcome label (e.g. candidate) over generic Yes/No.
  const outcomeFocus = outcomes
    .map((o) => str(o))
    .filter((o) => o && !/^(yes|no)$/i.test(o));
  const tags = Array.isArray(market.tags)
    ? market.tags.map((t) => str(t)).filter(Boolean)
    : [];
  const category = str(market.category || market.groupItemTitle || tags[0] || "");
  const end =
    str(market.endDateIso) ||
    str(market.endDate) ||
    str(market.closedTime) ||
    str(market.end_date_iso) ||
    "";

  // Kalshi embedding search rejects Query > 128 chars. Keep the title, then
  // append extras only while they still fit (do not pad with filler text).
  const extras = [
    outcomeFocus.length ? `outcomes ${outcomeFocus.join(" / ")}` : "",
    category ? `category ${category}` : "",
    end ? `resolves ${end.slice(0, 10)}` : "",
  ].filter(Boolean);

  let query = clipKalshiEmbeddingSearchQuery(title);
  for (const extra of extras) {
    const next = query ? `${query}. ${extra}` : extra;
    if (next.length <= KALSHI_EMBEDDING_SEARCH_QUERY_MAX) query = next;
  }
  return query;
}

/**
 * Significant NL keywords a human would type into Kalshi search — surnames,
 * multi-word event phrases, distinctive ≥5-char tokens. Full titles often miss
 * while a single keyword like "Lisnard" hits the series.
 * @param {Record<string, unknown>} polymarket
 * @returns {string[]}
 */
export function buildKalshiMatchKeywordQueriesFromPolymarket(polymarket) {
  const market = polymarket && typeof polymarket === "object" ? polymarket : {};
  const title = str(market.title || market.question || market.slug);
  const eventTitle = str(market.eventTitle || market.event_title || "");
  /** @type {string[]} */
  const raw = [];
  const parsed = parseWinElectionTitle(title);
  if (parsed?.candidate) {
    raw.push(parsed.candidate);
    const parts = parsed.candidate.split(/\s+/).filter(Boolean);
    if (parts.length > 1) raw.push(parts[parts.length - 1]);
  }
  if (parsed?.event) raw.push(parsed.event);

  const outcomes = Array.isArray(market.outcomes)
    ? market.outcomes.map((o) => str(o)).filter((o) => o && !/^(yes|no)$/i.test(o))
    : [];
  for (const outcome of outcomes.slice(0, 3)) raw.push(outcome);

  // Capitalized spans from the title (names / proper nouns).
  const caps = title.match(/[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*/g) || [];
  for (const span of caps) {
    if (span.length >= 5 && !/^(Will|The|Next|Before|After)$/i.test(span)) raw.push(span);
  }

  for (const token of tokenizeMatchText(`${title} ${eventTitle}`)) {
    if (token.length >= 6) raw.push(token);
  }

  /** @type {string[]} */
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    const q = clipKalshiEmbeddingSearchQuery(item);
    if (!q || !isKalshiEmbeddingSearchEligible(q)) continue;
    const key = q.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(q);
    if (out.length >= 6) break;
  }
  return out;
}

/**
 * Alternate queries that surface the parent election/series when the full
 * candidate title ranks the wrong series first — plus significant keywords.
 * @param {Record<string, unknown>} polymarket
 * @returns {string[]}
 */
export function buildKalshiMatchQueryAlternatesFromPolymarket(polymarket) {
  const market = polymarket && typeof polymarket === "object" ? polymarket : {};
  const title = str(market.title || market.question || market.slug);
  const parsed = parseWinElectionTitle(title);
  /** @type {string[]} */
  const out = [];
  if (parsed?.event) {
    const eventQ = clipKalshiEmbeddingSearchQuery(parsed.event);
    if (eventQ && isKalshiEmbeddingSearchEligible(eventQ)) out.push(eventQ);
    if (parsed.candidate) {
      const both = clipKalshiEmbeddingSearchQuery(`${parsed.candidate} ${parsed.event}`);
      if (both && isKalshiEmbeddingSearchEligible(both) && both !== eventQ) out.push(both);
      const last = parsed.candidate.split(/\s+/).filter(Boolean).pop();
      if (last && last.length >= 5) {
        const lastQ = clipKalshiEmbeddingSearchQuery(last);
        if (lastQ && isKalshiEmbeddingSearchEligible(lastQ)) out.push(lastQ);
      }
    }
  }
  for (const keyword of buildKalshiMatchKeywordQueriesFromPolymarket(polymarket)) {
    if (!out.some((q) => q.toLowerCase() === keyword.toLowerCase())) out.push(keyword);
  }
  return out;
}

/**
 * @param {Record<string, unknown>} polymarket
 * @returns {{ yesLabel: string; noLabel: string | null; isBinary: boolean; outcomeCount: number }}
 */
export function polymarketOutcomeShape(polymarket) {
  const outcomes = Array.isArray(polymarket?.outcomes)
    ? polymarket.outcomes.map((o) => str(o)).filter(Boolean)
    : [];
  const lower = outcomes.map((o) => o.toLowerCase());
  const yesIdx = lower.findIndex((o) => o === "yes");
  const noIdx = lower.findIndex((o) => o === "no");
  const isBinary =
    outcomes.length === 2 &&
    ((yesIdx >= 0 && noIdx >= 0) || outcomes.length === 2);
  return {
    yesLabel: yesIdx >= 0 ? outcomes[yesIdx] : outcomes[0] || "Yes",
    noLabel: noIdx >= 0 ? outcomes[noIdx] : outcomes[1] || null,
    isBinary: outcomes.length === 2,
    outcomeCount: outcomes.length,
  };
}

function isKalshiSuggestionListed(status) {
  const s = str(status).toLowerCase();
  if (!s) return true;
  return !["closed", "determined", "finalized", "settled", "inactive", "deactivated"].includes(s);
}

/**
 * Flatten embedding suggestions into market-level candidates.
 * @param {import("@/lib/kalshiLive/kalshiLiveEmbeddingSearch").KalshiEmbeddingSearchSuggestion[]} suggestions
 * @returns {KalshiMatchCandidateMarket[]}
 */
export function flattenKalshiEmbeddingSuggestionsToMarkets(suggestions) {
  const list = Array.isArray(suggestions) ? suggestions : [];
  /** @type {KalshiMatchCandidateMarket[]} */
  const out = [];
  const seen = new Set();

  for (const suggestion of list) {
    const markets = Array.isArray(suggestion?.markets) ? suggestion.markets : [];
    const seriesTicker = str(suggestion?.ticker);
    const eventTicker = str(suggestion?.eventTicker);
    const suggestionTitle = str(suggestion?.title);
    const eventTitle = str(
      suggestion?.raw && typeof suggestion.raw === "object"
        ? suggestion.raw.event_title || suggestion.raw.eventTitle
        : "",
    );
    const category = str(suggestion?.category);

    if (!markets.length) continue;

    for (const raw of markets) {
      if (!raw || typeof raw !== "object") continue;
      const row = /** @type {Record<string, unknown>} */ (raw);
      const marketTicker = str(row.ticker).toUpperCase();
      if (!marketTicker || seen.has(marketTicker)) continue;
      if (!isKalshiSuggestionListed(row.status)) continue;
      seen.add(marketTicker);

      const yesSub = str(row.yes_sub_title || row.yes_subtitle || row.subtitle);
      const noSub = str(row.no_sub_title || row.no_subtitle);
      // Prefer the full market title when present. yes_subtitle alone ("David Lisnard")
      // collapses election contracts and tanks Jaccard vs Polymarket win questions.
      const rowTitle = str(row.title);
      const title = rowTitle || yesSub || suggestionTitle || marketTicker;
      const openTime =
        str(row.open_time || row.open_ts || row.created_time || row.openTime) || undefined;
      const closeTime =
        str(
          row.expected_expiration_ts ||
            row.expected_expiration_time ||
            row.close_time ||
            row.close_ts ||
            row.closeTime,
        ) || undefined;
      // Event/matchup: nested event_title, else series/event suggestion title when it looks like a matchup.
      const resolvedEventTitle =
        eventTitle ||
        str(row.event_title || row.eventTitle) ||
        (suggestionTitle && /\bvs\.?\b/i.test(suggestionTitle) ? suggestionTitle : "") ||
        suggestionTitle ||
        undefined;
      const seriesTitle = str(
        suggestion?.seriesTitle ||
          suggestion?.raw?.series_title ||
          row.series_title ||
          row.seriesTitle ||
          "",
      );

      out.push({
        marketTicker,
        title,
        eventTicker: eventTicker || undefined,
        seriesTicker: seriesTicker || undefined,
        seriesTitle: seriesTitle || undefined,
        category: category || undefined,
        status: str(row.status) || undefined,
        openTime,
        closeTime,
        yesSubtitle: yesSub || undefined,
        noSubtitle: noSub || undefined,
        chancePct: impliedChancePctFromMarketRow(row),
        volume:
          row.volume_fp != null && Number.isFinite(Number(row.volume_fp))
            ? Number(row.volume_fp)
            : row.volume != null && Number.isFinite(Number(row.volume))
              ? Number(row.volume)
              : null,
        suggestionTitle: suggestionTitle || undefined,
        eventTitle: resolvedEventTitle || undefined,
        raw: row,
      });
    }
  }

  return out;
}

/**
 * @param {Record<string, unknown>} polymarket
 * @param {KalshiMatchCandidateMarket} kalshi
 * @returns {KalshiMatchCandidate}
 */
export function scorePolymarketKalshiMarketPair(polymarket, kalshi) {
  const polyTitle = str(polymarket?.title || polymarket?.question || "");
  const polyTokens = tokenizeMatchText(
    [polyTitle, ...(Array.isArray(polymarket?.tags) ? polymarket.tags : [])].join(" "),
  );
  const kalshiTokens = tokenizeMatchText(
    [kalshi.title, kalshi.suggestionTitle, kalshi.eventTitle, kalshi.yesSubtitle, kalshi.noSubtitle, kalshi.category]
      .filter(Boolean)
      .join(" "),
  );

  const titleOverlap = jaccard(polyTokens, kalshiTokens);
  /** @type {string[]} */
  const reasons = [];
  /** @type {string[]} */
  const warnings = [];

  let score = titleOverlap * 0.55;
  if (titleOverlap >= 0.45) reasons.push("Strong title overlap");
  else if (titleOverlap >= 0.25) reasons.push("Partial title overlap");
  else warnings.push("Weak title overlap");

  const parsedWin = parseWinElectionTitle(polyTitle);
  const yesSub = str(kalshi.yesSubtitle || "");
  const kalshiHayLower = [kalshi.title, kalshi.suggestionTitle, kalshi.eventTitle, yesSub, kalshi.noSubtitle]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  // Significant keyword hit: a distinctive Poly token appears in Kalshi text.
  // Lets "Lisnard" / "Netanyahu" NL hits survive even when titles diverge.
  const significant = polyTokens.filter((t) => t.length >= 5);
  let keywordHits = 0;
  for (const token of significant) {
    if (kalshiHayLower.includes(token)) keywordHits += 1;
  }
  if (keywordHits >= 2) {
    score += 0.18;
    reasons.push("Multiple significant keywords appear on Kalshi");
  } else if (keywordHits === 1) {
    score += 0.12;
    reasons.push("Significant keyword appears on Kalshi");
  }

  if (parsedWin?.candidate && yesSub) {
    const candTokens = tokenizeMatchText(parsedWin.candidate);
    const yesTokens = tokenizeMatchText(yesSub);
    const candOverlap = jaccard(candTokens, yesTokens);
    const candLower = parsedWin.candidate.toLowerCase();
    const yesLower = yesSub.toLowerCase();
    const lastName = candTokens.length > 1 ? candTokens[candTokens.length - 1] : candTokens[0];
    if (candOverlap >= 0.66 || yesLower === candLower) {
      score += 0.22;
      reasons.push("Kalshi YES subtitle matches the Polymarket candidate");
    } else if (lastName && lastName.length >= 5 && (yesLower.includes(lastName) || kalshiHayLower.includes(lastName))) {
      score += 0.16;
      reasons.push("Kalshi text matches the candidate surname");
    }
  }
  if (parsedWin?.event) {
    const eventTokens = tokenizeMatchText(parsedWin.event);
    const seriesTokens = tokenizeMatchText(
      [kalshi.suggestionTitle, kalshi.eventTitle, kalshi.seriesTicker, kalshi.category]
        .filter(Boolean)
        .join(" "),
    );
    const eventOverlap = jaccard(eventTokens, seriesTokens);
    if (eventOverlap >= 0.35) {
      score += 0.12;
      reasons.push("Series/event aligns with the election phrasing");
    } else if (eventTokens.some((t) => t.length >= 5 && kalshiHayLower.includes(t))) {
      score += 0.08;
      reasons.push("Election keywords appear in the Kalshi series");
    }
  }

  const shape = polymarketOutcomeShape(polymarket);
  if (!shape.isBinary) {
    warnings.push("Polymarket market is not a simple YES/NO binary contract");
    score -= 0.15;
  } else {
    reasons.push("Both sides look binary (YES/NO style)");
    score += 0.08;
  }

  const polyStatus = str(polymarket?.closed ? "closed" : polymarket?.active === false ? "closed" : "open").toLowerCase();
  const kalshiStatus = str(kalshi.status || "open").toLowerCase();
  const polyOpen = !["closed", "resolved", "settled"].includes(polyStatus) && polymarket?.closed !== true;
  const kalshiOpen = !["closed", "determined", "finalized", "settled"].includes(kalshiStatus);
  if (polyOpen && kalshiOpen) {
    score += 0.1;
    reasons.push("Both markets appear live/open");
  } else if (polyOpen !== kalshiOpen) {
    score -= 0.2;
    warnings.push("Market status may differ (live vs closed)");
  }

  const polyEnd =
    parseTimeMs(polymarket?.endDateIso) ||
    parseTimeMs(polymarket?.endDate) ||
    parseTimeMs(polymarket?.closedTime);
  const kalshiEnd = parseTimeMs(kalshi.closeTime);
  if (polyEnd != null && kalshiEnd != null) {
    const dayDiff = Math.abs(polyEnd - kalshiEnd) / (24 * 60 * 60 * 1000);
    if (dayDiff <= 7) {
      score += 0.18;
      reasons.push("Resolution windows are within about a week");
    } else if (dayDiff <= 45) {
      score += 0.06;
      warnings.push("Resolution periods may differ");
    } else {
      score -= 0.12;
      warnings.push("Resolution periods look materially different");
    }
  } else {
    warnings.push("Could not compare resolution dates from available metadata");
  }

  // Settlement / rules are not in search payloads — never claim exact on text alone.
  warnings.push(
    "Settlement rules are not fully available from search results; treat matches as provisional",
  );

  score = Math.max(0, Math.min(1, score));

  /** @type {MatchTier} */
  let tier = "none";
  // Exact requires near-identical titles + open + date alignment; still rare by design.
  if (
    score >= 0.88 &&
    titleOverlap >= 0.72 &&
    shape.isBinary &&
    polyOpen &&
    kalshiOpen &&
    polyEnd != null &&
    kalshiEnd != null &&
    Math.abs(polyEnd - kalshiEnd) / (24 * 60 * 60 * 1000) <= 7
  ) {
    tier = "exact";
  } else if (score >= 0.55 && titleOverlap >= 0.28) {
    tier = "close";
  } else if (score >= 0.35 && (titleOverlap >= 0.18 || keywordHits >= 1)) {
    tier = "related";
  } else if (score >= 0.28 && keywordHits >= 1) {
    // Keyword NL hit that would otherwise drop to none — still surface as related.
    tier = "related";
  } else {
    tier = "none";
  }

  return {
    market: kalshi,
    score,
    tier,
    reasons,
    warnings,
  };
}

/**
 * @param {Record<string, unknown>} polymarket
 * @param {import("@/lib/kalshiLive/kalshiLiveEmbeddingSearch").KalshiEmbeddingSearchSuggestion[]} suggestions
 * @returns {KalshiMatchCandidate[]}
 */
export function rankKalshiCandidatesForPolymarket(polymarket, suggestions) {
  const markets = flattenKalshiEmbeddingSuggestionsToMarkets(suggestions);
  return markets
    .map((market) => scorePolymarketKalshiMarketPair(polymarket, market))
    .filter((c) => c.tier !== "none")
    .sort((a, b) => b.score - a.score)
    .slice(0, 12);
}

const KALSHI_NO_MATCH_MESSAGE =
  "No Kalshi market was automatically matched for this event. Search Kalshi by name or ticker, or try another Polymarket market.";

/**
 * Opaque 400s from Kalshi search (query too long, nested `bad_request`, etc.).
 * @param {unknown} err
 */
function isRecoverableKalshiMatchSearchError(err) {
  const msg = String(err && typeof err === "object" && "message" in err ? err.message : err || "")
    .trim()
    .toLowerCase();
  if (!msg) return false;
  return (
    msg === "bad request" ||
    msg === "not found" ||
    msg.includes("invalid_parameters") ||
    msg.includes("field validation") ||
    msg.includes("not valid") ||
    msg.includes("rejected this search query")
  );
}

/**
 * Client-side match: build query → embedding search → score.
 *
 * @param {Record<string, unknown>} polymarket
 * @param {{
 *   signal?: AbortSignal;
 *   fetchSuggestions?: (q: string, signal?: AbortSignal) => Promise<{ suggestions?: unknown[] }>;
 * }} [opts]
 * @returns {Promise<KalshiMatchResult>}
 */
export async function findKalshiLiveMatchesForPolymarket(polymarket, opts = {}) {
  const query = buildKalshiMatchQueryFromPolymarket(polymarket);
  const alternates = buildKalshiMatchQueryAlternatesFromPolymarket(polymarket);
  const sports = expandCrossVenueSportsQueries(
    polymarket && typeof polymarket === "object" ? polymarket : {},
    { sourceVenue: "polymarket", destVenue: "kalshi" },
  );
  const emptyMessage = KALSHI_NO_MATCH_MESSAGE;
  // Primary + sports destination names + keyword/event alts. Cap keeps match snappy.
  const queries = [query, ...(sports.ambiguous ? [] : sports.queries), ...alternates]
    .filter((q, index, all) => isKalshiEmbeddingSearchEligible(q) && all.indexOf(q) === index)
    .slice(0, 5);

  if (!queries.length) {
    return {
      query,
      candidates: [],
      preselected: null,
      requiresUserChoice: false,
      emptyMessage,
    };
  }

  const fetchSuggestions =
    opts.fetchSuggestions ||
    (async (q, signal) => {
      const res = await fetch(
        `/api/integrations/kalshi-live/search/embedding-suggestions?${new URLSearchParams({ q }).toString()}`,
        {
          credentials: "same-origin",
          headers: { Accept: "application/json" },
          signal,
        },
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg =
          typeof body?.error === "string"
            ? body.error
            : typeof body?.message === "string"
              ? body.message
              : "Kalshi search failed";
        throw new Error(msg);
      }
      return body;
    });

  /** @type {import("@/lib/kalshiLive/kalshiLiveEmbeddingSearch").KalshiEmbeddingSearchSuggestion[]} */
  const mergedSuggestions = [];
  const seenSeries = new Set();
  let recoverableOnly = false;

  for (const q of queries) {
    try {
      const body = await fetchSuggestions(q, opts.signal);
      const suggestions = Array.isArray(body?.suggestions) ? body.suggestions : [];
      for (const suggestion of suggestions) {
        const key = str(suggestion?.ticker || suggestion?.eventTicker || suggestion?.title).toUpperCase();
        if (key && seenSeries.has(key)) continue;
        if (key) seenSeries.add(key);
        mergedSuggestions.push(suggestion);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") throw err;
      if (opts.signal?.aborted) throw err;
      if (isRecoverableKalshiMatchSearchError(err)) {
        recoverableOnly = true;
        continue;
      }
      throw err;
    }
  }

  let candidates = rankKalshiCandidatesForPolymarket(polymarket, mergedSuggestions);

  const sportsGate = applySportsVerificationToCandidates(
    candidates,
    (row) => /** @type {Record<string, unknown>} */ (row.market || {}),
    {
      sourceMarket: polymarket && typeof polymarket === "object" ? polymarket : {},
      sourceVenue: "polymarket",
      candidateVenue: "kalshi",
    },
  );
  if (sportsGate.blocked) {
    return {
      query,
      candidates: [],
      preselected: null,
      requiresUserChoice: true,
      emptyMessage: sportsGate.reason || emptyMessage,
    };
  }
  candidates = /** @type {KalshiMatchCandidate[]} */ (sportsGate.candidates);
  candidates.sort((a, b) => b.score - a.score || a.tier.localeCompare(b.tier));

  if (!candidates.length) {
    return {
      query,
      candidates: [],
      preselected: null,
      requiresUserChoice: false,
      emptyMessage: recoverableOnly && !mergedSuggestions.length ? emptyMessage : emptyMessage,
    };
  }

  const top = candidates[0];
  const second = candidates[1];
  const clearWinner =
    top &&
    (top.tier === "exact" || top.tier === "close") &&
    (!second || top.score - second.score >= 0.12);

  return {
    query,
    candidates,
    preselected: clearWinner ? top : null,
    requiresUserChoice: !clearWinner,
    emptyMessage: null,
  };
}

/**
 * Human label for match tier badges.
 * @param {MatchTier} tier
 */
export function matchTierLabel(tier) {
  if (tier === "exact") return "Exact match";
  if (tier === "close") return "Close match";
  if (tier === "related") return "Related market";
  return "No match";
}
