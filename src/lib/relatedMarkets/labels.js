/**
 * Display labels for related-market rows (plan: Kalshi series_ticker + competition_scope;
 * Polymarket sportsMarketType + line when present).
 */

/**
 * @param {{ seriesTicker?: string, competitionScope?: string }} parts
 */
export function kalshiRelatedLabel(parts) {
  const series = String(parts?.seriesTicker || "").trim();
  const scope = String(parts?.competitionScope || "").trim();
  if (series && scope) return `${series} · ${scope}`;
  return series || scope || "";
}

/**
 * @param {{ sportsMarketType?: string, line?: string | number | null }} parts
 */
export function polymarketRelatedLabel(parts) {
  const type = String(parts?.sportsMarketType || "").trim();
  const lineRaw = parts?.line;
  const line =
    lineRaw == null || lineRaw === ""
      ? ""
      : String(lineRaw).trim();
  if (type && line) return `${type} · ${line}`;
  return type || line || "";
}
