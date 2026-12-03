/**
 * Kalshi Yes/No labels (selected vs complement) + Polymarket primary alignment.
 */

import { matchupFromKalshiWinLabels } from "@/lib/markets/dualVenueExplore";

export function isGenericYesNoLabel(value) {
  return /^(yes|no)$/i.test(String(value || "").trim());
}

function str(value) {
  return String(value ?? "").trim();
}

function outcomeList(meta) {
  if (!Array.isArray(meta?.outcomes)) return [];
  return meta.outcomes
    .map((row) => (typeof row === "string" ? str(row) : str(row?.outcome || row?.label)))
    .filter(Boolean);
}

/** Prefer a concrete team/candidate name over bare Yes/No. */
export function pickConcreteOutcomeLabel(...candidates) {
  const fallbacks = [];
  for (const candidate of candidates) {
    const label = str(candidate);
    if (!label) continue;
    if (!isGenericYesNoLabel(label)) return label;
    fallbacks.push(label);
  }
  return fallbacks[0] || "";
}

/** Parse "A vs B" / "A vs. B (BO3)" → [A, B]. */
export function sidesFromVsMatchup(...texts) {
  for (const text of texts) {
    const raw = str(text);
    if (!raw || !/\bvs\.?\b/i.test(raw)) continue;
    const head = raw.includes(" — ") ? raw.split(" — ")[0].trim() : raw;
    const cleaned = head
      .replace(/^[^:]*:\s+/u, "")
      .replace(/\s*\([^)]*\)\s*$/g, "")
      .replace(/\s+BO\d+\s*$/i, "")
      .trim();
    const m = cleaned.match(/^(.+?)\s+vs\.?\s+(.+)$/i);
    if (!m) continue;
    const a = m[1].trim();
    const b = m[2].replace(/\s+BO\d+\s*$/i, "").trim();
    if (a && b && a.toLowerCase() !== b.toLowerCase()) return [a, b];
  }
  return null;
}

/**
 * From "A vs B" / "A vs. B (BO3)" text, return the side that is not `first`.
 */
export function complementSideFromMatchup(first, ...texts) {
  const needle = str(first).toLowerCase();
  if (!needle || isGenericYesNoLabel(needle)) return "";
  const sides = sidesFromVsMatchup(...texts);
  if (!sides) return "";
  const [a, b] = sides;
  const aKey = a.toLowerCase();
  const bKey = b.toLowerCase();
  if (aKey === needle || aKey.includes(needle) || needle.includes(aKey)) return b;
  if (bKey === needle || bKey.includes(needle) || needle.includes(bKey)) return a;
  return "";
}

/**
 * Kalshi MarketStatsCard labels: selected YES outcome + complement (not generic Yes/No when known).
 * @returns {[string, string]}
 */
export function kalshiOutcomePair(meta = {}) {
  const outcomes = outcomeList(meta);
  const yesRaw = pickConcreteOutcomeLabel(
    meta.yes_sub_title,
    meta.yesSubtitle,
    meta.firstOutcome,
    outcomes[0],
    "Yes",
  );
  const yes = yesRaw || "Yes";

  let no = pickConcreteOutcomeLabel(
    meta.no_sub_title,
    meta.noSubtitle,
    meta.secondOutcome,
    outcomes[1],
  );

  if (!no || (isGenericYesNoLabel(no) && !isGenericYesNoLabel(yes))) {
    const fromVs = complementSideFromMatchup(
      yes,
      meta.eventTitle,
      meta.event_title,
      meta.subtitle,
      meta.title,
      meta.question,
    );
    if (fromVs) {
      no = fromVs;
    } else {
      const winMatchup = matchupFromKalshiWinLabels(
        meta.yes_sub_title || meta.yesSubtitle || yes,
        meta.no_sub_title || meta.noSubtitle || "",
      );
      const fromWin = complementSideFromMatchup(yes, winMatchup);
      if (fromWin) no = fromWin;
      else if (!isGenericYesNoLabel(yes)) no = `Not ${yes}`;
      else no = "No";
    }
  }

  // Stamped Yes/No with a sports event title → use matchup sides.
  if (isGenericYesNoLabel(yes) && isGenericYesNoLabel(no)) {
    const sides = sidesFromVsMatchup(
      meta.eventTitle,
      meta.event_title,
      meta.subtitle,
      meta.title,
      meta.question,
    );
    if (sides) return sides;
  }

  return [yes, no];
}

