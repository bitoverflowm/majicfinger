/**
 * Centaur feed assets. OpenAPI AssetSummary is {id, name, symbol, slug, logoUrl}.
 * Class fields (resolvedAssetClass / assetClass) are kept when the live payload includes them.
 */

const FILTER_CLASSES = new Set(["crypto", "stocks", "indices", "commodities", "fx"]);

/**
 * @param {unknown} raw
 * @returns {string | null}
 */
export function normalizeCentaurAssetClass(raw) {
  const value = String(raw || "")
    .trim()
    .toLowerCase();
  if (FILTER_CLASSES.has(value)) return value;
  // Raw stored class on discovery; equities is not a filter value.
  if (value === "equities") return null;
  return null;
}

/**
 * Slug prefixes used by Centaur identifiers such as `crypto-btc`.
 * Only used when the payload omitted class fields.
 * @param {string | null | undefined} slug
 */
export function classFromAssetSlug(slug) {
  const value = String(slug || "")
    .trim()
    .toLowerCase();
  const prefix = value.split("-")[0] || "";
  if (prefix === "crypto") return "crypto";
  if (prefix === "stock" || prefix === "stocks") return "stocks";
  if (prefix === "index" || prefix === "indices") return "indices";
  if (prefix === "commodity" || prefix === "commodities") return "commodities";
  if (prefix === "fx") return "fx";
  return null;
}

/**
 * @param {Record<string, unknown> | null | undefined} asset
 * @param {number | null} [assetId]
 */
export function normalizeFeedAsset(asset, assetId = null) {
  if (!asset || typeof asset !== "object") {
    if (assetId == null) return null;
    return {
      id: assetId,
      name: "",
      symbol: "",
      slug: null,
      logoUrl: null,
      assetClass: null,
      resolvedAssetClass: null,
      className: null,
    };
  }
  const idRaw = asset.id ?? assetId;
  const id = Number(idRaw);
  const resolved = normalizeCentaurAssetClass(asset.resolvedAssetClass);
  const stored = normalizeCentaurAssetClass(asset.assetClass);
  const slug = asset.slug == null || asset.slug === "" ? null : String(asset.slug);
  const className = resolved || stored || classFromAssetSlug(slug);
  return {
    id: Number.isFinite(id) ? id : null,
    name: String(asset.name || "").trim(),
    symbol: String(asset.symbol || "").trim(),
    slug,
    logoUrl: asset.logoUrl == null ? null : String(asset.logoUrl),
    assetClass: asset.assetClass == null ? null : String(asset.assetClass),
    resolvedAssetClass: asset.resolvedAssetClass == null ? null : String(asset.resolvedAssetClass),
    className,
  };
}

function assetKey(asset) {
  if (asset?.id != null) return `id:${asset.id}`;
  const symbol = String(asset?.symbol || "")
    .trim()
    .toUpperCase();
  if (symbol) return `sym:${symbol}`;
  const name = String(asset?.name || "")
    .trim()
    .toLowerCase();
  return name ? `name:${name}` : "";
}

/**
 * Every event and view asset on a post. Deduped within the post.
 * @param {{ events?: unknown[]; views?: unknown[] } | null | undefined} item
 */
export function assetsFromFeedItem(item) {
  /** @type {ReturnType<typeof normalizeFeedAsset>[]} */
  const out = [];
  const seen = new Set();
  const rows = [
    ...(Array.isArray(item?.events) ? item.events : []),
    ...(Array.isArray(item?.views) ? item.views : []),
  ];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const rec = /** @type {Record<string, unknown>} */ (row);
    const asset = normalizeFeedAsset(
      rec.asset && typeof rec.asset === "object" ? /** @type {Record<string, unknown>} */ (rec.asset) : null,
      Number.isFinite(Number(rec.assetId)) ? Number(rec.assetId) : null,
    );
    if (!asset) continue;
    const key = assetKey(asset);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(asset);
  }
  return out;
}

export function relatedAssetCacheKey(asset) {
  const className = asset?.className || "";
  const symbol = String(asset?.symbol || "")
    .trim()
    .toUpperCase();
  const name = String(asset?.name || "")
    .trim()
    .toLowerCase();
  const id = asset?.id != null ? String(asset.id) : "";
  return `${className}|${symbol}|${name}|${id}`;
}
