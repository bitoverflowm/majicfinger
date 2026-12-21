/**
 * Stable identity for a related-list market row (Kalshi ticker or Poly id/slug).
 * @param {Record<string, unknown> | null | undefined} market
 */
export function relatedListedMarketKey(market) {
  if (!market || typeof market !== "object") return "";
  const venue = String(market.venue || "").toLowerCase();
  if (venue === "kalshi") {
    const ticker = String(market.ticker || market.id || "").trim().toUpperCase();
    return ticker ? `kalshi:${ticker}` : "";
  }
  if (venue === "polymarket") {
    const id =
      String(market.id || market.marketId || "").trim() ||
      String(market.conditionId || "").trim() ||
      String(market.slug || "").trim();
    return id ? `polymarket:${id}` : "";
  }
  const fallback = String(market.id || market.ticker || market.slug || "").trim();
  return fallback;
}

function pushRelatedAlias(out, venue, value) {
  const raw = String(value || "").trim();
  if (!raw) return;
  const normalized = venue === "kalshi" ? raw.toUpperCase() : raw;
  out.add(`${venue}:${normalized}`);
}

/**
 * All market-level identity aliases for a seed or listed related row.
 * Polymarket seeds often key on conditionId while listed rows key on Gamma id —
 * collect every stable market id so "already on this tab" can match either.
 * Never includes event/series-only ids (those would flag every sibling).
 * @param {Record<string, unknown> | null | undefined} entry
 * @returns {Set<string>}
 */
export function relatedIdentityAliases(entry) {
  /** @type {Set<string>} */
  const out = new Set();
  if (!entry || typeof entry !== "object") return out;
  const venue = String(entry.venue || "").toLowerCase();
  if (venue === "kalshi") {
    pushRelatedAlias(out, "kalshi", entry.ticker || entry.kalshiTicker || entry.id);
    return out;
  }
  if (venue === "polymarket") {
    pushRelatedAlias(out, "polymarket", entry.id || entry.marketId || entry.polymarketId);
    pushRelatedAlias(out, "polymarket", entry.conditionId);
    pushRelatedAlias(out, "polymarket", entry.slug);
    pushRelatedAlias(out, "polymarket", entry.token);
    return out;
  }
  return out;
}

/**
 * Alias set for every distinct market currently visible on the dashboard tab.
 * @param {Array<Record<string, unknown> | null | undefined> | null | undefined} seeds
 * @returns {Set<string>}
 */
export function buildOnDashboardAliasSet(seeds) {
  /** @type {Set<string>} */
  const out = new Set();
  for (const seed of Array.isArray(seeds) ? seeds : []) {
    for (const alias of relatedIdentityAliases(seed)) out.add(alias);
  }
  return out;
}

/**
 * Whether a Similar/Related list row is already present on the current tab.
 * @param {Record<string, unknown> | null | undefined} market
 * @param {Set<string> | null | undefined} aliasSet
 */
export function isRelatedMarketOnDashboard(market, aliasSet) {
  if (!(aliasSet instanceof Set) || !aliasSet.size) return false;
  for (const alias of relatedIdentityAliases(market)) {
    if (aliasSet.has(alias)) return true;
  }
  return false;
}

/**
 * Stable identity for one visible market (summary card + trades sheet of same contract → one seed).
 * Market-level only — never event/series-only ids (those would invent phantom tab markets).
 * @param {{
 *   venue?: string,
 *   kalshiTicker?: string,
 *   eventTicker?: string,
 *   seriesTicker?: string,
 *   conditionId?: string,
 *   polymarketId?: string,
 *   slug?: string,
 *   token?: string,
 *   eventId?: string,
 * } | null | undefined} seed
 */
