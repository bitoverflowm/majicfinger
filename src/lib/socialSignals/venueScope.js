/**
 * Centaur class → verified venue scopes.
 * Polymarket uses Gamma tag slugs. Kalshi uses native series categories + tags.
 * Never reuse one venue's label on the other.
 */

/** @type {Record<string, { polymarketSlugs: string[]; kalshiCategory: string | null; kalshiTagHints: string[] }>} */
export const CLASS_VENUE_SCOPES = {
  crypto: {
    polymarketSlugs: ["crypto"],
    kalshiCategory: "Crypto",
    kalshiTagHints: [],
  },
  stocks: {
    polymarketSlugs: ["stocks", "equities"],
    kalshiCategory: "Companies",
    kalshiTagHints: [],
  },
  indices: {
    polymarketSlugs: ["indices"],
    kalshiCategory: "Financials",
    kalshiTagHints: ["Indices"],
  },
  commodities: {
    polymarketSlugs: ["commodities"],
    kalshiCategory: "Commodities",
    kalshiTagHints: [],
  },
  fx: {
    polymarketSlugs: ["forex"],
    kalshiCategory: "Financials",
    kalshiTagHints: ["Foreign Exchange"],
  },
};

/**
 * Extra Polymarket slugs to try for a specific asset (resolved live via /tags/slug).
 * @param {{ symbol?: string; name?: string; className?: string | null }} asset
 */
export function polymarketAssetTagSlugs(asset) {
  const symbol = String(asset?.symbol || "")
    .trim()
    .toLowerCase();
  const name = String(asset?.name || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const slugs = [];
  if (symbol === "xau" || name === "gold") slugs.push("gold");
  if (symbol === "xag" || name === "silver") slugs.push("silver");
  if (symbol === "btc" || name === "bitcoin") slugs.push("bitcoin");
  if (symbol === "eth" || name === "ethereum") slugs.push("ethereum");
  if (symbol === "spx" || /s-p-500|sp-500|spx/.test(name) || name.includes("s-p")) slugs.push("spx");
  if (symbol === "ndx" || name.includes("nasdaq")) slugs.push("nasdaq");
  if (name) slugs.push(name);
  if (symbol && symbol.length >= 3) slugs.push(symbol);
  return [...new Set(slugs.filter(Boolean))];
}

/**
 * Kalshi tags to request for this asset, intersected with the live category tag list.
 * @param {{ symbol?: string; name?: string; className?: string | null }} asset
 * @param {string[]} liveTags
 */
export function kalshiTagsForAsset(asset, liveTags) {
  const live = Array.isArray(liveTags) ? liveTags : [];
  const scope = CLASS_VENUE_SCOPES[asset?.className || ""] || null;
  const wanted = new Set(
    [...(scope?.kalshiTagHints || []), String(asset?.symbol || ""), String(asset?.name || "")]
      .map((value) => String(value || "").trim())
      .filter(Boolean),
  );
  const symbol = String(asset?.symbol || "")
    .trim()
    .toUpperCase();
  if (symbol === "XAU") wanted.add("Gold");
  if (symbol === "XAG") wanted.add("Silver");
  if (symbol === "SPX" || symbol === "SP500") {
    wanted.add("S&P");
    wanted.add("S&P 500");
    wanted.add("Indices");
  }
  if (symbol === "BTC") wanted.add("BTC");
  if (symbol === "ETH") wanted.add("ETH");
  const fx = symbol.replace(/[^A-Z]/g, "");
  if (fx.length === 6) wanted.add("Foreign Exchange");

  const matched = live.filter((tag) => {
    const t = String(tag || "").trim();
    if (!t) return false;
    for (const want of wanted) {
      if (t.toLowerCase() === want.toLowerCase()) return true;
    }
    return false;
  });
  return matched;
}

export function venueScopeForClass(className) {
  return CLASS_VENUE_SCOPES[String(className || "").trim().toLowerCase()] || null;
}
