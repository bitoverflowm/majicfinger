/**
 * Fast-track Place → blank dashboard canvas (Glide sheets + charts), same path as
 * enrich join-cross-venue → place_sheets. Does not open the legacy compare board.
 */

import { rememberTradeSheet } from "@/components/dashboardComposer/fullTradeSheet";
import {
  KALSHI_LIVE_MARKET_JOINS,
  loadKalshiLiveMarketJoin,
} from "@/components/dashboardComposer/integrationBuildCatalog";
import { createRunReporter } from "@/components/dashboardComposer/integrationRunFeed";
import { stampRunSheets } from "@/components/dashboardComposer/integrationProvenance";
import { claimSheetId, displayMatrix, recordsFromRows } from "@/components/dashboardComposer/integrationRunSheets";
import {
  CROSS_VENUE_RECENT_LIVE_CAP,
  backfillCrossVenueTrades,
  pullCrossVenueRecentTrades,
  resolveCrossVenueTradeMarkets,
  wantsCrossVenueTrades,
} from "@/components/dashboardComposer/crossVenueTradesPull";
import { RECIPE_TRADE_ROW_LIMIT } from "@/lib/dataLake/recipeLakeAccess";
import {
  ensurePolymarketMarketPick,
  loadPolymarketLiveJoin,
  polymarketLiveMarketJoins,
} from "@/components/dashboardComposer/polymarketLiveBuild";
import { createRunSheetStage } from "@/components/dashboardComposer/runSheetStage";
import { lifePull } from "@/lib/markets/marketLife";
import { crossVenueJoinSheetTitle } from "@/lib/predictionMarkets/compareResolutionRules";
import { chartSpecsForSheet } from "@/lib/visualizations/sheetCharts";
import {
  CROSS_VENUE_SUMMARY_COLUMNS,
  crossVenueSummaryMarketFromParts,
  summaryRowFromMarket,
} from "@/components/dashboardComposer/crossVenueMarketSummaryData";
import { crossVenueSideMappingFromSelectionOrder } from "@/components/dashboardComposer/crossVenueSideMapping";
import {
  alignPolymarketSummaryToPrimary,
  outcomeIndexForPrimaryLabel,
  outcomeLabelsMatch,
  pickConcreteOutcomeLabel,
} from "@/components/dashboardComposer/crossVenueOutcomeAlign";
import { resolvePolymarketMarket } from "@/components/dashboardComposer/recipes/polymarketTradeHistorySource";
import { fetchKalshiLiveMarket } from "@/lib/kalshiLive/fetchKalshiLiveMarket";
import { isUntitledDashboardName, tabIdFromPage } from "@/lib/workspaceDashboardDocument";
import {
  ensureWorkspaceCanvasPage,
  resolveKalshiVsPolymarketPlacePageId,
  takeKalshiVsPolymarketDuplicateRerun,
} from "@/lib/kalshiVsPolymarketDuplicateRerun";

const PREVIEW_ROWS = 50;
/** Cap heavy non-trade joins so Place stays interactive (token history was hanging 5+ minutes). */
const PLACE_SHEET_CAP = 400;
/** First paint: recent window, then lifetime backfill up to the recipe row limit. */
const PLACE_TRADE_RECENT = Math.min(CROSS_VENUE_RECENT_LIVE_CAP, 500);
const PLACE_TRADE_LIFETIME_CAP = RECIPE_TRADE_ROW_LIMIT;
/** Trade-line charts should see the full Place tape, not a 200-row recent probe. */
const CHART_PROBE_ROWS = PLACE_TRADE_LIFETIME_CAP;
const HEAVY_POLY_JOINS = new Set(["getTokenPriceHistory", "getBatchPricesHistory", "getTradesByMarket"]);

/** Wide 2-col Place layout: charts above taller trade sheets, healthy canvas margins. */
const PLACE_LAYOUT = {
  halfW: 720,
  halfH: 520,
  fullH: 440,
  gap: 28,
  x0: 56,
  chartsFirst: true,
};

const POLY_TRADE_COLUMN_ORDER = [
  "observed_at",
  "timestamp",
  "outcome",
  "side",
  "price",
  "size",
  "proxy_wallet",
  "name",
  "pseudonym",
  "transaction_hash",
  "outcome_index",
  "token_id",
  "title",
  "market_title",
  "slug",
  "market_slug",
  "event_slug",
  "condition_id",
  "market_id",
];

const KALSHI_TRADE_COLUMN_ORDER = [
  "created_time",
  "yes_price_dollars",
  "no_price_dollars",
  "count_fp",
  "taker_outcome_side",
  "taker_book_side",
  "taker_side",
  "is_block_trade",
  "trade_id",
  "ticker",
];

function orderTradeColumns(columns, venue) {
  const list = Array.isArray(columns) ? columns.slice() : [];
  if (!list.length) return list;
  const prefer = venue === "kalshi" ? KALSHI_TRADE_COLUMN_ORDER : POLY_TRADE_COLUMN_ORDER;
  const rank = new Map(prefer.map((id, index) => [id, index]));
  return list.sort((a, b) => {
    const ai = rank.has(a?.id) ? rank.get(a.id) : prefer.length + 1;
    const bi = rank.has(b?.id) ? rank.get(b.id) : prefer.length + 1;
    return ai - bi;
  });
}