export function relatedMarketSeedKey(seed) {
  if (!seed?.venue) return "";
  if (seed.venue === "kalshi") {
    const ticker = String(seed.kalshiTicker || "").trim().toUpperCase();
    return ticker ? `kalshi:${ticker}` : "";
  }
  if (seed.venue === "polymarket") {
    const id =
      String(seed.conditionId || "").trim() ||
      String(seed.polymarketId || "").trim() ||
      String(seed.slug || "").trim() ||
      String(seed.token || "").trim();
    return id ? `polymarket:${id}` : "";
  }
  return "";
}

/**
 * Merge identity fields from `other` into `base` so alias sets stay complete after collapse.
 * @param {Record<string, unknown>} base
 * @param {Record<string, unknown>} other
 */
function mergeRelatedSeedFields(base, other) {
  if (!other || typeof other !== "object") return base;
  const next = { ...base };
  for (const key of [
    "kalshiTicker",
    "eventTicker",
    "seriesTicker",
    "conditionId",
    "polymarketId",
    "slug",
    "token",
    "eventId",
    "title",
  ]) {
    const cur = String(next[key] || "").trim();
    const add = String(other[key] || "").trim();
    if (!cur && add) next[key] = other[key];
  }
  if (!next.blockId && other.blockId) next.blockId = other.blockId;
  return next;
}

/**
 * Fingerprint for the visible Related-markets seed set.
 * Stable across canvas context churn when the same markets remain on the tab.
 * @param {Array<object | null | undefined> | null | undefined} seeds
 */
export function relatedSeedSetKey(seeds) {
  return (Array.isArray(seeds) ? seeds : [])
    .map((seed) => relatedMarketSeedKey(seed))
    .filter(Boolean)
    .join("|");
}

function rowHasMarkets(row) {
  return (
    (Array.isArray(row?.sameOccurrence) && row.sameOccurrence.length > 0) ||
    (Array.isArray(row?.broader) && row.broader.length > 0)
  );
}

/**
 * Merge an incoming stream/refetch row onto a prior panel row.
 * Keeps already-shown markets when the incoming row is an empty loading/error overlay.
 * @param {object | undefined} prior
 * @param {object} incoming
 */
export function mergeRelatedPanelRow(prior, incoming) {
  if (!incoming?.key) return prior || incoming;
  if (!prior || prior.key !== incoming.key) return incoming;
  if (!rowHasMarkets(prior) || rowHasMarkets(incoming)) return incoming;

  const status = String(incoming.status || "");
  if (status !== "loading" && status !== "pending" && status !== "error" && status !== "retry") {
    return incoming;
  }

  return {
    ...incoming,
    sameOccurrence: prior.sameOccurrence || [],
    broader: prior.broader || [],
    meta: { ...(prior.meta || {}), ...(incoming.meta || {}) },
    status: status === "loading" || status === "pending" ? "partial" : status,
  };
}

/**
 * Build the next results map for a seed set without wiping rows whose keys still exist.
 * @param {Map<string, object> | null | undefined} prev
 * @param {object[]} visible
 */
export function retainRelatedResultsForSeeds(prev, visible) {
  /** @type {Map<string, object>} */
  const next = new Map();
  const prior = prev instanceof Map ? prev : new Map();
  for (const seed of Array.isArray(visible) ? visible : []) {
    const key = relatedMarketSeedKey(seed);
    if (!key) continue;
    const existing = prior.get(key);
    if (existing) {
      next.set(key, {
        ...existing,
        key,
        seed,
        status: rowHasMarkets(existing)
          ? existing.status === "ready"
            ? "partial"
            : existing.status || "partial"
          : "pending",
      });
    } else {
      next.set(key, {
        key,
        seed,
        sameOccurrence: [],
        broader: [],
        meta: { venue: seed.venue },
        status: "pending",
      });
    }
  }
  return next;
}

/**
 * Dedupe seeds by market identity, keeping the highest-ranked entry.
 * @param {Array<{ seed: object, rank: number }>} ranked
 */
/**
 * If this seed already appears in another seed's sameOccurrence/broader list,
 * return that row so we can reuse the similar set instead of re-fetching.
 * @param {object | null | undefined} seed
 * @param {Map<string, object> | null | undefined} priorByKey
 */
