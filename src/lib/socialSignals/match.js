/**
 * Verify a prediction-market candidate is about one Centaur asset.
 * Keyword search finds candidates; this gate keeps only exact underlying matches.
 */

const AMBIGUOUS_SYMBOLS = new Set([
  "A",
  "B",
  "C",
  "F",
  "T",
  "IT",
  "ON",
  "ALL",
  "FOR",
  "CAT",
  "USD",
  "EUR",
  "GBP",
  "JPY",
  "CAD",
  "AUD",
  "CHF",
]);

const PRICE_HINT =
  /\b(price|hit|above|below|close|closing|performance|up or down|range|high|low|settle|settlement|market cap|earnings|eps)\b/i;

/**
 * Identity aliases for an asset — not a contract list.
 * @param {{ symbol?: string; name?: string; slug?: string | null }} asset
 */
export function assetAliases(asset) {
  const symbol = String(asset?.symbol || "")
    .trim()
    .toUpperCase();
  const name = String(asset?.name || "").trim();
  const aliases = new Set();
  if (name) aliases.add(name);
  if (symbol) aliases.add(symbol);
  const slug = String(asset?.slug || "")
    .replace(/^[a-z]+-/, "")
    .replace(/-/g, " ")
    .trim();
  if (slug) aliases.add(slug);

  if (symbol === "XAU" || /^gold$/i.test(name)) {
    aliases.add("Gold");
    aliases.add("XAU");
    aliases.add("XAUUSD");
    aliases.add("GC");
  }
  if (symbol === "XAG" || /^silver$/i.test(name)) {
    aliases.add("Silver");
    aliases.add("XAG");
  }
  if (symbol === "SPX" || symbol === "SP500" || /s\s*&\s*p\s*500|spx|sp500/i.test(name)) {
    aliases.add("S&P 500");
    aliases.add("S&P");
    aliases.add("SPX");
    aliases.add("SP500");
  }
  if (symbol === "NDX" || /nasdaq/i.test(name)) {
    aliases.add("Nasdaq");
    aliases.add("Nasdaq-100");
    aliases.add("NDX");
  }
  if (symbol === "BTC" || /^bitcoin$/i.test(name)) {
    aliases.add("Bitcoin");
    aliases.add("BTC");
  }
  if (symbol === "ETH" || /^ethereum$/i.test(name)) {
    aliases.add("Ethereum");
    aliases.add("ETH");
  }
  const fx = symbol.replace(/[^A-Z]/g, "");
  if (fx.length === 6) {
    aliases.add(`${fx.slice(0, 3)}/${fx.slice(3)}`);
    aliases.add(`${fx.slice(0, 3)}${fx.slice(3)}`);
  }
  return [...aliases].filter(Boolean);
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasBoundedTerm(haystack, term) {
  const needle = String(term || "").trim();
  if (!needle) return false;
  const pattern = new RegExp(`(?:^|[^A-Za-z0-9])${escapeRegExp(needle)}(?:$|[^A-Za-z0-9])`, "i");
  return pattern.test(haystack);
}

/**
 * @param {string} symbol
 * @param {string} name
 */
export function isAmbiguousAssetSymbol(symbol, name) {
  const sym = String(symbol || "")
    .trim()
    .toUpperCase();
  if (!sym) return !String(name || "").trim();
  if (sym.length <= 2) return true;
  if (AMBIGUOUS_SYMBOLS.has(sym)) return true;
  return false;
}

function looksLikeSportsSponsor(text, className) {
  if (className !== "stocks") return false;
  return /\b(open|winner|vs\.?|versus|match|atp|wta|tennis|golf|cup)\b/i.test(text);
}

function metadataMatches(asset, aliases, metadata) {
  const tags = Array.isArray(metadata?.tags) ? metadata.tags : [];
  const labels = tags
    .map((tag) => (typeof tag === "string" ? tag : String(tag?.label || tag?.slug || tag || "")))
    .filter(Boolean);
  const category = String(metadata?.category || "");
  const seriesTitle = String(metadata?.seriesTitle || "");
  const blob = [...labels, category, seriesTitle].join(" ");
  if (!blob.trim()) return false;
  for (const alias of aliases) {
    if (alias.length <= 2) continue;
    if (hasBoundedTerm(blob, alias)) return true;
  }
  const symbol = String(asset?.symbol || "").trim();
  if (symbol.length >= 3 && !isAmbiguousAssetSymbol(symbol, asset?.name) && hasBoundedTerm(blob, symbol)) {
    return true;
  }
  return false;
}

/**
 * @param {{
 *   symbol?: string;
 *   name?: string;
 *   slug?: string | null;
 *   className?: string | null;
 * }} asset
 * @param {{
 *   question?: string;
 *   eventTitle?: string;
 *   seriesTitle?: string;
 *   ticker?: string;
 *   tags?: unknown[];
 *   category?: string;
 * }} candidate
 */
export function verifyRelatedMarketMatch(asset, candidate) {
  const aliases = assetAliases(asset);
  const question = String(candidate?.question || "").trim();
  const eventTitle = String(candidate?.eventTitle || "").trim();
  const seriesTitle = String(candidate?.seriesTitle || "").trim();
  const text = [question, eventTitle, seriesTitle].filter(Boolean).join(" · ");
  if (!text) return { ok: false, reason: "empty" };

  if (looksLikeSportsSponsor(text, asset?.className || null)) {
    return { ok: false, reason: "sponsor" };
  }

  const metaHit = metadataMatches(asset, aliases, candidate);
  const name = String(asset?.name || "").trim();
  const symbol = String(asset?.symbol || "").trim();
  const ambiguousTicker = Boolean(symbol) && isAmbiguousAssetSymbol(symbol, name);
  const distinctiveName = name.split(/\s+/).filter(Boolean).length >= 2 && name.length >= 8;
  const nameHit = name.length >= 3 && hasBoundedTerm(text, name);
  const equityContext = /\b(stock|shares|equity|earnings|ticker|nyse|nasdaq|company|corp|inc)\b/i.test(text);

  const usableAliases = aliases.filter((alias) => {
    const compact = alias.replace(/[^A-Za-z0-9]/g, "");
    if (compact.length <= 2) return false;
    if (ambiguousTicker && compact.toUpperCase() === symbol.toUpperCase()) return false;
    if (ambiguousTicker && compact.toLowerCase() === name.toLowerCase() && !distinctiveName) return false;
    return true;
  });
  const aliasHit = usableAliases.some((alias) => hasBoundedTerm(text, alias));

  if (ambiguousTicker) {
    // Generic venue tags such as "Earnings & KPIs" are not identity proof.
    const metaCorroborated = metaHit && (distinctiveName || equityContext);
    const corroborated = metaCorroborated || (nameHit && (distinctiveName || equityContext));
    if (corroborated) {
      return { ok: true, reason: metaCorroborated ? "metadata" : "name", priceLike: PRICE_HINT.test(text) };
    }
    return { ok: false, reason: "ambiguous" };
  }

  if (metaHit || nameHit || aliasHit) {
    const priceLike = PRICE_HINT.test(text);
    return { ok: true, reason: metaHit ? "metadata" : nameHit ? "name" : "alias", priceLike };
  }

  if (symbol && !ambiguousTicker && hasBoundedTerm(text, symbol)) {
    return { ok: true, reason: "symbol", priceLike: PRICE_HINT.test(text) };
  }

  return { ok: false, reason: "unverified" };
}

/**
 * Rank verified open contracts: direct price/performance first.
 * @param {Array<{ priceLike?: boolean; volume?: number | null; closeAt?: string | null }>} rows
 */
export function rankRelatedMarkets(rows) {
  return [...rows].sort((a, b) => {
    const price = Number(Boolean(b.priceLike)) - Number(Boolean(a.priceLike));
    if (price) return price;
    const vol = Number(b.volume || 0) - Number(a.volume || 0);
    if (vol) return vol;
    return String(a.closeAt || "").localeCompare(String(b.closeAt || ""));
  });
}