function slugPart(value) {
  return String(value || "market")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48) || "market";
}

function joinTitle(venue, id) {
  if (venue === "kalshi") {
    return KALSHI_LIVE_MARKET_JOINS.find((row) => row.id === id)?.title || id;
  }
  return polymarketLiveMarketJoins().find((row) => row.id === id)?.title || id;
}

function polyPickFromSeed(seed) {
  if (!seed || typeof seed !== "object") return null;
  if (seed.pick && typeof seed.pick === "object") return seed.pick;
  const conditionId = String(seed.conditionId || seed.condition_id || seed.venueMarketId || "").trim();
  const slug = String(seed.slug || "").trim();
  const tokenIds = Array.isArray(seed.tokenIds)
    ? seed.tokenIds.map(String)
    : Array.isArray(seed.clobTokenIds)
      ? seed.clobTokenIds.map(String)
      : [];
  if (!conditionId && !slug && !tokenIds.length) return null;
  return {
    id: `market:${conditionId || slug || tokenIds[0] || ""}`,
    kind: "market",
    entityId: String(seed.id || seed.entityId || "").trim(),
    slug,
    title: String(seed.title || seed.question || slug || "").trim(),
    label: String(seed.title || seed.question || slug || "").trim().slice(0, 80),
    conditionId,
    tokenIds,
    outcomes: Array.isArray(seed.outcomes) ? seed.outcomes.map(String) : [],
    openTime: seed.openTime || seed.open_time || seed.startDate,
    closeTime: seed.closeTime || seed.close_time || seed.endDate || seed.endAt,
    closed: Boolean(seed.closed),
  };
}

/**
 * @param {{
 *   canvas: object,
 *   sourceVenue: "kalshi" | "polymarket",
 *   seed: Record<string, unknown> | null,
 *   match: Record<string, unknown> | null,
 *   joinIds: Iterable<string> | Set<string>,
 *   polyOutcome?: { tokenId?: string, outcome?: string } | null,
 *   accountId?: string,
 *   close?: () => void,
 * }} args
 */
