import { sheetMarketSubject } from "@/components/dashboardComposer/sheetMarketLookup";

/**
 * Resolve a Related-markets seed from a dashboard canvas sheet block.
 * Uses pull + enrichment.detail + column subject; does not invent parent ids.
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

  const slug = String(
    subject.slug ||
      (venue === "polymarket" && !String(pull.ticker || "").startsWith("0x") ? pull.ticker : "") ||
      detail.slug ||
      "",
  ).trim();
  const conditionId = String(
    subject.conditionId || pull.conditionId || pull.condition_id || detail.conditionId || "",
  ).trim();
  const polymarketId = String(
    pull.entityId ||
      pull.marketId ||
      detail.entityId ||
      detail.marketId ||
      (/^\d+$/.test(String(pull.ticker || "")) ? pull.ticker : ""),
  ).trim();
  const eventId = String(pull.eventId || pull.event_id || detail.eventId || "").trim();
  const token = String(subject.token || "").trim();

  if (venue === "kalshi" && !(kalshiTicker || eventTicker || seriesTicker)) return null;
  if (venue === "polymarket" && !(slug || conditionId || polymarketId || token || eventId)) return null;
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
  };
}

/**
 * Pick the best canvas block for a venue. Prefer the selected sheet when it matches.
 *
 * @param {{ selectedId?: string | null, blocks?: object[] | null }} canvas
 * @param {"kalshi" | "polymarket"} venue
 */
export function pickRelatedMarketsBlockForVenue(canvas, venue) {
  const wanted = String(venue || "").toLowerCase();
  const blocks = Array.isArray(canvas?.blocks) ? canvas.blocks : [];
  const selected = blocks.find((block) => block?.id && block.id === canvas?.selectedId) || null;
  if (selected) {
    const seed = relatedMarketSeedFromBlock(selected);
    if (seed?.venue === wanted) return selected;
  }
  // Prefer market-summary / market sheets from cross-venue place.
  const ranked = blocks
    .map((block) => {
      const seed = relatedMarketSeedFromBlock(block);
      if (!seed || seed.venue !== wanted) return null;
      const table = String(block?.table || block?.pull?.table || "").toLowerCase();
      const score =
        (table === "market-summary" ? 4 : 0) +
        (block?.presentation === "market-card" ? 2 : 0) +
        (block?.enrichment?.operation === "kalshiVsPolymarket" ? 1 : 0);
      return { block, score };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score);
  return ranked[0]?.block || null;
}

/**
 * @param {{ selectedId?: string | null, blocks?: object[] | null }} canvas
 */
export function pickRelatedMarketsBlock(canvas) {
  const blocks = Array.isArray(canvas?.blocks) ? canvas.blocks : [];
  const selected = blocks.find((block) => block?.id && block.id === canvas?.selectedId);
  if (selected && relatedMarketSeedFromBlock(selected)) return selected;
  return (
    pickRelatedMarketsBlockForVenue(canvas, "kalshi") ||
    pickRelatedMarketsBlockForVenue(canvas, "polymarket") ||
    selected ||
    null
  );
}
