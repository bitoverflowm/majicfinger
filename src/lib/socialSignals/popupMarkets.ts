import type { FeedAsset, FeedItem } from "@/components/socialSignals/SocialSignalCard";
import type { SocialRelatedMarket } from "@/components/socialSignals/RelatedMarketCards";

export type RelatedMarketLookup = {
  asset?: FeedAsset | null;
  polymarket?: { markets?: SocialRelatedMarket[] | null; status?: string | null } | null;
  kalshi?: { markets?: SocialRelatedMarket[] | null; status?: string | null } | null;
};

export function marketTagLabels(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  const labels: string[] = [];
  const seen = new Set<string>();
  for (const tag of tags) {
    const label =
      typeof tag === "string"
        ? tag.trim()
        : String(
            (tag && typeof tag === "object"
              ? (tag as { label?: unknown; name?: unknown; slug?: unknown }).label ||
                (tag as { name?: unknown }).name ||
                (tag as { slug?: unknown }).slug
              : "") || "",
          ).trim();
    if (!label) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    labels.push(label);
  }
  return labels;
}

export function collectSignalAssets(item: FeedItem): FeedAsset[] {
  const assets: FeedAsset[] = [];
  const seen = new Set<string>();
  const add = (asset?: FeedAsset | null, assetId?: number) => {
    if (!asset && !(Number.isSafeInteger(Number(assetId)) && Number(assetId) > 0)) return;
    const id = Number(asset?.id ?? assetId);
    const symbol = String(asset?.symbol || "").trim();
    const key = Number.isSafeInteger(id) && id > 0 ? `id:${id}` : `sym:${symbol.toUpperCase()}`;
    if (!symbol && !(Number.isSafeInteger(id) && id > 0)) return;
    if (seen.has(key)) return;
    seen.add(key);
    assets.push({
      id: Number.isSafeInteger(id) && id > 0 ? id : undefined,
      name: asset?.name,
      symbol: symbol || undefined,
      slug: asset?.slug,
      logoUrl: asset?.logoUrl,
      assetClass: asset?.assetClass,
      resolvedAssetClass: asset?.resolvedAssetClass,
      className: asset?.className,
    });
  };
  for (const event of item.events || []) add(event.asset, event.assetId);
  for (const view of item.views || []) add(view.asset, view.assetId);
  return assets;
}

export function flattenRelatedMarkets(results: RelatedMarketLookup[] | null | undefined): {
  polymarket: SocialRelatedMarket[];
  kalshi: SocialRelatedMarket[];
} {
  const polymarket: SocialRelatedMarket[] = [];
  const kalshi: SocialRelatedMarket[] = [];
  const seen = new Set<string>();
  for (const row of Array.isArray(results) ? results : []) {
    for (const market of Array.isArray(row?.polymarket?.markets) ? row.polymarket!.markets! : []) {
      const id = String(market?.conditionId || market?.slug || market?.question || "").trim();
      const key = `polymarket:${id}`;
      if (!id || seen.has(key)) continue;
      seen.add(key);
      polymarket.push({ ...market, venue: "polymarket" });
    }
    for (const market of Array.isArray(row?.kalshi?.markets) ? row.kalshi!.markets! : []) {
      const id = String(market?.ticker || market?.question || "").trim();
      const key = `kalshi:${id}`;
      if (!id || seen.has(key)) continue;
      seen.add(key);
      kalshi.push({ ...market, venue: "kalshi" });
    }
  }
  return { polymarket, kalshi };
}

export function marketIdentity(market: SocialRelatedMarket | null | undefined) {
  if (!market) return "";
  if (market.venue === "kalshi") return `kalshi:${String(market.ticker || "").trim()}`;
  return `polymarket:${String(market.conditionId || market.slug || "").trim()}`;
}

export function similarMarketToRelated(row: Record<string, unknown> | null | undefined): SocialRelatedMarket | null {
  if (!row || typeof row !== "object") return null;
  const venue = String(row.venue || "").toLowerCase() === "kalshi" ? "kalshi" : "polymarket";
  if (venue === "kalshi") {
    const ticker = String(row.ticker || row.id || "").trim();
    if (!ticker) return null;
    const yesPrice = Number(row.yesPrice ?? row.lastPrice);
    const noPrice = Number(row.noPrice);
    return {
      venue: "kalshi",
      question: String(row.title || row.question || ticker).trim(),
      eventTitle: String(row.eventTitle || "").trim() || undefined,
      closeAt: (row.closeAt || row.closeTime || row.close_time || null) as string | null,
      ticker,
      seriesTicker: String(row.seriesTicker || "").trim() || null,
      yesPrice: Number.isFinite(yesPrice) ? yesPrice : null,
      noPrice: Number.isFinite(noPrice) ? noPrice : null,
      volume: Number(row.volume) || null,
      imageUrl: String(row.imageUrl || row.icon || "").trim() || null,
      tags: marketTagLabels(row.tags),
    };
  }
  const conditionId = String(row.conditionId || "").trim();
  const slug = String(row.slug || "").trim();
  if (!conditionId && !slug) return null;
  const tokenIds = Array.isArray(row.tokenIds)
    ? row.tokenIds.map((value) => String(value || "").trim()).filter(Boolean)
    : Array.isArray(row.clobTokenIds)
      ? row.clobTokenIds.map((value) => String(value || "").trim()).filter(Boolean)
      : [];
  const yesPrice = Number(row.yesPrice ?? (Array.isArray(row.prices) ? row.prices[0] : null));
  const noPrice = Number(row.noPrice ?? (Array.isArray(row.prices) ? row.prices[1] : null));
  return {
    venue: "polymarket",
    question: String(row.title || row.question || slug || conditionId).trim(),
    eventTitle: String(row.eventTitle || "").trim() || undefined,
    closeAt: (row.closeAt || row.endDate || null) as string | null,
    conditionId: conditionId || null,
    slug: slug || null,
    yesPrice: Number.isFinite(yesPrice) ? yesPrice : null,
    noPrice: Number.isFinite(noPrice) ? noPrice : null,
    volume: Number(row.volume) || null,
    imageUrl: String(row.imageUrl || row.icon || "").trim() || null,
    tokenId: String(row.tokenId || tokenIds[0] || "").trim() || null,
    noTokenId: String(row.noTokenId || tokenIds[1] || "").trim() || null,
    tags: marketTagLabels(row.tags),
  };
}

export function marketTickerLabel(market: SocialRelatedMarket | null | undefined) {
  if (!market) return "";
  if (market.venue === "kalshi") return String(market.ticker || "").trim();
  return String(market.slug || market.conditionId || "").trim();
}