export async function placeKalshiVsPolymarketFastTrack({
  canvas,
  sourceVenue,
  seed,
  match,
  joinIds,
  polyOutcome = null,
  accountId = "",
  close,
} = {}) {
  if (!canvas?.revealRunSheets || !match || !seed || !sourceVenue) return;

  // Capture before dialog close / early returns can clear the Duplicate → Rerun handoff.
  const duplicateRerun = takeKalshiVsPolymarketDuplicateRerun();

  // Selection click order → deterministic left/right placement.
  // `sourceVenue` is the first clicked venue in the fast-track modal.
  const sideMapping = crossVenueSideMappingFromSelectionOrder({
    selectionOrder: [sourceVenue, sourceVenue === "kalshi" ? "polymarket" : "kalshi"],
    exchangeMetaByVenue: {
      kalshi: { venue: "kalshi", summaryChildId: "summary-kalshi", tradesChildId: "kalshi-trades" },
      polymarket: {
        venue: "polymarket",
        summaryChildId: "summary-poly",
        tradesChildId: "polymarket-trades",
      },
    },
  });
  const leftVenue = sideMapping.leftVenue;
  const rightVenue = sideMapping.rightVenue;
  const venueOrder = [leftVenue, rightVenue];

  const PLACE_TRADE_JOIN_IDS = new Set(["trades", "getTradesByMarket"]);
  const ids = joinIds instanceof Set ? [...joinIds] : Array.isArray(joinIds) ? [...joinIds] : [];
  // Match Place UI: only trades / trade history are live; drop Coming-soon joins.
  const joinSet = new Set(
    ids.map((id) => String(id || "").trim()).filter((id) => PLACE_TRADE_JOIN_IDS.has(id)),
  );
  // Duplicate → Rerun (and any trade selection) always pulls both venue trade tapes.
  if (joinSet.size || duplicateRerun) {
    joinSet.add("trades");
    joinSet.add("getTradesByMarket");
  }
  if (!joinSet.size) return;

  const reporter = createRunReporter((feed) => canvas?.reportRun?.(feed));
  // Pin the canvas page for the whole Place. Duplicate → Rerun arms targetTabId on the
  // blank copy tab; without that pin, a mid-pull active-tab change (or viewing flip)
  // makes revealRunSheets write elsewhere and leaves the copy tab empty.
  const pinnedTabId = String(duplicateRerun?.targetTabId || "").trim();
  const pageId = resolveKalshiVsPolymarketPlacePageId(duplicateRerun, canvas);
  const occupied = new Set(
    ((canvas?.blocksByPage || {})[pageId] || []).map((block) => block?.id).filter(Boolean),
  );
  const claimed = new Map();
  const claim = (raw) => claimSheetId(raw, occupied, claimed);

  const stage = createRunSheetStage({
    reveal: (list, extra) =>
      canvas?.revealRunSheets?.(list, {
        ...extra,
        layout: PLACE_LAYOUT,
        // Same progressive path as a normal Place: write + spotlight on the live tab.
        followPage: true,
        ...(pageId ? { pageId } : {}),
      }),
    opensChart: (sheet) =>
      chartSpecsForSheet({
        ...sheet,
        type: "sheet",
        records: recordsFromRows(sheet.columns, (sheet.rows || []).slice(0, CHART_PROBE_ROWS)),
      }).length > 0,
  });

  let selectedPolyTokenId = String(polyOutcome?.tokenId || "").trim();
  let selectedPolyOutcome = String(polyOutcome?.outcome || "").trim();

  const tradeJoins = wantsCrossVenueTrades(joinSet);
  const otherIds = [...joinSet].filter((id) => id !== "trades" && id !== "getTradesByMarket");

  canvas?.armReplay?.(() =>
    placeKalshiVsPolymarketFastTrack({
      canvas,
      sourceVenue,
      seed,
      match,
      joinIds: joinSet,
      polyOutcome,
      accountId,
      close: null,
    }),
  );

  reporter.plan(
    [
      { id: "pair", name: "resolve_pair", status: "pending" },
      { id: "pull", name: "pull_joins", status: "pending" },
      { id: "place", name: "place_sheets", status: "pending", args: { charts: "trade-line", layout: "charts-first-half" } },
    ],
    {
      title: "Kalshi vs Polymarket",
      runningLabel: "Pulling cross-venue sheets",
      doneLabel: "Sheets on the canvas",
      failLabel: "Place failed",
      readyDetail:
        "Side-by-side Markets Terminal summary cards, lifetime trades (Poly history+WS, Kalshi poll-append), trade-line charts above Glide tapes, live mode on.",
    },
  );
  close?.();
  // After dialog close + Duplicate tab switch: wait until the provider views the Place
  // page so each stage.put paints on-screen (not a blank tab that dumps at the end).
  if (pageId) {
    await ensureWorkspaceCanvasPage(canvas, pageId, { realtimeLeave: "keep" });
  }

  reporter.start("pair");
  const { polyPick: resolvedPoly, kalshiMeta } = resolveCrossVenueTradeMarkets({
    sourceVenue,
    seed: sourceVenue === "polymarket" ? { ...seed, ...polyPickFromSeed(seed) } : seed,
    match,
  });
  let polyPick = resolvedPoly;
  if (polyPick) {
    try {
      polyPick = await ensurePolymarketMarketPick(polyPick);
    } catch {
      /* keep unresolved pick */
    }
    // Gamma resolve: volume + teams (city↔nickname) + tokens/outcomes for primary align.
    const needsGamma =
      Boolean(polyPick.conditionId) &&
      (!(Number(polyPick.volume) > 0 || Number(polyPick.volumeNum) > 0) ||
        !Array.isArray(polyPick.teams) ||
        !polyPick.teams.length ||
        !Array.isArray(polyPick.tokenIds) ||
        !polyPick.tokenIds.length ||
        !Array.isArray(polyPick.outcomes) ||
        !polyPick.outcomes.length);
    if (needsGamma) {
      try {
        const resolved = await resolvePolymarketMarket(polyPick.conditionId);
        if (resolved?.volume != null) {
          polyPick = { ...polyPick, volume: resolved.volume, volumeNum: resolved.volume };
        }
        if (resolved?.openMs && !polyPick.openMs) polyPick = { ...polyPick, openMs: resolved.openMs };
        if (resolved?.tokenIds?.length && !polyPick.tokenIds?.length) {
          polyPick = { ...polyPick, tokenIds: resolved.tokenIds };
        }
        if (resolved?.outcomes?.length && !polyPick.outcomes?.length) {
          polyPick = { ...polyPick, outcomes: resolved.outcomes };
        }
        if (resolved?.teams?.length && !(Array.isArray(polyPick.teams) && polyPick.teams.length)) {
          polyPick = { ...polyPick, teams: resolved.teams };
        }
      } catch {
        /* Gamma enrich optional — align may stay ambiguous without teams */
      }
    }
  }

  const alignPrimaryLabel = pickConcreteOutcomeLabel(
    selectedPolyOutcome,
    seed?.yesSubtitle,
    seed?.yes_sub_title,
    // Kalshi contract titles are often "Miami wins" — never use Poly matchup titles here.
    sourceVenue === "kalshi" ? seed?.title : "",
    kalshiMeta?.yesSubtitle,
    kalshiMeta?.yes_sub_title,
    kalshiMeta?.title,
    match?.yesSubtitle,
    match?.yes_sub_title,
    match?.venue === "kalshi" ? match?.title : "",
  );

  // Prefer Match outcome token / Kalshi YES label (city↔nickname via teams); never
  // silently fall back to Gamma outcomes[0] when a concrete primary label is known.
  if (polyPick) {
    const outcomes = Array.isArray(polyPick.outcomes) ? polyPick.outcomes.map(String) : [];
    const tokens = Array.isArray(polyPick.tokenIds) ? polyPick.tokenIds.map(String) : [];
    const teams = Array.isArray(polyPick.teams) ? polyPick.teams : [];
    if (selectedPolyTokenId) {
      const byToken = tokens.findIndex((token) => token === selectedPolyTokenId);
      if (byToken >= 0 && outcomes[byToken]) selectedPolyOutcome = outcomes[byToken];
    } else {
      let idx = alignPrimaryLabel
        ? outcomeIndexForPrimaryLabel(outcomes, alignPrimaryLabel, teams)
        : -1;
      if (idx < 0 && alignPrimaryLabel) {
        idx = outcomes.findIndex((label) => outcomeLabelsMatch(label, alignPrimaryLabel));
      }
      if (idx < 0) idx = outcomes.findIndex((label) => /^yes$/i.test(String(label || "").trim()));
      // Only default to first token when we have no concrete primary to honor.
      if (idx < 0 && tokens.length && !alignPrimaryLabel) idx = 0;
      if (idx >= 0 && tokens[idx]) {
        selectedPolyTokenId = tokens[idx];
        selectedPolyOutcome = outcomes[idx] || alignPrimaryLabel || "Yes";
      } else if (idx >= 0 && outcomes[idx]) {
        selectedPolyOutcome = outcomes[idx];
      }
    }
  }

  const enrichDetail = {
    sourceVenue,
    matchVenue: match.venue,
    ticker: match.ticker || seed.ticker || null,
    conditionId: match.conditionId || seed.conditionId || null,
    slug: match.slug || seed.slug || null,
    path: "fast-track",
    ...(selectedPolyTokenId ? { polyTokenId: selectedPolyTokenId } : {}),
    ...(selectedPolyOutcome ? { polyOutcome: selectedPolyOutcome } : {}),
  };
  if (!polyPick && !kalshiMeta?.ticker) {
    reporter.fail("pair", "Need a Polymarket market and a Kalshi ticker to place.");
    return;
  }
  reporter.succeed("pair", {
    result: [kalshiMeta?.ticker, polyPick?.title || polyPick?.slug || polyPick?.conditionId]
      .filter(Boolean)
      .join(" · "),
  });

  reporter.start("pull");
  const childPlan = [
    {
      id: sideMapping.left.summaryChildId,
      name: `${sideMapping.left.venue === "kalshi" ? "Kalshi" : "Polymarket"} summary card`,
      status: "pending",
      parallel: false,
    },
    {
      id: sideMapping.right.summaryChildId,
      name: `${sideMapping.right.venue === "kalshi" ? "Kalshi" : "Polymarket"} summary card`,
      status: "pending",
      parallel: false,
    },
  ];
  if (tradeJoins) {
    childPlan.push(
      {
        id: sideMapping.left.tradesChildId,
        name: `${sideMapping.left.venue === "kalshi" ? "Kalshi" : "Polymarket"} Trades`,
        status: "pending",
        parallel: false,
      },
      {
        id: sideMapping.right.tradesChildId,
        name: `${sideMapping.right.venue === "kalshi" ? "Kalshi" : "Polymarket"} Trades`,
        status: "pending",
        parallel: false,
      },
    );
  }
  for (const id of otherIds) {
    const polyChild = {
      id: `poly-${id}`,
      name: `Polymarket · ${joinTitle("polymarket", id.startsWith("get") ? id : id === "orderbook" ? "getOrderbooks" : "getTokenPriceHistory")}`,
      status: "pending",
      parallel: false,
    };
    const kalshiChild = {
      id: `kalshi-${id}`,
      name: `Kalshi · ${joinTitle("kalshi", id.startsWith("get") ? (id.includes("Order") ? "orderbook" : "candlesticks") : id)}`,
      status: "pending",
      parallel: false,
    };
    const leftIsPolymarket = leftVenue === "polymarket";
    childPlan.push(leftIsPolymarket ? polyChild : kalshiChild);
    childPlan.push(leftIsPolymarket ? kalshiChild : polyChild);
  }
  reporter.setChildren("pull", childPlan);

  let sheetCount = 0;
  const patch = (childId, patchBody) => reporter.patchChild("pull", childId, patchBody);

  const stageSheet = async (sheet) => {
    const stamped = stampRunSheets([sheet], { integrationId: sheet.integrationId })[0];
    await stage.put(stamped);
    sheetCount += 1;
  };

  const withPolyPrimaryAlign = (market) => {
    if (!market || market.venue !== "polymarket") return market;
    const label = selectedPolyOutcome || alignPrimaryLabel;
    return alignPolymarketSummaryToPrimary(market, label).market;
  };

  /** Enrich Place summary with Markets Terminal resolve (bid/ask, vols, open/close). */
  const enrichSummaryParts = async (venue) => {
    if (venue === "polymarket" && polyPick) {
      const conditionId = String(polyPick.conditionId || "").trim();
      if (!conditionId) {
        return withPolyPrimaryAlign(
          crossVenueSummaryMarketFromParts({ venue, seed, match, polyPick, kalshiMeta }),
        );
      }
      try {
        const resolved = await resolvePolymarketMarket(conditionId);
        return withPolyPrimaryAlign(
          crossVenueSummaryMarketFromParts({
            venue: "polymarket",
            polyPick: {
              ...polyPick,
              ...resolved,
              title: resolved.title || polyPick.title,
              eventTitle: resolved.subtitle || polyPick.eventTitle,
              imageUrl: resolved.icon || polyPick.imageUrl,
            },
          }),
        );
      } catch {
        return withPolyPrimaryAlign(
          crossVenueSummaryMarketFromParts({ venue, seed, match, polyPick, kalshiMeta }),
        );
      }
    }
    if (venue === "kalshi" && kalshiMeta?.ticker) {
      try {
        const raw = await fetchKalshiLiveMarket({ marketTicker: kalshiMeta.ticker });
        const summary = crossVenueSummaryMarketFromParts({
          venue: "kalshi",
          kalshiMeta: {
            ...kalshiMeta,
            ...raw,
            ticker: kalshiMeta.ticker,
            title: kalshiMeta.title || raw.title || raw.yes_sub_title || kalshiMeta.ticker,
            eventTitle: kalshiMeta.eventTitle || seed?.eventTitle || raw.event_title,
            yes_sub_title:
              seed?.yesSubtitle ||
              seed?.yes_sub_title ||
              kalshiMeta.yesSubtitle ||
              kalshiMeta.yes_sub_title ||
              raw.yes_sub_title,
            no_sub_title:
              seed?.noSubtitle ||
              seed?.no_sub_title ||
              kalshiMeta.noSubtitle ||
              kalshiMeta.no_sub_title ||
              raw.no_sub_title,
            yesSubtitle:
              seed?.yesSubtitle ||
              seed?.yes_sub_title ||
              kalshiMeta.yesSubtitle ||
              raw.yes_sub_title,
            noSubtitle:
              seed?.noSubtitle || seed?.no_sub_title || kalshiMeta.noSubtitle || raw.no_sub_title,
            imageUrl: seed?.imageUrl || seed?.icon || raw.image_url,
          },
        });
        return {
          ...summary,
          eventTicker: String(raw.event_ticker || kalshiMeta.eventTicker || "").trim().toUpperCase(),
          seriesTicker: String(raw.series_ticker || kalshiMeta.seriesTicker || "").trim().toUpperCase(),
        };
      } catch {
        return crossVenueSummaryMarketFromParts({ venue, seed, match, polyPick, kalshiMeta });
      }
    }
    return venue === "polymarket"
      ? withPolyPrimaryAlign(crossVenueSummaryMarketFromParts({ venue, seed, match, polyPick, kalshiMeta }))
      : crossVenueSummaryMarketFromParts({ venue, seed, match, polyPick, kalshiMeta });
  };

  /** Markets Terminal–style summary cards first (side-by-side half sheets). */
  const stageSummaryCard = async (venue) => {
    const childId = venue === "kalshi" ? "summary-kalshi" : "summary-poly";
    patch(childId, { status: "running", result: "Loading market summary" });
    const market = await enrichSummaryParts(venue);
    const row = summaryRowFromMarket(market);
    if (!row || !(market.question || market.ticker || market.slug || market.conditionId)) {
      patch(childId, { status: "error", result: venue === "kalshi" ? "No Kalshi market" : "No Polymarket market" });
      return;
    }
    patch(childId, { status: "running", result: "Placing summary card" });
    const slugBase = slugPart(
      venue === "kalshi" ? market.ticker || market.question : market.conditionId || market.slug || market.question,
    );
    const id = claim(`run-xvenue-summary-${venue}-${slugBase}`);
    const kalshiEventTicker = String(
      market.eventTicker || market.event_ticker || kalshiMeta?.eventTicker || kalshiMeta?.event_ticker || "",
    )
      .trim()
      .toUpperCase();
    const kalshiSeriesTicker = String(
      market.seriesTicker || market.series_ticker || kalshiMeta?.seriesTicker || kalshiMeta?.series_ticker || "",
    )
      .trim()
      .toUpperCase();
    await stageSheet({
      id,
      title: venue === "kalshi" ? `Kalshi · ${market.question || market.ticker}` : `Polymarket · ${market.question || market.slug}`,
      columns: CROSS_VENUE_SUMMARY_COLUMNS,
      rows: [row],
      rowCount: 1,
      keepAllRows: true,
      span: "half",
      presentation: "market-card",
      table: "market-summary",
      integrationId: venue === "kalshi" ? "kalshiLive" : "polymarket",
      enrichment: {
        operation: "kalshiVsPolymarket",
        detail: {
          ...enrichDetail,
          summaryVenue: venue,
          phase: "summary",
          ...(venue === "polymarket" && market.firstOutcome
            ? { polyOutcome: String(market.firstOutcome).trim() }
            : {}),
        },
      },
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
              ...(polyPick?.entityId || market.entityId
                ? { entityId: String(polyPick?.entityId || market.entityId) }
                : {}),
              // Saved Gamma parent event id — Related markets prefers this over slug lookup.
              ...(String(market.eventId || polyPick?.eventId || "").trim()
                ? { eventId: String(market.eventId || polyPick?.eventId).trim() }
                : {}),
              // Persist aligned primary so reload does not fall back to Gamma outcomes[0].
              ...(String(market.firstOutcome || selectedPolyOutcome || "").trim()
                ? {
                    outcome: String(market.firstOutcome || selectedPolyOutcome).trim(),
                    quoteOutcome: String(market.firstOutcome || selectedPolyOutcome).trim(),
                  }
                : {}),
            }),
      },
      summary: `${venue === "kalshi" ? "Kalshi" : "Polymarket"} · market summary · cross-venue`,
    });
    patch(childId, { status: "success", result: market.question || market.ticker || market.slug || "Card placed" });
  };

  for (const venue of venueOrder) {
    try {
      await stageSummaryCard(venue);
    } catch (err) {
      const childId = venue === "kalshi" ? "summary-kalshi" : "summary-poly";
      patch(childId, {
        status: "error",
        result:
          err instanceof Error
            ? err.message
            : venue === "kalshi"
              ? "Kalshi summary failed"
              : "Polymarket summary failed",
      });
    }
  }

  /** @type {Record<string, string>} */
  const stagedTradeIds = {};

  if (tradeJoins) {
    if (polyPick) patch("polymarket-trades", { status: "running", result: "Pulling recent trades" });
    else patch("polymarket-trades", { status: "error", result: "No Polymarket market" });
    if (kalshiMeta?.ticker) patch("kalshi-trades", { status: "pending", result: "Waiting" });
    else patch("kalshi-trades", { status: "error", result: "No Kalshi ticker" });

    const stageTradeSheet = async (item, phase) => {
      const childId = item.venue === "polymarket" ? "polymarket-trades" : "kalshi-trades";
      if (item.error && !item.rows.length) {
        patch(childId, { status: "error", result: item.error });
        return;
      }
      const label = item.label || "market";
      const slugBase = slugPart(
        item.venue === "kalshi" ? item.ticker || label : item.pick?.conditionId || item.pick?.slug || label,
      );
      const id = stagedTradeIds[item.venue] || claim(`run-xvenue-${item.table}-${slugBase}`);
      stagedTradeIds[item.venue] = id;
      const rows = item.rows || [];
      const columns = orderTradeColumns(item.columns || [], item.venue);
      if (rows.length > PREVIEW_ROWS) {
        rememberTradeSheet(id, label, columns, displayMatrix(columns, rows), PLACE_TRADE_LIFETIME_CAP, accountId);
      }
      // Subscribe WS to every outcome token so live rows can stamp Outcome; chart still filters via quoteOutcome.
      const polyTokens = (
        item.pick?.tokenIds ||
        polyPick?.tokenIds ||
        (selectedPolyTokenId ? [selectedPolyTokenId] : [])
      )
        .map(String)
        .filter(Boolean);
      const polyOutcomes = (
        Array.isArray(item.pick?.outcomes) && item.pick.outcomes.length
          ? item.pick.outcomes
          : Array.isArray(polyPick?.outcomes)
            ? polyPick.outcomes
            : []
      )
        .map((label) => {
          if (label != null && typeof label === "object" && !Array.isArray(label)) {
            const row = /** @type {Record<string, unknown>} */ (label);
            return String(row.title ?? row.name ?? row.outcome ?? row.label ?? "").trim();
          }
          const text = String(label ?? "").trim();
          return text === "[object Object]" ? "" : text;
        })
        .filter(Boolean);
      const conditionId = String(item.pick?.conditionId || polyPick?.conditionId || "").trim();
      await stageSheet({
        id,
        title: crossVenueJoinSheetTitle(item.venue, "Trades", label),
        columns,
        rows,
        rowCount: rows.length,
        keepAllRows: true,
        span: "half",
        // Rich chart mode: sibling trade-line charts land first (chartsFirst layout);
        // Glide tape stays available below for live-feed highlights.
        table: item.table,
        integrationId: item.integrationId,
        enrichment: {
          operation: "kalshiVsPolymarket",
          detail: {
            ...enrichDetail,
            tradeVenue: item.venue,
            phase,
            ...(conditionId ? { conditionId } : {}),
            historyMode: "lifetime",
            ...(polyOutcomes.length ? { outcomes: polyOutcomes } : {}),
          },
        },
        pull:
          item.venue === "polymarket"
            ? {
                ticker: item.pick?.slug || conditionId || item.pick?.conditionId,
                table: item.table,
                tokens: polyTokens,
                chartView: "trade-line",
                historyMode: "lifetime",
                ...(conditionId ? { conditionId } : {}),
                ...(polyOutcomes.length ? { outcomes: polyOutcomes } : {}),
                ...(selectedPolyTokenId ? { tokenId: selectedPolyTokenId } : {}),
                ...(selectedPolyOutcome ? { outcome: selectedPolyOutcome, quoteOutcome: selectedPolyOutcome } : {}),
                ...lifePull(item.pick || polyPick || {}),
                // After lifePull so realtime hydrate skips another full cursor walk.
                truncated: Boolean(item.truncated),
              }
            : {
                ticker: item.ticker,
                table: item.table,
                chartView: "trade-line",
                historyMode: "lifetime",
                ...lifePull(item.meta || match),
                truncated: Boolean(item.truncated),
              },
        summary: `${item.integrationId === "polymarket" ? "Polymarket Live" : "Kalshi Live"} · Trades · ${label} · cross-venue`,
      });
      patch(childId, {
        status: phase === "backfill" ? "running" : "success",
        result:
          phase === "backfill"
            ? `${rows.length.toLocaleString()} lifetime rows`
            : `${rows.length.toLocaleString()} recent rows${item.truncated ? " · loading lifetime…" : ""}`,
      });
    };

    // Never let a trade-pull failure abort Place after summaries — that left only
    // stats cards on Duplicate → Rerun and skipped Function sheet remap.
    try {
      const recent = await pullCrossVenueRecentTrades({
        polyPick,
        kalshiMeta,
        recentLimit: PLACE_TRADE_RECENT,
        venueOrder,
        onProgress: (text, childId) => patch(childId, { status: "running", result: text }),
      });

      for (const item of recent) {
        await stageTradeSheet(item, "recent");
      }

      // Full lifetime history (Poly Live±Historical / Kalshi Live±lake), then WS/poll merge on play.
      if (Object.keys(stagedTradeIds).length) {
        await backfillCrossVenueTrades({
          recent,
          polyPick,
          kalshiMeta,
          backfillLimit: PLACE_TRADE_LIFETIME_CAP,
          venueOrder,
          onProgress: (text, childId) => patch(childId, { status: "running", result: text }),
          onRows: async (venue, partial) => {
            await stageTradeSheet(
              {
                ...partial,
                venue,
                pick: venue === "polymarket" ? polyPick : undefined,
                ticker: venue === "kalshi" ? kalshiMeta?.ticker : undefined,
                meta: venue === "kalshi" ? kalshiMeta : undefined,
                table: partial.table || (venue === "kalshi" ? "trades" : "getTradesByMarket"),
                integrationId: partial.integrationId || (venue === "kalshi" ? "kalshiLive" : "polymarket"),
              },
              "backfill",
            );
          },
        });
        for (const venue of Object.keys(stagedTradeIds)) {
          const childId = venue === "polymarket" ? "polymarket-trades" : "kalshi-trades";
          patch(childId, { status: "success", result: "Lifetime trades ready" });
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Trade pull failed";
      patch("polymarket-trades", { status: "error", result: message });
      patch("kalshi-trades", { status: "error", result: message });
    }
  }

  /** Map poly join id ↔ kalshi join id for dual pulls. */
  const dualPairs = [];
  for (const id of otherIds) {
    if (id === "orderbook" || id === "getOrderbooks" || id === "getOrderBook") {
      dualPairs.push({ poly: id.startsWith("get") ? id : "getOrderbooks", kalshi: "orderbook", key: id });
    } else if (id === "candlesticks" || id === "getTokenPriceHistory" || id === "getBatchPricesHistory") {
      dualPairs.push({
        poly: id === "candlesticks" ? "getTokenPriceHistory" : id,
        kalshi: "candlesticks",
        key: id,
      });
    } else if (id.startsWith("get")) {
      dualPairs.push({ poly: id, kalshi: null, key: id });
    } else {
      dualPairs.push({ poly: null, kalshi: id, key: id });
    }
  }

  // De-dupe by venue+table so selecting both candlesticks and getTokenPriceHistory still pairs once.
  const seenDual = new Set();
  for (const pair of dualPairs) {
    const sig = `${pair.poly || ""}|${pair.kalshi || ""}`;
    if (seenDual.has(sig)) continue;
    seenDual.add(sig);

    const stagePolyPair = async () => {
      if (!pair.poly) return;
      if (!polyPick) {
        patch(`poly-${pair.key}`, { status: "error", result: "No Polymarket market" });
        return;
      }

      const childId = `poly-${pair.key}`;
      patch(childId, { status: "running", result: `Pulling ${joinTitle("polymarket", pair.poly)}` });
      try {
        const rowLimit = HEAVY_POLY_JOINS.has(pair.poly) ? Math.min(PLACE_SHEET_CAP, 200) : PLACE_SHEET_CAP;
        const result = await loadPolymarketLiveJoin(pair.poly, polyPick, { rowLimit, planLimit: rowLimit });
        const rows = result.rows || [];
        const label = polyPick.title || polyPick.slug || "Polymarket";
        const id = claim(
          `run-xvenue-${pair.poly}-${slugPart(polyPick.conditionId || polyPick.slug || label)}`,
        );
        if ((result.columns || []).length) {
          if (rows.length > PREVIEW_ROWS) {
            rememberTradeSheet(
              id,
              label,
              result.columns || [],
              displayMatrix(result.columns || [], rows),
              PLACE_SHEET_CAP,
              accountId,
            );
          }
          await stageSheet({
            id,
            title: crossVenueJoinSheetTitle("polymarket", joinTitle("polymarket", pair.poly), label),
            columns: result.columns || [],
            rows,
            rowCount: rows.length,
            keepAllRows: true,
            span: "half",
            table: pair.poly,
            integrationId: "polymarket",
            enrichment: { operation: "kalshiVsPolymarket", detail: enrichDetail },
            ...(result.query ? { query: result.query } : {}),
            pull: {
              ticker: polyPick.slug || polyPick.conditionId,
              table: pair.poly,
              tokens: polyPick.tokenIds || [],
              ...lifePull(polyPick),
            },
            summary: `Polymarket Live · ${joinTitle("polymarket", pair.poly)} · ${label} · cross-venue`,
          });
        }
        patch(childId, {
          status: "success",
          result: `${rows.length.toLocaleString()} rows`,
        });
      } catch (err) {
        patch(childId, {
          status: "error",
          result: err instanceof Error ? err.message : "Join failed",
        });
      }
    };

    const stageKalshiPair = async () => {
      if (!pair.kalshi) return;
      if (!kalshiMeta?.ticker) {
        patch(`kalshi-${pair.key}`, { status: "error", result: "No Kalshi ticker" });
        return;
      }

      const childId = `kalshi-${pair.key}`;
      patch(childId, { status: "running", result: `Pulling ${joinTitle("kalshi", pair.kalshi)}` });
      try {
        const result = await loadKalshiLiveMarketJoin(pair.kalshi, kalshiMeta.ticker, PLACE_SHEET_CAP, {});
        const rows = result.rows || [];
        const label = kalshiMeta.title || kalshiMeta.ticker;
        const id = claim(`run-xvenue-${pair.kalshi}-${slugPart(kalshiMeta.ticker)}`);
        if ((result.columns || []).length) {
          if (rows.length > PREVIEW_ROWS) {
            rememberTradeSheet(
              id,
              label,
              result.columns || [],
              displayMatrix(result.columns || [], rows),
              PLACE_SHEET_CAP,
              accountId,
            );
          }
          await stageSheet({
            id,
            title: crossVenueJoinSheetTitle("kalshi", joinTitle("kalshi", pair.kalshi), label),
            columns: result.columns || [],
            rows,
            rowCount: rows.length,
            keepAllRows: true,
            span: "half",
            table: pair.kalshi,
            integrationId: "kalshiLive",
            enrichment: { operation: "kalshiVsPolymarket", detail: enrichDetail },
            pull: {
              ticker: kalshiMeta.ticker,
              table: pair.kalshi,
              ...lifePull(kalshiMeta),
            },
            summary: `Kalshi Live · ${joinTitle("kalshi", pair.kalshi)} · ${label} · cross-venue`,
          });
        }
        patch(childId, {
          status: "success",
          result: `${rows.length.toLocaleString()} rows`,
        });
      } catch (err) {
        patch(childId, {
          status: "error",
          result: err instanceof Error ? err.message : "Join failed",
        });
      }
    };

    if (venueOrder[0] === "polymarket") {
      await stagePolyPair();
      await stageKalshiPair();
    } else {
      await stageKalshiPair();
      await stagePolyPair();
    }
  }

  const appendFunctionSheets = () => {
    if (!duplicateRerun?.sourceBlocks?.length) return;
    try {
      canvas?.appendCalculationSheetsFromDuplicateRerun?.(duplicateRerun.sourceBlocks, {
        extraPlaced: stage.sheets || [],
        ...(pageId ? { pageId } : {}),
      });
    } catch {
      /* optional handoff */
    }
  };

  if (!sheetCount) {
    reporter.fail("pull", "Nothing to place — joins returned empty sheets.");
    appendFunctionSheets();
    reporter.finish();
    return;
  }
  reporter.succeed("pull", {
    result: `${sheetCount.toLocaleString()} ${sheetCount === 1 ? "sheet" : "sheets"}`,
  });

  // Remap Function sheets as soon as pull finishes — do not wait on settle/charts.
  // Progressive Place can leave settle pending while trades are already visible.
  appendFunctionSheets();

  reporter.start("place");
  try {
    await stage.settle();
  } catch {
    /* charts optional — Function already remapped */
  }
  const placed = stage.sheets || [];
  canvas?.registerTables?.(
    placed.map((sheet) => ({
      id: sheet.id,
      title: sheet.title,
      kind: "query",
      columns: (sheet.columns || []).map((column) => ({
        id: column.id,
        title: column.title,
        type: column.type,
        ...(column.scale ? { scale: column.scale } : {}),
      })),
      rows: sheet.rows || [],
      rowCount: sheet.rowCount || (sheet.rows || []).length,
      query: {
        summary: sheet.summary,
        integrationId: sheet.integrationId,
        tableId: sheet.table,
        ...(sheet.pull ? { pull: sheet.pull } : {}),
        ...(sheet.provenance ? { provenance: sheet.provenance } : {}),
      },
    })),
  );
  // Retry remap after settle (idempotent) so title maps see final sheet titles.
  appendFunctionSheets();
  canvas?.startRealtimeMode?.(pageId || undefined);
  const titled = [kalshiMeta?.title || kalshiMeta?.ticker, polyPick?.title].filter(Boolean).join(" vs ");
  // Only auto-name when the project is still Untitled; never overwrite a user-set title.
  if (titled) {
    try {
      if (typeof canvas?.renameDashboardIfUntitled === "function") {
        canvas.renameDashboardIfUntitled(titled.slice(0, 80));
      } else if (typeof canvas?.renameDashboard === "function" && isUntitledDashboardName(canvas?.dashboardName)) {
        canvas.renameDashboard(titled.slice(0, 80));
      }
    } catch {
      /* rename optional */
    }
  }
  reporter.succeed("place", {
    result: `${sheetCount.toLocaleString()} half-width sheets on this tab · live mode on`,
  });

  // Ensure the Duplicate blank tab (or the page Place wrote to) is what the user sees.
  const focusTabId = pinnedTabId || tabIdFromPage(pageId);
  const focusSheetId = placed.find((sheet) => sheet?.table === "trades" || sheet?.table === "getTradesByMarket")?.id || placed[0]?.id || "";
  if (focusTabId && typeof canvas?.requestTab === "function") {
    try {
      canvas.requestTab(focusTabId, focusSheetId || undefined, { realtimeLeave: "keep" });
    } catch {
      /* navigation optional */
    }
  }

  try {
    await canvas?.saveNow?.();
  } catch {
    /* persist best-effort so reload keeps trades + Function */
  }

  reporter.finish();
}