export function findSharedRelatedGroup(seed, priorByKey) {
  const want = relatedMarketSeedKey(seed);
  const wantAliases = relatedIdentityAliases(seed);
  if ((!want && !wantAliases.size) || !(priorByKey instanceof Map)) return null;
  for (const [key, row] of priorByKey) {
    if (!row || (want && key === want)) continue;
    const lists = [...(row.sameOccurrence || []), ...(row.broader || [])];
    if (!lists.length) continue;
    const hit = lists.some((market) => {
      const listed = relatedListedMarketKey(market);
      if (want && listed === want) return true;
      if (!wantAliases.size) return false;
      for (const alias of relatedIdentityAliases(market)) {
        if (wantAliases.has(alias)) return true;
      }
      return false;
    });
    if (hit) return row;
  }
  return null;
}

/**
 * Whether a prior panel row already has markets we can keep without refetching.
 * @param {object | null | undefined} row
 */
export function relatedRowHasReusableMarkets(row) {
  const status = String(row?.status || "");
  if (status !== "ready" && status !== "partial") return false;
  return (
    (Array.isArray(row?.sameOccurrence) && row.sameOccurrence.length > 0) ||
    (Array.isArray(row?.broader) && row.broader.length > 0)
  );
}

export function collapseSeedsByIdentity(ranked) {
  /** @type {Array<{ seed: Record<string, unknown>, rank: number, aliases: Set<string> }>} */
  const clusters = [];

  for (const entry of Array.isArray(ranked) ? ranked : []) {
    const seed = entry?.seed;
    if (!seed || typeof seed !== "object") continue;
    // Event/series-only blocks have no market-level aliases — skip (not a tab market).
    const aliases = relatedIdentityAliases(seed);
    if (!aliases.size) continue;
    if (!relatedMarketSeedKey(seed)) continue;

    /** @type {number[]} */
    const hits = [];
    for (let i = 0; i < clusters.length; i += 1) {
      const cluster = clusters[i];
      if (!cluster) continue;
      let overlap = false;
      for (const alias of aliases) {
        if (cluster.aliases.has(alias)) {
          overlap = true;
          break;
        }
      }
      if (overlap) hits.push(i);
    }

    if (!hits.length) {
      clusters.push({
        seed: { ...seed },
        rank: Number(entry.rank) || 0,
        aliases: new Set(aliases),
      });
      continue;
    }

    // Union overlapping clusters + this seed (Poly conditionId ↔ Gamma id, dup blocks).
    const primaryIdx = hits[0];
    const primary = clusters[primaryIdx];
    if (!primary) continue;
    for (const idx of hits.slice(1)) {
      const other = clusters[idx];
      if (!other) continue;
      if (Number(other.rank) > Number(primary.rank)) {
        primary.seed = mergeRelatedSeedFields(other.seed, primary.seed);
        primary.rank = other.rank;
      } else {
        primary.seed = mergeRelatedSeedFields(primary.seed, other.seed);
      }
      for (const alias of other.aliases) primary.aliases.add(alias);
      clusters[idx] = null;
    }

    if (Number(entry.rank) > Number(primary.rank)) {
      primary.seed = mergeRelatedSeedFields({ ...seed }, primary.seed);
      primary.rank = Number(entry.rank) || 0;
    } else {
      primary.seed = mergeRelatedSeedFields(primary.seed, seed);
    }
    for (const alias of aliases) primary.aliases.add(alias);
  }

  const seeds = clusters
    .filter(Boolean)
    .map((cluster) => cluster.seed)
    .filter((seed) => relatedMarketSeedKey(seed));
  seeds.sort((a, b) => {
    if (a.venue !== b.venue) return a.venue === "kalshi" ? -1 : 1;
    return String(a.title || a.kalshiTicker || a.slug || "").localeCompare(
      String(b.title || b.kalshiTicker || b.slug || ""),
    );
  });
  return seeds;
}