export function normalizeOutcomeKey(label) {
  return str(label)
    .toLowerCase()
    .replace(/\b(wins?|to win|winner)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function outcomeLabelsMatch(a, b) {
  const x = normalizeOutcomeKey(a);
  const y = normalizeOutcomeKey(b);
  if (!x || !y) return false;
  if (x === y) return true;
  if (x.length >= 3 && y.length >= 3 && (x.includes(y) || y.includes(x))) return true;
  return false;
}

function asPrice01(value) {
  // Number(null) === 0 — missing prices must stay null ("—"), not 0¢.
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  if (n > 1 && n <= 100) return n / 100;
  return n;
}

/** Swap primary/secondary sides on a summary market (Poly team order / Yes↔No view). */
export function flipSummaryMarketSides(market) {
  if (!market) return null;
  const first = str(market.firstOutcome || market.outcomes?.[0] || "Yes") || "Yes";
  const second = str(market.secondOutcome || market.outcomes?.[1] || "No") || "No";
  const p0 = asPrice01(market.prices?.[0] ?? market.price ?? market.lastPrice);
  const p1 = asPrice01(market.prices?.[1] ?? (p0 != null ? 1 - p0 : null));
  const next0 = p1 ?? (p0 != null ? 1 - p0 : null);
  const next1 = p0 ?? (p1 != null ? 1 - p1 : null);
  const bid = asPrice01(market.bestBid);
  const ask = asPrice01(market.bestAsk);
  return {
    ...market,
    firstOutcome: second,
    secondOutcome: first,
    outcomes: [second, first],
    // Keep Gamma/listing order for the manual switch highlight.
    outcomeOptions:
      Array.isArray(market.outcomeOptions) && market.outcomeOptions.length >= 2
        ? market.outcomeOptions
        : [first, second],
    prices: [next0, next1],
    price: next0,
    lastPrice: next0,
    bestBid: ask != null ? Math.max(0, Math.min(1, 1 - ask)) : null,
    bestAsk: bid != null ? Math.max(0, Math.min(1, 1 - bid)) : null,
    primaryFlipped: !market.primaryFlipped,
  };
}

/**
 * Align Polymarket summary primary outcome to a Kalshi/selected label.
 * @returns {{ market: object|null, status: "aligned"|"ambiguous"|"skipped" }}
 */
export function alignPolymarketSummaryToPrimary(market, primaryLabel) {
  if (!market || market.venue !== "polymarket") return { market, status: "skipped" };
  const label = str(primaryLabel);
  if (!label || isGenericYesNoLabel(label)) return { market, status: "ambiguous" };

  const first = str(market.firstOutcome || market.outcomes?.[0]);
  const second = str(market.secondOutcome || market.outcomes?.[1]);
  const hitFirst = outcomeLabelsMatch(first, label);
  const hitSecond = outcomeLabelsMatch(second, label);

  if (hitFirst && !hitSecond) return { market, status: "aligned" };
  if (hitSecond && !hitFirst) return { market: flipSummaryMarketSides(market), status: "aligned" };
  return { market, status: "ambiguous" };
}

/** Label used to align Poly primary to the Kalshi YES / selected Poly outcome. */
export function primaryOutcomeLabelForAlign({ sourceVenue, seed, polyOutcome, selectedMatch } = {}) {
  if (sourceVenue === "kalshi") {
    return pickConcreteOutcomeLabel(
      seed?.yesSubtitle,
      seed?.yes_sub_title,
      Array.isArray(seed?.outcomes) ? seed.outcomes[0] : "",
    );
  }
  const fromPoly = str(polyOutcome?.outcome);
  if (fromPoly && !isGenericYesNoLabel(fromPoly)) return fromPoly;
  if (selectedMatch?.venue === "kalshi") {
    return pickConcreteOutcomeLabel(
      selectedMatch.yesSubtitle,
      selectedMatch.yes_sub_title,
      Array.isArray(selectedMatch.outcomes) ? selectedMatch.outcomes[0] : "",
    );
  }
  return "";
}
