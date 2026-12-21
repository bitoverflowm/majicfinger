import { sheetMarketSubject } from "@/components/dashboardComposer/sheetMarketLookup";
import { isCredibleGammaSlug, isGammaEventId, isGammaMarketId } from "@/lib/relatedMarkets/polymarketRelated";
import { collapseSeedsByIdentity, relatedMarketSeedKey } from "@/lib/relatedMarkets/seedIdentity";

export { relatedMarketSeedKey } from "@/lib/relatedMarkets/seedIdentity";

/**
 * Resolve a Related-markets seed from a dashboard canvas sheet block.
 * Uses pull + enrichment.detail + column subject; does not invent parent ids.
 * How the market was placed (match flow, integration, war room, etc.) does not matter.
 *
 * @param {object | null | undefined} block
 * @returns {{
 *   venue: "kalshi" | "polymarket" | "",
 *   kalshiTicker: string,
 *   eventTicker: string,
 *   seriesTicker: string,
 *   polymarketId: string,
 *   slug: string,
 *   conditionId: string,
 *   eventId: string,
 *   token: string,
 *   title: string,
 *   blockId: string,
 * } | null}
 */
export function relatedMarketSeedFromBlock(block) {
  if (!block || typeof block !== "object") return null;
  const subject = sheetMarketSubject(block);
  const pull = block.pull && typeof block.pull === "object" ? block.pull : {};
  const detail =
    block.enrichment?.detail && typeof block.enrichment.detail === "object"
      ? block.enrichment.detail
      : {};
  const venueHint = String(pull.venue || detail.summaryVenue || detail.matchVenue || detail.sourceVenue || "")
    .trim()
    .toLowerCase();

  let venue = subject.family || "";
  if (!venue) {
    if (venueHint.includes("kalshi")) venue = "kalshi";
    else if (venueHint.includes("polymarket") || venueHint.includes("poly")) venue = "polymarket";
  }

  const kalshiTicker = String(
    subject.ticker ||
      (venue === "kalshi" ? pull.ticker : "") ||
      (venue === "kalshi" ? detail.ticker : "") ||
      "",
  )
    .trim()
    .toUpperCase();
  const eventTicker = String(
    subject.eventTicker || pull.eventTicker || pull.event_ticker || detail.eventTicker || "",
  )
    .trim()
    .toUpperCase();
  const seriesTicker = String(
    subject.seriesTicker || pull.seriesTicker || pull.series_ticker || detail.seriesTicker || "",
  )
    .trim()
    .toUpperCase();

  const rawSlugCandidates = [
    pull.slug,
    detail.slug,
    subject.slug,
    venue === "polymarket" && !String(pull.ticker || "").startsWith("0x") ? pull.ticker : "",
  ];
  const slug =
    rawSlugCandidates.map((value) => String(value || "").trim()).find((value) => isCredibleGammaSlug(value)) ||
    "";
  const conditionId = String(
    subject.conditionId || pull.conditionId || pull.condition_id || detail.conditionId || "",
  ).trim();
  const rawMarketId = String(
    pull.entityId ||
      pull.marketId ||
      detail.entityId ||
      detail.marketId ||
      (/^\d+$/.test(String(pull.ticker || "")) ? pull.ticker : ""),
  ).trim();
  const polymarketId = isGammaMarketId(rawMarketId) ? rawMarketId : "";
  const rawEventId = String(pull.eventId || pull.event_id || detail.eventId || "").trim();
  const eventId = isGammaEventId(rawEventId) ? rawEventId : "";
  const token = String(subject.token || "").trim();

  // Market-level identity only — event/series parent sheets are not tab markets.
  if (venue === "kalshi" && !kalshiTicker) return null;
  if (venue === "polymarket" && !(slug || conditionId || polymarketId || token)) return null;
  if (!venue) return null;

  return {
    venue,
    kalshiTicker,
    eventTicker,
    seriesTicker,
    polymarketId,
    slug,
    conditionId,
    eventId,
    token,
    title: String(pull.marketTitle || block.title || detail.title || "").trim(),
    blockId: String(block.id || "").trim(),
  };
}

function seedRank(block, seed) {
  const table = String(block?.table || block?.pull?.table || "").toLowerCase();
  return (
    (table === "market-summary" ? 4 : 0) +
    (block?.presentation === "market-card" ? 2 : 0) +
    (seed?.title ? 1 : 0)
  );
}

/**
 * Every distinct Kalshi/Polymarket market visible on the current canvas tab.
 * Dedupes by market identity (not by block), so a summary card + trades sheet
 * for the same contract yield one seed. Prefers market-summary/card metadata.
 *
 * @param {{ blocks?: object[] | null, selectedId?: string | null }} canvas
 * @returns {Array<ReturnType<typeof relatedMarketSeedFromBlock>>}
 */
export function listVisibleRelatedMarketSeeds(canvas) {
  const blocks = Array.isArray(canvas?.blocks) ? canvas.blocks : [];
  const ranked = [];

  for (const block of blocks) {
    const seed = relatedMarketSeedFromBlock(block);
    if (!seed) continue;
    if (!relatedMarketSeedKey(seed)) continue;
    const rank = seedRank(block, seed) + (block?.id && block.id === canvas?.selectedId ? 0.5 : 0);
    ranked.push({ seed, rank });
  }

  return collapseSeedsByIdentity(ranked);
}

/**
 * @deprecated Prefer listVisibleRelatedMarketSeeds — one-seed-per-venue is no longer used.
 * @param {{ selectedId?: string | null, blocks?: object[] | null }} canvas
 * @param {"kalshi" | "polymarket"} venue
 */
export function pickRelatedMarketsBlockForVenue(canvas, venue) {
  const wanted = String(venue || "").toLowerCase();
  const seeds = listVisibleRelatedMarketSeeds(canvas).filter((seed) => seed.venue === wanted);
  if (!seeds.length) return null;
  const selected = (Array.isArray(canvas?.blocks) ? canvas.blocks : []).find(
    (block) => block?.id && block.id === canvas?.selectedId,
  );
  if (selected) {
    const seed = relatedMarketSeedFromBlock(selected);
    if (seed?.venue === wanted) return selected;
  }
  const wantId = seeds[0]?.blockId;
  return (Array.isArray(canvas?.blocks) ? canvas.blocks : []).find((block) => block?.id === wantId) || null;
}

/**
 * @param {{ selectedId?: string | null, blocks?: object[] | null }} canvas
 */
export function pickRelatedMarketsBlock(canvas) {
  const seeds = listVisibleRelatedMarketSeeds(canvas);
  if (!seeds.length) return null;
  const wantId = seeds[0].blockId;
  return (Array.isArray(canvas?.blocks) ? canvas.blocks : []).find((block) => block?.id === wantId) || null;
}
