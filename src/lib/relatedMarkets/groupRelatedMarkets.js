/**
 * Collapsible grouping for Related markets pane — pure, no API calls.
 * Groups markets already returned by sameOccurrence / broader fetches.
 *
 * Spec: internal/related-markets-grouping-spec.md
 */

/**
 * @typedef {{
 *   id: string,
 *   title: string,
 *   count: number,
 *   markets?: object[],
 *   subgroups?: { id: string, title: string, count: number, markets: object[] }[],
 * }} RelatedMarketFamily
 */

function asNum(value) {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function titleCaseToken(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  return s
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

/**
 * Detect sports-ish Kalshi rows from series / competition_scope already on the row.
 * @param {object[]} markets
 */
export function kalshiLooksSports(markets) {
  const list = Array.isArray(markets) ? markets : [];
  return list.some((m) => {
    if (String(m?.competitionScope || "").trim()) return true;
    const series = String(m?.seriesTicker || "").toUpperCase();
    return /(?:GAME|SPREAD|TOTAL|TEAMTOTAL|NFL|NBA|NHL|MLB|CFB|CBB|EPL|SOCCER|UFC|ATP|WTA|MLS|NCAAF|NCAAB)/.test(
      series,
    );
  });
}

/**
 * Polymarket sports when any row has sportsMarketType (fixture already verified upstream).
 * @param {object[]} markets
 */
export function polymarketLooksSports(markets) {
  const list = Array.isArray(markets) ? markets : [];
  return list.some((m) => String(m?.sportsMarketType || "").trim());
}

/**
 * Map spread-like Polymarket sportsMarketType → Spreads family + period subgroup.
 * @param {string} sportsMarketType
 * @returns {{ familyId: string, familyTitle: string, periodId: string, periodTitle: string } | null}
 */
export function mapPolymarketSportsFamily(sportsMarketType) {
  const raw = String(sportsMarketType || "").trim();
  if (!raw) return null;
  const t = raw.toLowerCase();

  const periodFromPrefix = () => {
    if (/^(first_half|1h|1st_half)/.test(t) || t.includes("first_half") || t.includes("_1h_")) {
      return { periodId: "1h", periodTitle: "1H" };
    }
    if (/^(second_half|2h|2nd_half)/.test(t) || t.includes("second_half") || t.includes("_2h_")) {
      return { periodId: "2h", periodTitle: "2H" };
    }
    if (/(^|_)q1(_|$)/.test(t) || t.startsWith("q1")) return { periodId: "q1", periodTitle: "Q1" };
    if (/(^|_)q2(_|$)/.test(t) || t.startsWith("q2")) return { periodId: "q2", periodTitle: "Q2" };
    if (/(^|_)q3(_|$)/.test(t) || t.startsWith("q3")) return { periodId: "q3", periodTitle: "Q3" };
    if (/(^|_)q4(_|$)/.test(t) || t.startsWith("q4")) return { periodId: "q4", periodTitle: "Q4" };
    return { periodId: "full", periodTitle: "Full game" };
  };

  if (t.includes("spread")) {
    const period = periodFromPrefix();
    return { familyId: "spreads", familyTitle: "Spreads", ...period };
  }
  if (t.includes("total") || t.includes("over_under") || t === "ou") {
    const period = periodFromPrefix();
    return { familyId: "totals", familyTitle: "Totals", ...period };
  }
  if (t.includes("moneyline") || t === "ml" || t.endsWith("_ml")) {
    const period = periodFromPrefix();
    return { familyId: "moneylines", familyTitle: "Moneylines", ...period };
  }

  return {
    familyId: `type:${t}`,
    familyTitle: titleCaseToken(raw),
    periodId: "all",
    periodTitle: "",
  };
}

/**
 * Sort Kalshi ladder by floor_strike / cap_strike when present.
 * @param {object[]} markets
 */
export function sortKalshiByStrike(markets) {
  return [...(Array.isArray(markets) ? markets : [])].sort((a, b) => {
    const af = asNum(a?.floorStrike);
    const bf = asNum(b?.floorStrike);
    if (af != null && bf != null && af !== bf) return af - bf;
    if (af != null && bf == null) return -1;
    if (af == null && bf != null) return 1;
    const ac = asNum(a?.capStrike);
    const bc = asNum(b?.capStrike);
    if (ac != null && bc != null && ac !== bc) return ac - bc;
    if (ac != null && bc == null) return -1;
    if (ac == null && bc != null) return 1;
    return String(a?.title || a?.ticker || "").localeCompare(String(b?.title || b?.ticker || ""));
  });
}

/**
 * Sort Polymarket ladder by numeric line (never by groupItemThreshold).
 * @param {object[]} markets
 */
export function sortPolymarketByLine(markets) {
  return [...(Array.isArray(markets) ? markets : [])].sort((a, b) => {
    const al = asNum(a?.line);
    const bl = asNum(b?.line);
    if (al != null && bl != null && al !== bl) return al - bl;
    if (al != null && bl == null) return -1;
    if (al == null && bl != null) return 1;
    const at = String(a?.sportsMarketType || "");
    const bt = String(b?.sportsMarketType || "");
    if (at !== bt) return at.localeCompare(bt);
    return String(a?.title || a?.id || "").localeCompare(String(b?.title || b?.id || ""));
  });
}

const PERIOD_ORDER = ["full", "1h", "2h", "q1", "q2", "q3", "q4", "all"];

function periodRank(periodId) {
  const idx = PERIOD_ORDER.indexOf(String(periodId || ""));
  return idx >= 0 ? idx : 50;
}

function familySortRank(familyId) {
  const id = String(familyId || "");
  if (id === "moneylines" || /GAME$/i.test(id) || /game/i.test(id)) return 0;
  if (id === "spreads" || /SPREAD/i.test(id) || /spread/i.test(id)) return 1;
  if (id === "totals" || /TOTAL/i.test(id) || /total/i.test(id)) return 2;
  return 10;
}

/**
 * Verified participant id for prop ladders — only split when present.
 * Does not invent ids from titles.
 * @param {object} market
 */
export function polymarketParticipantKey(market) {
  const candidates = [
    market?.athleteId,
    market?.athlete_id,
    market?.playerId,
    market?.player_id,
    market?.participantId,
    market?.participant_id,
    market?.teamId,
    market?.team_id,
  ];
  for (const raw of candidates) {
    const id = String(raw || "").trim();
    if (id) return id;
  }
  return "";
}

/**
 * Kalshi family label from series_ticker / competition_scope (not series alone as group id).
 * @param {object} market
 */
export function kalshiFamilyMeta(market) {
  const seriesTicker = String(market?.seriesTicker || "").trim().toUpperCase();
  const scope = String(market?.competitionScope || "").trim();
  const eventTicker = String(market?.eventTicker || "").trim().toUpperCase();
  const familyId = seriesTicker || (scope ? `scope:${scope.toLowerCase()}` : eventTicker || "event");
  const familyTitle = scope || seriesTicker || eventTicker || "Markets";
  return { familyId, familyTitle, eventTicker, seriesTicker, scope };
}

/**
 * Group Kalshi markets: primary key = event_ticker; family via series / competition_scope.
 * @param {object[]} markets
 * @returns {RelatedMarketFamily[]}
 */
export function groupKalshiRelatedMarkets(markets) {
  const list = Array.isArray(markets) ? markets : [];
  if (!list.length) return [];

  const sports = kalshiLooksSports(list);
  /** @type {Map<string, { familyId: string, familyTitle: string, eventTicker: string, markets: object[] }>} */
  const buckets = new Map();

  for (const market of list) {
    const meta = kalshiFamilyMeta(market);
    const eventTicker = meta.eventTicker || String(market?.ticker || market?.id || "").trim().toUpperCase();
    // Never key by series alone — that mixes games. event_ticker is the ladder.
    const key = `${meta.familyId}::${eventTicker}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        familyId: meta.familyId,
        familyTitle: meta.familyTitle,
        eventTicker,
        markets: [],
      };
      buckets.set(key, bucket);
    }
    bucket.markets.push(market);
  }

  const families = [...buckets.values()].map((bucket) => {
    const ordered = sortKalshiByStrike(bucket.markets);
    const title =
      sports && bucket.eventTicker && bucket.familyTitle
        ? `${bucket.familyTitle}`
        : bucket.familyTitle;
    // Prefer human event title over raw event_ticker noise in the chrome pane.
    const eventTitle = String(
      ordered.find((m) => String(m?.eventTitle || "").trim())?.eventTitle || "",
    ).trim();
    const subtitle = sports ? eventTitle : "";
    return {
      id: `kalshi:${bucket.familyId}:${bucket.eventTicker}`,
      title,
      subtitle: subtitle && subtitle !== title ? subtitle : "",
      count: ordered.length,
      markets: ordered,
    };
  });

  families.sort((a, b) => {
    const ar = familySortRank(a.id);
    const br = familySortRank(b.id);
    if (ar !== br) return ar - br;
    return String(a.title).localeCompare(String(b.title)) || String(a.subtitle || "").localeCompare(String(b.subtitle || ""));
  });

  return families;
}

/**
 * Group Polymarket sports within a verified fixture into families + period subgroups.
 * Spreads / first_half_spreads / q1_spreads → one Spreads family.
 * Never uses groupItemThreshold as a group id.
 * @param {object[]} markets
 * @returns {RelatedMarketFamily[]}
 */
export function groupPolymarketSportsMarkets(markets) {
  const list = Array.isArray(markets) ? markets : [];
  if (!list.length) return [];

  /** @type {Map<string, { familyId: string, familyTitle: string, periods: Map<string, { periodId: string, periodTitle: string, markets: object[] }> }>} */
  const families = new Map();

  for (const market of list) {
    const mapped = mapPolymarketSportsFamily(market?.sportsMarketType) || {
      familyId: "other",
      familyTitle: "Other",
      periodId: "all",
      periodTitle: "",
    };

    // Props / player markets: separate ladder only with a verified participant id.
    const participant = polymarketParticipantKey(market);
    const isPropFamily =
      /prop|scorer|yards|reception|passing|rushing|touchdown|points|assists|rebounds/i.test(
        String(market?.sportsMarketType || mapped.familyId),
      );
    const familyId = isPropFamily && participant ? `${mapped.familyId}:part:${participant}` : mapped.familyId;
    const familyTitle =
      isPropFamily && participant
        ? `${mapped.familyTitle} · ${String(market?.groupItemTitle || market?.title || participant).trim()}`
        : mapped.familyTitle;

    let family = families.get(familyId);
    if (!family) {
      family = {
        familyId,
        familyTitle,
        periods: new Map(),
      };
      families.set(familyId, family);
    }

    const periodKey = mapped.periodId || "all";
    let period = family.periods.get(periodKey);
    if (!period) {
      period = {
        periodId: periodKey,
        periodTitle: mapped.periodTitle || "",
        markets: [],
      };
      family.periods.set(periodKey, period);
    }
    period.markets.push(market);
  }

  const out = [...families.values()].map((family) => {
    const periods = [...family.periods.values()]
      .map((period) => ({
        id: `${family.familyId}:${period.periodId}`,
        title: period.periodTitle || "All",
        count: period.markets.length,
        markets: sortPolymarketByLine(period.markets),
      }))
      .sort((a, b) => periodRank(a.id.split(":").pop()) - periodRank(b.id.split(":").pop()));

    const count = periods.reduce((n, p) => n + p.count, 0);
    const useSubgroups = periods.length > 1 || (periods.length === 1 && periods[0].title && periods[0].title !== "All");

    if (useSubgroups) {
      return {
        id: `poly:${family.familyId}`,
        title: family.familyTitle,
        count,
        subgroups: periods,
      };
    }

    return {
      id: `poly:${family.familyId}`,
      title: family.familyTitle,
      count,
      markets: periods[0]?.markets || [],
    };
  });

  out.sort((a, b) => {
    const ar = familySortRank(a.id.replace(/^poly:/, ""));
    const br = familySortRank(b.id.replace(/^poly:/, ""));
    if (ar !== br) return ar - br;
    return String(a.title).localeCompare(String(b.title));
  });

  return out;
}

/**
 * Non-sports / default: one group per parent event.
 * Kalshi → event_ticker; Polymarket → event.id.
 * groupItemTitle is label only (already on row title/label).
 * Distinct events are never merged.
 * @param {object[]} markets
 * @param {"kalshi" | "polymarket"} venue
 * @returns {RelatedMarketFamily[]}
 */
export function groupByParentEvent(markets, venue) {
  const list = Array.isArray(markets) ? markets : [];
  if (!list.length) return [];

  /** @type {Map<string, object[]>} */
  const byEvent = new Map();
  for (const market of list) {
    const key =
      venue === "kalshi"
        ? String(market?.eventTicker || market?.ticker || market?.id || "unknown").trim().toUpperCase()
        : String(market?.eventId || "unknown").trim();
    if (!byEvent.has(key)) byEvent.set(key, []);
    byEvent.get(key).push(market);
  }

  return [...byEvent.entries()].map(([eventKey, rows]) => {
    const ordered =
      venue === "kalshi"
        ? sortKalshiByStrike(rows)
        : sortPolymarketByLine(rows);
    const sample = ordered[0];
    const title =
      venue === "kalshi"
        ? String(sample?.eventTicker || eventKey)
        : String(sample?.eventTitle || sample?.eventSlug || eventKey);
    return {
      id: `${venue}:event:${eventKey}`,
      title: title || eventKey,
      count: ordered.length,
      markets: ordered,
    };
  });
}

/**
 * Build collapsible families for a Related markets list (sameOccurrence or broader).
 * @param {object[]} markets
 * @param {{ venue?: string, gameId?: string }} [opts]
 * @returns {RelatedMarketFamily[]}
 */
export function groupRelatedMarkets(markets, opts = {}) {
  const list = Array.isArray(markets) ? markets : [];
  if (!list.length) return [];
  const venue = String(opts.venue || list[0]?.venue || "").toLowerCase();

  if (venue === "kalshi") {
    if (kalshiLooksSports(list)) return groupKalshiRelatedMarkets(list);
    return groupByParentEvent(list, "kalshi");
  }

  if (venue === "polymarket") {
    // Sports grouping only within one verified fixture. Broader series/tag lists
    // (many gameIds / eventIds) stay event-scoped so games never mix.
    const sports = polymarketLooksSports(list);
    const singleEvent =
      new Set(list.map((m) => String(m?.eventId || "").trim()).filter(Boolean)).size <= 1;
    const distinctGameIds = new Set(
      list.map((m) => String(m?.gameId || "").trim()).filter(Boolean),
    );
    const fixtureOk =
      Boolean(String(opts.gameId || "").trim()) ||
      distinctGameIds.size === 1 ||
      (distinctGameIds.size === 0 && singleEvent);

    if (sports && fixtureOk) {
      return groupPolymarketSportsMarkets(list);
    }
    return groupByParentEvent(list, "polymarket");
  }

  return groupByParentEvent(list, venue === "kalshi" ? "kalshi" : "polymarket");
}
