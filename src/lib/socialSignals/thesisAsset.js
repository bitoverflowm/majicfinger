/**
 * Resolve the Centaur asset for the Thesis drawer from the selected contract
 * or the signal itself. Never guess from a venue ticker.
 */

function positiveId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function assetFromRow(asset, assetId) {
  const id = positiveId(asset?.id ?? assetId);
  if (!id) return null;
  return {
    id,
    symbol: String(asset?.symbol || "").trim() || null,
    name: String(asset?.name || "").trim() || null,
    slug: asset?.slug == null || asset.slug === "" ? null : String(asset.slug),
  };
}

/**
 * @param {{ events?: unknown[]; views?: unknown[] } | null | undefined} item
 */
export function signalThesisAssets(item) {
  const out = [];
  const seen = new Set();
  const rows = [
    ...(Array.isArray(item?.events) ? item.events : []),
    ...(Array.isArray(item?.views) ? item.views : []),
  ];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const asset = assetFromRow(row.asset, row.assetId);
    if (!asset || seen.has(asset.id)) continue;
    seen.add(asset.id);
    out.push(asset);
  }
  return out;
}

function marketIdentity(market) {
  if (!market) return "";
  if (market.venue === "kalshi") return `kalshi:${String(market.ticker || "").trim()}`;
  return `polymarket:${String(market.conditionId || market.slug || "").trim()}`;
}

function lookupMarkets(row, venue) {
  const block = venue === "kalshi" ? row?.kalshi : row?.polymarket;
  const markets = [];
  for (const group of Array.isArray(block?.events) ? block.events : []) {
    for (const market of Array.isArray(group?.markets) ? group.markets : []) {
      if (market) markets.push({ ...market, venue });
    }
  }
  for (const market of Array.isArray(block?.markets) ? block.markets : []) {
    if (market) markets.push({ ...market, venue });
  }
  return markets;
}

/**
 * Centaur assets whose related-market lookup listed this exact contract.
 * @param {unknown} market
 * @param {unknown[] | null | undefined} lookup
 */
export function assetsLinkedToMarket(market, lookup) {
  const identity = marketIdentity(market);
  if (!identity) return [];
  const out = [];
  const seen = new Set();
  for (const row of Array.isArray(lookup) ? lookup : []) {
    const asset = assetFromRow(row?.asset, row?.asset?.id);
    if (!asset || seen.has(asset.id)) continue;
    const venue = market?.venue === "kalshi" ? "kalshi" : "polymarket";
    const hit = lookupMarkets(row, venue).some((listed) => marketIdentity(listed) === identity);
    if (!hit) continue;
    seen.add(asset.id);
    out.push(asset);
  }
  return out;
}

/**
 * @param {{
 *   item?: { events?: unknown[]; views?: unknown[] } | null,
 *   market?: { venue?: string; conditionId?: string | null; slug?: string | null; ticker?: string | null } | null,
 *   lookup?: unknown[] | null,
 *   selectedAssetId?: number | null,
 * }} input
 */
export function resolveThesisAsset(input = {}) {
  const signalAssets = signalThesisAssets(input.item);
  const linked = input.market ? assetsLinkedToMarket(input.market, input.lookup) : [];
  let candidates = [];
  if (linked.length === 1) candidates = linked;
  else if (linked.length > 1) candidates = linked;
  else if (signalAssets.length === 1) candidates = signalAssets;
  else if (signalAssets.length > 1) candidates = signalAssets;

  const selectedId = positiveId(input.selectedAssetId);
  const selected = selectedId ? candidates.find((asset) => asset.id === selectedId) || null : null;

  if (candidates.length === 1) {
    return {
      status: "resolved",
      asset: candidates[0],
      candidates,
      needsSelector: false,
    };
  }
  if (candidates.length > 1) {
    return {
      status: selected ? "resolved" : "choose",
      asset: selected,
      candidates,
      needsSelector: true,
    };
  }
  return {
    status: "none",
    asset: null,
    candidates: [],
    needsSelector: false,
  };
}

export function thesisResponseIsCurrent(requestAssetId, currentAssetId, requestSeq, currentSeq) {
  return (
    Number(requestAssetId) === Number(currentAssetId) &&
    Number(requestSeq) === Number(currentSeq) &&
    positiveId(requestAssetId) != null
  );
}
