import { PULSE_ACTIVITY_THRESHOLDS, PULSE_CAPS, PULSE_SCORE_WEIGHTS } from "./config.js";
import { candidatePassesPreferences } from "./preferences.js";

function clamp01(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function finite(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function candidateId(parts) {
  return [
    parts.kind || "finding",
    parts.venue || "unknown",
    parts.marketId || parts.eventId || parts.title || "item",
    parts.windowStart || "",
    parts.metric || "",
  ]
    .join(":")
    .slice(0, 180);
}

export function labeledVolumeSnapshotCandidate(row, { venue, windowHours, asOf }) {
  const volume = venue === "kalshi"
    ? finite(row.volume_24h_fp ?? row.volume24hr ?? row.volume24h)
    : finite(row.volume24hr);
  if (volume == null) return null;
  const title = String(row.question || row.title || row.ticker || row.slug || "Market");
  const marketId = String(row.conditionId || row.condition_id || row.marketId || row.ticker || row.id || title);
  return {
    id: candidateId({ kind: "volume_snapshot", venue, marketId, metric: `volume_${windowHours}h`, windowStart: asOf }),
    kind: "volume_snapshot",
    category: String(row.category || row.groupItemTitle || ""),
    venue,
    eventId: String(row.eventId || row.event_ticker || ""),
    marketId,
    title,
    timestamp: asOf,
    windowStart: null,
    windowEnd: asOf,
    metric: windowHours === 24 ? "volume_24h_snapshot" : `volume_${windowHours}h_unsupported`,
    measuredValue: volume,
    baseline: null,
    units: venue === "kalshi" ? "kalshi_fixed_point_contracts" : "usd_volume",
    sourceIds: [venue === "kalshi" ? "kalshi.markets" : "polymarket.listMarkets"],
    datasetRefs: [],
    scope: "venue_list_snapshot",
    completeness: "snapshot",
    retrievedAt: asOf,
    freshness: "as_of_fetch",
    uncertainty: windowHours === 24 ? "" : "This is not interval volume for the requested window.",
    reason: `${title} is on the labeled ${windowHours}h volume snapshot. This is not volume since the last visit unless the window is exactly that snapshot.`,
    snapshotLabel: `${windowHours}h volume snapshot`,
    tags: [row.category, row.slug, title].filter(Boolean),
    rows: [row],
  };
}

export function priceChangeCandidate(row, { venue, asOf, field = "oneDayPriceChange" }) {
  const change = finite(row[field] ?? row.price_change ?? row.yes_price_change);
  if (change == null || Math.abs(change) < 0.03) return null;
  const title = String(row.question || row.title || row.ticker || "Market");
  const marketId = String(row.conditionId || row.ticker || row.id || title);
  return {
    id: candidateId({ kind: "price_reversal", venue, marketId, metric: field, windowStart: asOf }),
    kind: "hidden_anomaly",
    category: String(row.category || ""),
    venue,
    eventId: String(row.eventId || ""),
    marketId,
    title,
    timestamp: asOf,
    metric: field,
    measuredValue: change,
    baseline: 0,
    units: "probability_change",
    sourceIds: [venue === "kalshi" ? "kalshi.markets" : "polymarket.listMarkets"],
    datasetRefs: [],
    scope: "listed_price_change_field",
    completeness: "field",
    retrievedAt: asOf,
    freshness: "as_of_fetch",
    uncertainty: "Field window is the source field, not an arbitrary login interval.",
    reason: `${title} ${field} is ${change}.`,
    tags: [row.category, title].filter(Boolean),
    rows: [row],
  };
}

export function newsCandidate(item, { asOf }) {
  if (!item || item.demo) return null;
  const market = (item.markets || [])[0] || {};
  const title = String(item.headline || "News");
  return {
    id: candidateId({ kind: "news", venue: market.venue, marketId: market.title, metric: "headline", windowStart: item.t }),
    kind: "breaking_news",
    category: "news",
    venue: market.venue || "",
    eventId: "",
    marketId: String(market.condition_id || market.conditionId || market.ticker || market.id || market.title || ""),
    title,
    timestamp: item.t ? new Date(item.t).toISOString() : asOf,
    metric: "headline",
    measuredValue: market.price ?? null,
    baseline: market.price_change ?? null,
    units: "headline",
    sourceIds: ["lychee.newsPulse"],
    datasetRefs: [],
    scope: "news_archive_match",
    completeness: market.price == null ? "missing_price" : "matched",
    retrievedAt: asOf,
    freshness: "publication",
    uncertainty: "Price change near a headline is not proof the article caused the move.",
    reason: `${item.source || "News"}: ${title}`,
    tags: [item.source, market.title, title].filter(Boolean),
    rows: [
      {
        headline: title,
        source: item.source || "",
        publishedAt: item.t || "",
        url: item.url || "",
        market: market.title || "",
        venue: market.venue || "",
        condition_id: market.condition_id || market.conditionId || "",
        ticker: market.ticker || "",
        price: market.price ?? "",
        price_change: market.price_change ?? "",
        price_change_window: market.price_change_window || "",
        price_as_of: market.price_as_of || "",
      },
    ],
    articleNewerThanTape: Boolean(item.t && market.price_as_of && item.t > market.price_as_of),
  };
}

export function rejectInvalidCandidate(candidate) {
  if (!candidate?.id || !candidate.kind) return "missing_identity";
  if (candidate.measuredValue == null && candidate.kind !== "breaking_news") return "missing_value";
  if (candidate.kind === "unusual_activity") {
    if (candidate.baseline == null) return "missing_baseline";
    if ((candidate.baselineSamples || 0) < PULSE_ACTIVITY_THRESHOLDS.minBaselineSamples) return "insufficient_baseline";
    if (/volume_24h|snapshot/i.test(String(candidate.metric || ""))) return "snapshot_not_interval";
  }
  if (candidate.kind === "large_execution") {
    if (candidate.baseline == null) return "missing_tape_baseline";
  }
  if (candidate.metric && /volume_6h|volume_3h/.test(candidate.metric) && candidate.completeness !== "trade_aggregate") {
    return "unsupported_interval_volume";
  }
  return "";
}

export function scoreCandidate(candidate, { now = Date.now(), prefs } = {}) {
  const value = Math.abs(Number(candidate.measuredValue) || 0);
  const significance = clamp01(Math.log10(value + 1) / 6);
  const ts = Date.parse(candidate.timestamp || candidate.retrievedAt || "") || now;
  const ageHours = Math.max(0, (now - ts) / 3600000);
  const recency = clamp01(1 - ageHours / 48);
  const relevance = prefs ? (candidatePassesPreferences(candidate, prefs) ? 1 : 0) : 0.6;
  const dataQuality = candidate.completeness === "snapshot" || candidate.completeness === "matched" || candidate.completeness === "field" ? 0.8 : 0.5;
  const novelty = candidate.duplicate ? 0 : 1;
  const score =
    significance * PULSE_SCORE_WEIGHTS.significance +
    recency * PULSE_SCORE_WEIGHTS.recency +
    relevance * PULSE_SCORE_WEIGHTS.relevance +
    dataQuality * PULSE_SCORE_WEIGHTS.dataQuality +
    novelty * PULSE_SCORE_WEIGHTS.novelty;
  return {
    ...candidate,
    scores: { significance, recency, relevance, dataQuality, novelty, total: score },
  };
}

export function dedupeCandidates(candidates) {
  const seen = new Set();
  const out = [];
  for (const candidate of candidates) {
    const key = [
      candidate.venue || "",
      candidate.marketId || candidate.eventId || candidate.title || "",
      candidate.kind || "",
      candidate.metric || "",
    ].join(":");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(candidate);
  }
  return out;
}

function pickBalanced(ranked, max, { personalized = false, prefs } = {}) {
  const picked = [];
  const usedMarkets = new Set();
  const usedVenues = new Set();
  const usedKinds = new Set();
  const restrictVenues = (prefs?.exchanges || []).length > 0;
  const restrictKinds = (prefs?.insightTypes || []).length > 0;

  function consider(candidate, { requireNewVenue = false, requireNewKind = false, allowSameMarket = false } = {}) {
    if (picked.length >= max) return;
    if (picked.includes(candidate)) return;
    const marketKey = `${candidate.venue}:${candidate.marketId || candidate.title}`;
    if (!allowSameMarket && usedMarkets.has(marketKey) && candidate.kind === "volume_snapshot") return;
    if (requireNewVenue && usedVenues.has(candidate.venue) && !restrictVenues) return;
    if (requireNewKind && usedKinds.has(candidate.kind) && !restrictKinds) return;
    picked.push(candidate);
    usedMarkets.add(marketKey);
    if (candidate.venue) usedVenues.add(candidate.venue);
    if (candidate.kind) usedKinds.add(candidate.kind);
  }

  if (!personalized) {
    for (const candidate of ranked) consider(candidate, { requireNewVenue: true, requireNewKind: true });
    for (const candidate of ranked) consider(candidate, { requireNewKind: true });
    for (const candidate of ranked) consider(candidate, { requireNewVenue: true });
  }
  for (const candidate of ranked) consider(candidate, { allowSameMarket: candidate.kind !== "volume_snapshot" });
  if (picked.length < Math.min(max, ranked.length) && picked.length < PULSE_CAPS.minFindingsWhenAvailable) {
    for (const candidate of ranked) consider(candidate, { allowSameMarket: true });
  }
  return picked.slice(0, max);
}

export function selectFindings(candidates, { prefs, personalized = false, max = PULSE_CAPS.maxFindings } = {}) {
  const eligible = [];
  for (const candidate of candidates || []) {
    if (rejectInvalidCandidate(candidate)) continue;
    if (!candidatePassesPreferences(candidate, prefs)) continue;
    eligible.push(scoreCandidate(candidate, { prefs }));
  }
  const ranked = dedupeCandidates(eligible).sort((a, b) => (b.scores?.total || 0) - (a.scores?.total || 0));
  return pickBalanced(ranked, max, { personalized, prefs });
}
