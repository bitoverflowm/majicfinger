/**
 * Related / similar-markets place: Markets Terminal summary card sheet
 * (same CrossVenueMarketSummaryCard as RelatedMarketStatsPane), not a Glide data sheet.
 */

import {
  CROSS_VENUE_SUMMARY_COLUMNS,
  crossVenueSummaryMarketFromParts,
  summaryRowFromMarket,
} from "@/components/dashboardComposer/crossVenueMarketSummaryData";
import { relatedStatsSeedFromPick } from "@/components/dashboardComposer/relatedMarketStatsSeed";
import { resolveSummaryForVenue } from "@/components/dashboardComposer/resolveCrossVenueSummary";

function summaryFromSeed(venue, seed) {
  if (!seed) return null;
  return crossVenueSummaryMarketFromParts({
    venue,
    ...(venue === "kalshi" ? { kalshiMeta: seed } : { polyPick: seed }),
  });
}

function slugPart(value) {
  const text = String(value || "")
    .trim()
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return text.slice(0, 48) || "market";
}

/**
 * @param {{
 *   venue: "kalshi" | "polymarket",
 *   pick: Record<string, unknown> | null | undefined,
 *   id?: string,
 *   integrationId?: string,
 * }} args
 * @returns {Promise<object | null>}
 */
export async function buildRelatedMarketSummarySheet({ venue, pick, id, integrationId }) {
  const seed = relatedStatsSeedFromPick(venue, pick);
  if (!seed) return null;

  let market = summaryFromSeed(venue, seed);
  try {
    const resolved = await resolveSummaryForVenue(venue, seed);
    if (resolved?.market) market = resolved.market;
  } catch {
    // Keep seed market when live resolve fails.
  }

  const row = summaryRowFromMarket(market);
  if (!row || !(market?.question || market?.ticker || market?.slug || market?.conditionId)) {
    return null;
  }

  const kalshiEventTicker = String(
    market.eventTicker || market.event_ticker || seed.eventTicker || seed.event_ticker || "",
  )
    .trim()
    .toUpperCase();
  const kalshiSeriesTicker = String(
    market.seriesTicker || market.series_ticker || seed.seriesTicker || seed.series_ticker || "",
  )
    .trim()
    .toUpperCase();

  const sheetId =
    id ||
    `run-related-summary-${venue}-${slugPart(
      venue === "kalshi" ? market.ticker || market.question : market.conditionId || market.slug || market.question,
    )}`;

  const primarySide =
    venue === "polymarket"
      ? String(market.firstOutcome || market.outcomes?.[0] || "").trim()
      : "";

  return {
    id: sheetId,
    title:
      venue === "kalshi"
        ? `Kalshi · ${market.question || market.ticker}`
        : `Polymarket · ${market.question || market.slug}`,
    columns: CROSS_VENUE_SUMMARY_COLUMNS,
    rows: [row],
    rowCount: 1,
    keepAllRows: true,
    span: "half",
    presentation: "market-card",
    table: "market-summary",
    ...(integrationId ? { integrationId } : {}),
    ...(venue === "polymarket" && primarySide
      ? {
          enrichment: {
            operation: "relatedMarketSummary",
            detail: {
              summaryVenue: "polymarket",
              phase: "summary",
              polyOutcome: primarySide,
              ...(market.conditionId ? { conditionId: market.conditionId } : {}),
            },
          },
        }
      : {}),
    pull: {
      chartView: "market-summary",
      venue,
      ticker: venue === "kalshi" ? market.ticker : market.slug || market.conditionId,
      table: "market-summary",
      ...(venue === "kalshi"
        ? {
            ...(kalshiEventTicker ? { eventTicker: kalshiEventTicker } : {}),
            ...(kalshiSeriesTicker ? { seriesTicker: kalshiSeriesTicker } : {}),
          }
        : {
            ...(market.conditionId ? { conditionId: market.conditionId } : {}),
            ...(market.slug ? { slug: market.slug } : {}),
            ...(seed.entityId || market.entityId
              ? { entityId: String(seed.entityId || market.entityId) }
              : {}),
            ...(String(market.eventId || seed.eventId || "").trim()
              ? { eventId: String(market.eventId || seed.eventId).trim() }
              : {}),
            // Persist primary side on pull so sanitize keeps it even if enrichment is trimmed.
            ...(primarySide ? { outcome: primarySide, quoteOutcome: primarySide } : {}),
          }),
    },
    summary: `${venue === "kalshi" ? "Kalshi" : "Polymarket"} · market summary · related`,
  };
}
