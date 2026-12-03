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
    // Kalshi sports events: "Miami vs Denver MIA vs DEN" — keep city names, drop trailing abbrev pair.
    const withAbbrevs = cleaned.match(
      /^(.+?)\s+vs\.?\s+(.+?)\s+[A-Z0-9]{2,4}\s+vs\.?\s+[A-Z0-9]{2,4}\s*$/i,
    );
    if (withAbbrevs) {
      const a = withAbbrevs[1].trim();
      const b = withAbbrevs[2].trim();
      if (a && b && a.toLowerCase() !== b.toLowerCase()) return [a, b];
    }
    const m = cleaned.match(/^(.+?)\s+vs\.?\s+(.+)$/i);
    if (!m) continue;
    const a = m[1].trim();
    const b = m[2].replace(/\s+BO\d+\s*$/i, "").trim();
    if (a && b && a.toLowerCase() !== b.toLowerCase()) return [a, b];
  }
  return null;
}

/**
 * From tickers like `KXNFLGAME-26DEC06MIADEN-MIA`, return the other side's city/code label
 * when the event title names both teams.
 */
export function complementFromKalshiGameTicker(ticker, yesLabel, ...matchupTexts) {
  const t = str(ticker).toUpperCase();
  if (!t || !/-/.test(t)) return "";
  const parts = t.split("-");
  if (parts.length < 3) return "";
  const side = parts[parts.length - 1];
  const mid = parts[parts.length - 2];
  // Strip leading date token (26DEC06) from the packed away+home codes.
  const packed = mid.replace(/^[0-9]{2}[A-Z]{3}[0-9]{2}/, "");
  if (!packed || packed.length < 4 || !side) return "";

  let otherCode = "";
  if (packed.endsWith(side) && packed.length > side.length) {
    otherCode = packed.slice(0, packed.length - side.length);
  } else if (packed.startsWith(side) && packed.length > side.length) {
    otherCode = packed.slice(side.length);
  } else if (packed.length % 2 === 0) {
    const half = packed.length / 2;
    const a = packed.slice(0, half);
    const b = packed.slice(half);
    if (side === a) otherCode = b;
    else if (side === b) otherCode = a;
  }
  if (!otherCode || otherCode === side) return "";

  const sides = sidesFromVsMatchup(...matchupTexts);
  if (sides) {
    const needle = str(yesLabel).toLowerCase();
    const [a, b] = sides;
    if (needle && (a.toLowerCase().includes(needle) || needle.includes(a.toLowerCase()))) return b;
    if (needle && (b.toLowerCase().includes(needle) || needle.includes(b.toLowerCase()))) return a;
    // Selected ticker side often matches one city via abbrev in the title's trailing pair.
    return b;
  }
  return otherCode;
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
 * Sports moneylines often stamp yes_sub_title === no_sub_title (both "Miami") — never return that.
 * @returns {[string, string]}
 */
export function kalshiOutcomePair(meta = {}) {
  const outcomes = outcomeList(meta);
  const matchupTexts = [
    meta.eventTitle,
    meta.event_title,
    meta.subtitle,
    meta.title,
    meta.question,
  ];
  const ticker = meta.ticker || meta.marketTicker || meta.venueMarketId || "";

  const yesRaw = pickConcreteOutcomeLabel(
    meta.yes_sub_title,
    meta.yesSubtitle,
    meta.firstOutcome,
    outcomes[0],
    "Yes",
  );
  let yes = yesRaw || "Yes";

  let no = pickConcreteOutcomeLabel(
    meta.no_sub_title,
    meta.noSubtitle,
    meta.secondOutcome,
    outcomes[1],
  );

  const needsComplement =
    !no || isGenericYesNoLabel(no) || outcomeLabelsMatch(yes, no) || (isGenericYesNoLabel(no) && !isGenericYesNoLabel(yes));

  if (needsComplement) {
    const fromVs = complementSideFromMatchup(yes, ...matchupTexts);
    if (fromVs && !outcomeLabelsMatch(fromVs, yes)) {
      no = fromVs;
    } else {
      const winMatchup = matchupFromKalshiWinLabels(
        meta.yes_sub_title || meta.yesSubtitle || yes,
        meta.no_sub_title || meta.noSubtitle || "",
      );
      const fromWin = complementSideFromMatchup(yes, winMatchup);
      if (fromWin && !outcomeLabelsMatch(fromWin, yes)) {
        no = fromWin;
      } else {
        const fromTicker = complementFromKalshiGameTicker(ticker, yes, ...matchupTexts);
        if (fromTicker && !outcomeLabelsMatch(fromTicker, yes)) no = fromTicker;
        else if (!no || outcomeLabelsMatch(yes, no)) no = "";
      }
    }
  }

  // Stamped Yes/No with a sports event title → use matchup sides (order from title).
  if (isGenericYesNoLabel(yes) && (!no || isGenericYesNoLabel(no))) {
    const sides = sidesFromVsMatchup(...matchupTexts);
    if (sides) return sides;
  }

  // Still missing a distinct No after matchup/ticker — keep a concrete Yes with "Not …",
  // or Yes/No when both sides would otherwise be the same team string (Kalshi sports stamp).
  if (!no) {
    no = !isGenericYesNoLabel(yes) ? `Not ${yes}` : "No";
  }
  // Exact key equality only — `outcomeLabelsMatch` treats "Not Miami" as Miami via includes.
  if (normalizeOutcomeKey(yes) === normalizeOutcomeKey(no)) {
    return ["Yes", "No"];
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
