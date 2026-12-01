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
  pullCrossVenueRecentTrades,
  resolveCrossVenueTradeMarkets,
  wantsCrossVenueTrades,
} from "@/components/dashboardComposer/crossVenueTradesPull";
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

const CHART_PROBE_ROWS = 200;
const PREVIEW_ROWS = 50;
/** Cap heavy joins so Place stays interactive (token history was hanging 5+ minutes). */
const PLACE_SHEET_CAP = 400;
const PLACE_TRADE_RECENT = Math.min(CROSS_VENUE_RECENT_LIVE_CAP, 500);
const HEAVY_POLY_JOINS = new Set(["getTokenPriceHistory", "getBatchPricesHistory", "getTradesByMarket"]);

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
  accountId = "",
  close,
} = {}) {
  if (!canvas?.revealRunSheets || !match || !seed || !sourceVenue) return;

  const ids = joinIds instanceof Set ? [...joinIds] : Array.isArray(joinIds) ? [...joinIds] : [];
  const joinSet = new Set(ids.map((id) => String(id || "").trim()).filter(Boolean));
  if (!joinSet.size) return;

  const reporter = createRunReporter((feed) => canvas?.reportRun?.(feed));
  const pageId = canvas?.pageId || "";
  const occupied = new Set(((canvas?.blocksByPage || {})[pageId] || []).map((block) => block?.id).filter(Boolean));
  const claimed = new Map();
  const claim = (raw) => claimSheetId(raw, occupied, claimed);

  const stage = createRunSheetStage({
    reveal: (list, extra) => canvas?.revealRunSheets?.(list, { ...extra }),
    opensChart: (sheet) =>
      chartSpecsForSheet({
        ...sheet,
        type: "sheet",
        records: recordsFromRows(sheet.columns, (sheet.rows || []).slice(0, CHART_PROBE_ROWS)),
      }).length > 0,
  });

  const enrichDetail = {
    sourceVenue,
    matchVenue: match.venue,
    ticker: match.ticker || seed.ticker || null,
    conditionId: match.conditionId || seed.conditionId || null,
    slug: match.slug || seed.slug || null,
    path: "fast-track",
  };

  const tradeJoins = wantsCrossVenueTrades(joinSet);
  const otherIds = [...joinSet].filter((id) => id !== "trades" && id !== "getTradesByMarket");

  canvas?.armReplay?.(() =>
    placeKalshiVsPolymarketFastTrack({
      canvas,
      sourceVenue,
      seed,
      match,
      joinIds: joinSet,
      accountId,
      close: null,
    }),
  );

  reporter.plan(
    [
      { id: "pair", name: "resolve_pair", status: "pending" },
      { id: "pull", name: "pull_joins", status: "pending" },
      { id: "place", name: "place_sheets", status: "pending", args: { charts: "default", layout: "half" } },
    ],
    {
      title: "Kalshi vs Polymarket",
      runningLabel: "Pulling cross-venue sheets",
      doneLabel: "Sheets on the canvas",
      failLabel: "Place failed",
      readyDetail:
        "Side-by-side Markets Terminal summary cards, Glide sheets, and shadcn trade line charts are on this tab. Live mode is on for realtime pulls.",
    },
  );
  close?.();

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
  }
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
    { id: "summary-kalshi", name: "Kalshi summary card", status: "pending", parallel: false },
    { id: "summary-poly", name: "Polymarket summary card", status: "pending", parallel: false },
  ];
  if (tradeJoins) {
    childPlan.push(
      { id: "polymarket-trades", name: "Polymarket Trades", status: "pending", parallel: false },
      { id: "kalshi-trades", name: "Kalshi Trades", status: "pending", parallel: false },
    );
  }
  for (const id of otherIds) {
    childPlan.push({
      id: `poly-${id}`,
      name: `Polymarket · ${joinTitle("polymarket", id.startsWith("get") ? id : id === "orderbook" ? "getOrderbooks" : "getTokenPriceHistory")}`,
      status: "pending",
      parallel: false,
    });
    childPlan.push({
      id: `kalshi-${id}`,
      name: `Kalshi · ${joinTitle("kalshi", id.startsWith("get") ? (id.includes("Order") ? "orderbook" : "candlesticks") : id)}`,
      status: "pending",
      parallel: false,
    });
  }
  reporter.setChildren("pull", childPlan);

  let sheetCount = 0;
  const patch = (childId, patchBody) => reporter.patchChild("pull", childId, patchBody);

  const stageSheet = async (sheet) => {
    const stamped = stampRunSheets([sheet], { integrationId: sheet.integrationId })[0];
    await stage.put(stamped);
    sheetCount += 1;
  };

  /** Markets Terminal–style summary cards first (side-by-side half sheets). */
  const stageSummaryCard = async (venue) => {
    const childId = venue === "kalshi" ? "summary-kalshi" : "summary-poly";
    const market = crossVenueSummaryMarketFromParts({
      venue,
      seed,
      match,
      polyPick,
      kalshiMeta,
    });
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
        detail: { ...enrichDetail, summaryVenue: venue, phase: "summary" },
      },
      pull: {
        chartView: "market-summary",
        venue,
        ticker: venue === "kalshi" ? market.ticker : market.slug || market.conditionId,
        table: "market-summary",
      },
      summary: `${venue === "kalshi" ? "Kalshi" : "Polymarket"} · market summary · cross-venue`,
    });
    patch(childId, { status: "success", result: market.question || market.ticker || market.slug || "Card placed" });
  };

  await stageSummaryCard("kalshi");
  await stageSummaryCard("polymarket");

  if (tradeJoins) {
    if (polyPick) patch("polymarket-trades", { status: "running", result: "Pulling recent trades" });
    else patch("polymarket-trades", { status: "error", result: "No Polymarket market" });
    if (kalshiMeta?.ticker) patch("kalshi-trades", { status: "pending", result: "Waiting" });
    else patch("kalshi-trades", { status: "error", result: "No Kalshi ticker" });

    const recent = await pullCrossVenueRecentTrades({
      polyPick,
      kalshiMeta,
      recentLimit: PLACE_TRADE_RECENT,
      onProgress: (text, childId) => patch(childId, { status: "running", result: text }),
    });

    for (const item of recent) {
      const childId = item.venue === "polymarket" ? "polymarket-trades" : "kalshi-trades";
      if (item.error && !item.rows.length) {
        patch(childId, { status: "error", result: item.error });
        continue;
      }
      const label = item.label || "market";
      const slugBase = slugPart(
        item.venue === "kalshi" ? item.ticker || label : item.pick?.conditionId || item.pick?.slug || label,
      );
      const id = claim(`run-xvenue-${item.table}-${slugBase}`);
      const rows = item.rows || [];
      if (rows.length > PREVIEW_ROWS) {
        rememberTradeSheet(id, label, item.columns, displayMatrix(item.columns, rows), PLACE_SHEET_CAP, accountId);
      }
      await stageSheet({
        id,
        title: crossVenueJoinSheetTitle(item.venue, "Trades", label),
        columns: item.columns,
        rows,
        rowCount: rows.length,
        keepAllRows: true,
        span: "half",
        table: item.table,
        integrationId: item.integrationId,
        enrichment: {
          operation: "kalshiVsPolymarket",
          detail: { ...enrichDetail, tradeVenue: item.venue, phase: "recent" },
        },
        pull:
          item.venue === "polymarket"
            ? {
                ticker: item.pick?.slug || item.pick?.conditionId,
                table: item.table,
                tokens: item.pick?.tokenIds || [],
                chartView: "trade-line",
                ...lifePull(item.pick || {}),
              }
            : {
                ticker: item.ticker,
                table: item.table,
                chartView: "trade-line",
                ...lifePull(item.meta || match),
              },
        summary: `${item.integrationId === "polymarket" ? "Polymarket Live" : "Kalshi Live"} · Trades · ${label} · cross-venue`,
      });
      patch(childId, {
        status: "success",
        result: `${rows.length.toLocaleString()} recent rows`,
      });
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

    if (pair.poly && polyPick) {
      const childId = `poly-${pair.key}`;
      patch(childId, { status: "running", result: `Pulling ${joinTitle("polymarket", pair.poly)}` });
      try {
        const rowLimit = HEAVY_POLY_JOINS.has(pair.poly) ? Math.min(PLACE_SHEET_CAP, 200) : PLACE_SHEET_CAP;
        const result = await loadPolymarketLiveJoin(pair.poly, polyPick, { rowLimit, planLimit: rowLimit });
        const rows = result.rows || [];
        const label = polyPick.title || polyPick.slug || "Polymarket";
        const id = claim(`run-xvenue-${pair.poly}-${slugPart(polyPick.conditionId || polyPick.slug || label)}`);
        if ((result.columns || []).length) {
          if (rows.length > PREVIEW_ROWS) {
            rememberTradeSheet(id, label, result.columns || [], displayMatrix(result.columns || [], rows), PLACE_SHEET_CAP, accountId);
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
    } else if (pair.poly) {
      patch(`poly-${pair.key}`, { status: "error", result: "No Polymarket market" });
    }

    if (pair.kalshi && kalshiMeta?.ticker) {
      const childId = `kalshi-${pair.key}`;
      patch(childId, { status: "running", result: `Pulling ${joinTitle("kalshi", pair.kalshi)}` });
      try {
        const result = await loadKalshiLiveMarketJoin(pair.kalshi, kalshiMeta.ticker, PLACE_SHEET_CAP, {});
        const rows = result.rows || [];
        const label = kalshiMeta.title || kalshiMeta.ticker;
        const id = claim(`run-xvenue-${pair.kalshi}-${slugPart(kalshiMeta.ticker)}`);
        if ((result.columns || []).length) {
          if (rows.length > PREVIEW_ROWS) {
            rememberTradeSheet(id, label, result.columns || [], displayMatrix(result.columns || [], rows), PLACE_SHEET_CAP, accountId);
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
    } else if (pair.kalshi) {
      patch(`kalshi-${pair.key}`, { status: "error", result: "No Kalshi ticker" });
    }
  }

  if (!sheetCount) {
    reporter.fail("pull", "Nothing to place — joins returned empty sheets.");
    return;
  }
  reporter.succeed("pull", {
    result: `${sheetCount.toLocaleString()} ${sheetCount === 1 ? "sheet" : "sheets"}`,
  });

  reporter.start("place");
  await stage.settle();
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
  canvas?.startRealtimeMode?.(pageId || undefined);
  const titled = [kalshiMeta?.title || kalshiMeta?.ticker, polyPick?.title].filter(Boolean).join(" vs ");
  if (titled && typeof canvas?.renameDashboard === "function") {
    try {
      canvas.renameDashboard(titled.slice(0, 80));
    } catch {
      /* rename optional */
    }
  }
  reporter.succeed("place", {
    result: `${sheetCount.toLocaleString()} half-width sheets on this tab · live mode on`,
  });
  reporter.finish();
}
