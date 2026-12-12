/** Venue defaults — card / market art only, never reused as outcome side icons. */
export const LYCHEE_DEFAULT_POLYMARKET_ICON = "/polymarket.png";
export const LYCHEE_DEFAULT_KALSHI_ICON = "/kalshi.png";

/** Literal Yes/No outcome badges (not market card art). */
export const LYCHEE_YES_OUTCOME_BADGE = "/outcome-yes.svg";
export const LYCHEE_NO_OUTCOME_BADGE = "/outcome-no.svg";

function trimUrl(value) {
  const url = String(value || "").trim();
  return url || "";
}

function normalizeLabel(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * @param {unknown} label
 * @returns {"yes" | "no" | ""}
 */
export function literalYesNoSide(label) {
  const raw = String(label || "").trim();
  if (/^yes$/i.test(raw)) return "yes";
  if (/^no$/i.test(raw)) return "no";
  return "";
}

/**
 * First letter for AvatarFallback (“T” / “F”).
 * @param {unknown} label
 */
export function outcomeAvatarInitial(label) {
  const text = String(label || "").trim();
  if (!text) return "?";
  const letter = text.match(/[A-Za-z0-9]/)?.[0];
  return letter ? letter.toUpperCase() : "?";
}

/**
 * Polymarket card/market icon. Keep separate from outcome side icons.
 * market.icon → market.image → parent event.icon → parent event.image → Lychee default.
 * @param {Record<string, unknown> | null | undefined} market
 * @param {Record<string, unknown> | null | undefined} event
 */
export function resolvePolymarketMarketIconUrl(market, event) {
  return (
    trimUrl(market?.icon) ||
    trimUrl(market?.image) ||
    trimUrl(market?.imageUrl) ||
    trimUrl(event?.icon) ||
    trimUrl(event?.image) ||
    trimUrl(event?.imageUrl) ||
    LYCHEE_DEFAULT_POLYMARKET_ICON
  );
}

/**
 * Kalshi card/market icon from event metadata (one fetch per event).
 * market_details match → featured_image_url → image_url → Lychee default.
 * First hit is contract art; later fallbacks are shared artwork, not outcome logos.
 * @param {Record<string, unknown> | null | undefined} metadata
 * @param {string} marketTicker
 */
export function resolveKalshiMarketIconUrl(metadata, marketTicker) {
  const ticker = String(marketTicker || "").trim().toUpperCase();
  const details = Array.isArray(metadata?.market_details) ? metadata.market_details : [];
  const match = details.find(
    (row) =>
      String(row?.market_ticker || "")
        .trim()
        .toUpperCase() === ticker,
  );
  return (
    trimUrl(match?.image_url) ||
    trimUrl(metadata?.featured_image_url) ||
    trimUrl(metadata?.image_url) ||
    LYCHEE_DEFAULT_KALSHI_ICON
  );
}

/**
 * Match a Polymarket team logo only on verified team id or exact name/alias/abbreviation.
 * Never by array position.
 * @param {string} outcomeLabel
 * @param {unknown[]} teams
 * @param {{ teamId?: string | number | null }} [opts]
 */
export function matchPolymarketTeamForOutcome(outcomeLabel, teams, opts = {}) {
  const list = Array.isArray(teams) ? teams.filter((row) => row && typeof row === "object") : [];
  if (!list.length) return null;

  const wantId = opts.teamId != null && String(opts.teamId).trim() !== "" ? String(opts.teamId).trim() : "";
  if (wantId) {
    const byId = list.find((team) => String(team.id ?? team.teamId ?? "").trim() === wantId);
    if (byId) return byId;
  }

  const want = normalizeLabel(outcomeLabel);
  if (!want) return null;

  for (const team of list) {
    const candidates = [team.name, team.alias, team.abbreviation, team.shortName, team.nickname]
      .map(normalizeLabel)
      .filter(Boolean);
    if (candidates.some((name) => name === want)) return team;
  }
  return null;
}

/**
 * Outcome side icons — never card/market art.
 * Literal Yes/No → Lychee badges; else verified participant logo; else empty (letter Avatar).
 * Never assume Kalshi No = opposing team.
 *
 * @param {{
 *   outcomes: Array<{ label?: string, outcome?: string, teamId?: string | number | null }>,
 *   teams?: unknown[],
 * }} opts
 * @returns {Record<string, string>}
 */
export function resolveOutcomeIconUrls(opts) {
  const outcomes = Array.isArray(opts?.outcomes) ? opts.outcomes : [];
  const teams = Array.isArray(opts?.teams) ? opts.teams : [];
  /** @type {Record<string, string>} */
  const out = {};

  for (const row of outcomes) {
    const label = String(row?.label || row?.outcome || "").trim();
    if (!label) continue;
    const side = literalYesNoSide(label);
    if (side === "yes") {
      out[label] = LYCHEE_YES_OUTCOME_BADGE;
      continue;
    }
    if (side === "no") {
      out[label] = LYCHEE_NO_OUTCOME_BADGE;
      continue;
    }
    const team = matchPolymarketTeamForOutcome(label, teams, { teamId: row?.teamId });
    const logo = trimUrl(team?.logo || team?.logoUrl || team?.image || team?.icon);
    if (logo) out[label] = logo;
  }

  return out;
}
