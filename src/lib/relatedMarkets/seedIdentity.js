/**
 * Stable identity for one visible market (summary card + trades sheet of same contract → one seed).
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
    return `kalshi:${String(seed.kalshiTicker || seed.eventTicker || seed.seriesTicker || "").toUpperCase()}`;
  }
  if (seed.venue === "polymarket") {
    const id =
      String(seed.conditionId || "").trim() ||
      String(seed.polymarketId || "").trim() ||
      String(seed.slug || "").trim() ||
      String(seed.token || "").trim() ||
      String(seed.eventId || "").trim();
    return id ? `polymarket:${id}` : "";
  }
  return "";
}

/**
 * Dedupe seeds by market identity, keeping the highest-ranked entry.
 * @param {Array<{ seed: object, rank: number }>} ranked
 */
export function collapseSeedsByIdentity(ranked) {
  /** @type {Map<string, { seed: object, rank: number }>} */
  const byKey = new Map();
  for (const entry of Array.isArray(ranked) ? ranked : []) {
    const key = relatedMarketSeedKey(entry?.seed);
    if (!key) continue;
    const prev = byKey.get(key);
    if (!prev || Number(entry.rank) > Number(prev.rank)) byKey.set(key, entry);
  }
  const seeds = [...byKey.values()].map((entry) => entry.seed);
  seeds.sort((a, b) => {
    if (a.venue !== b.venue) return a.venue === "kalshi" ? -1 : 1;
    return String(a.title || a.kalshiTicker || a.slug || "").localeCompare(
      String(b.title || b.kalshiTicker || b.slug || ""),
    );
  });
  return seeds;
}
