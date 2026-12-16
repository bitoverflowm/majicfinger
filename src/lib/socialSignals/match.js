/**
 * Verify a prediction-market candidate is about one Centaur asset.
 * Keyword search finds candidates; this gate keeps only exact underlying matches.
 * A passing mention or ambiguous ticker is not a match.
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

/** Tickers that are also ordinary words. A word hit is not the underlying. */
const COMMON_WORD_SYMBOLS = new Set([
  "SNOW",
  "STAR",
  "DIA",
  "NOW",
  "FAST",
  "OPEN",
  "TRUE",
  "REAL",
  "PATH",
  "PLUS",
  "LOVE",
  "HOPE",
  "CASH",
  "PLAY",
  "WELL",
  "GOOD",
  "BEST",
  "NEXT",
  "EVER",
  "LIFE",
  "HOME",
  "LAND",
  "BE",
  "ARE",
  "CAN",
  "HAS",
  "NEW",
  "OLD",
  "BIG",
  "LOW",
  "HIGH",
  "OUT",
  "ANY",
  "SEE",
  "TWO",
  "ONE",
]);

const IDENTITY_ALIASES = new Set([
  "gold",
  "silver",
  "bitcoin",
  "ethereum",
  "s&p 500",
  "s&p",
  "spx",
  "sp500",
  "nasdaq",
  "nasdaq-100",
  "ndx",
  "xau",
  "xauusd",
  "xag",
  "tsmc",
  "btc",
  "eth",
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
  if (slug && !isCommonWordSymbol(slug)) aliases.add(slug);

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
  if (symbol === "TSM" || /tsmc|taiwan semiconductor/i.test(name)) {
    aliases.add("TSMC");
    aliases.add("Taiwan Semiconductor");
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

function hasUppercaseTicker(haystack, symbol) {
  const needle = String(symbol || "").trim().toUpperCase();
  if (!needle) return false;
  const pattern = new RegExp(`(?:^|[^A-Za-z0-9])${escapeRegExp(needle)}(?:$|[^A-Za-z0-9])`);
  return pattern.test(String(haystack || ""));
}

export function isCommonWordSymbol(symbol) {
  const sym = String(symbol || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
  return COMMON_WORD_SYMBOLS.has(sym);
}

function isIdentityAlias(alias) {
  return IDENTITY_ALIASES.has(String(alias || "").trim().toLowerCase());
}

function distinctiveAssetName(name, symbol) {
  const value = String(name || "").trim();
  if (!value) return false;
  if (isIdentityAlias(value)) return true;
  const words = value.split(/\s+/).filter(Boolean);
  if (value.toUpperCase() === String(symbol || "").trim().toUpperCase()) {
    if (value.length <= 4 || isCommonWordSymbol(value)) return false;
  }
  if (words.length >= 2 && value.length >= 8) return true;
  return value.length >= 5 && !isCommonWordSymbol(value);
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
  if (isCommonWordSymbol(sym)) return true;
  return false;
}

function looksLikeSportsSponsor(text, className) {
  if (className !== "stocks") return false;
  return /\b(open|winner|vs\.?|versus|match|atp|wta|tennis|golf|cup)\b/i.test(text);
}

function metadataIdentityHit(asset, aliases, metadata) {
  const tags = Array.isArray(metadata?.tags) ? metadata.tags : [];
  const labels = tags
    .map((tag) => (typeof tag === "string" ? tag : String(tag?.label || tag?.slug || tag || "")))
    .filter(Boolean);
  const category = String(metadata?.category || "");
  const seriesTitle = String(metadata?.seriesTitle || "");
  const blob = [...labels, category, seriesTitle].join(" ");
  if (!blob.trim()) return false;
  const name = String(asset?.name || "").trim();
  if (distinctiveAssetName(name, asset?.symbol) && hasBoundedTerm(blob, name)) return true;
  for (const alias of aliases) {
    if (!aliasIsVerifiedIdentity(alias, asset)) continue;
    if (hasBoundedTerm(blob, alias)) return true;
  }
  return false;
}

function aliasIsVerifiedIdentity(alias, asset) {
  const value = String(alias || "").trim();
  if (!value) return false;
  if (isIdentityAlias(value)) return true;
  return distinctiveAssetName(value, asset?.symbol);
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

  const name = String(asset?.name || "").trim();
  const symbol = String(asset?.symbol || "").trim();
  const ambiguousTicker = Boolean(symbol) && isAmbiguousAssetSymbol(symbol, name);
  const distinctiveName = distinctiveAssetName(name, symbol);
  const nameHit = name.length >= 3 && hasBoundedTerm(text, name);
  const equityContext = /\b(stock|shares|equity|earnings|ticker|nyse|nasdaq|company|corp|inc)\b/i.test(text);
  const priceLike = PRICE_HINT.test(text);
  const metaHit = metadataIdentityHit(asset, aliases, candidate);
  const identityAliasHit = aliases.some((alias) => aliasIsVerifiedIdentity(alias, asset) && hasBoundedTerm(text, alias));
  const uppercaseTicker = Boolean(symbol) && !isCommonWordSymbol(symbol) && hasUppercaseTicker(text, symbol);

  if (ambiguousTicker) {
    // A common-word or short ticker is not identity. The distinctive name is.
    const corroborated =
      (distinctiveName && nameHit) ||
      (metaHit && (distinctiveName || equityContext || priceLike)) ||
      (identityAliasHit && (distinctiveName || equityContext || priceLike || isIdentityAlias(name)));
    if (corroborated) {
      return { ok: true, reason: metaHit && !(distinctiveName && nameHit) ? "metadata" : "name", priceLike };
    }
    // Ford-style: short company name plus equity context, not a bare ticker or a price word.
    if (nameHit && equityContext && name.toUpperCase() !== symbol.toUpperCase()) {
      return { ok: true, reason: "name", priceLike };
    }
    return { ok: false, reason: "ambiguous" };
  }

  if ((distinctiveName && nameHit) || identityAliasHit || metaHit) {
    return { ok: true, reason: metaHit && !nameHit ? "metadata" : nameHit ? "name" : "alias", priceLike };
  }

  if (uppercaseTicker && (priceLike || equityContext || symbol.length >= 3)) {
    return { ok: true, reason: "symbol", priceLike };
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
