/**
 * Bounded research methods. Each method composes existing Lychee retrieval,
 * dataset, matching, and workspace paths. No new native tools.
 */

import { getResearchPlaybook } from "../contract/researchKnowledge.js";
import { persistOwnedRows, inspectBoundedTrades, compareMatchedVenues, polymarketTradeNotional, kalshiTradeNotional } from "../pulse/research.js";
import { equivalentBaselineWindow, compareEquivalentWindows, largePrintVersusTape } from "./anomaly.js";
import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { humanizePulseTimestamps } from "../pulse/presentation.js";
import { contentTokens } from "@/lib/mcp/research/relevance.js";

function finite(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function labeledNumber(value) {
  if (value == null || value === "") return null;
  return finite(value);
}

function roundedRatio(value) {
  const n = finite(value);
  return n == null ? null : Number(n.toFixed(2));
}

export function plainAnomalyReason(reason) {
  const code = String(reason || "");
  if (code === "within_baseline") return "Within the prior window";
  if (code === "deviation") return "Outside the prior window";
  if (code === "insufficient_baseline") return "Not enough prior trades";
  if (code === "missing_current") return "This window was not measured";
  if (code === "print_above_tape") return "Above the tape median";
  if (code === "print_within_tape") return "Within the tape median";
  return code;
}

function formatProbability(value) {
  const n = finite(value);
  return n == null ? "" : n.toFixed(3);
}

export async function ensureNewsChartMarker({
  actor,
  projectId,
  tabId,
  tradeDatasetId,
  publishedAt,
  trades,
  tradeRows,
  deps = {},
} = {}) {
  if (!projectId || !tabId || !publishedAt) return null;
  const { getPlatformWorkspaceStore } = await import("../platform/stores.js");
  const store = deps.workspaceStore || (await getPlatformWorkspaceStore());
  let last = null;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const saved = await store.get(projectId);
    const blocks = ((saved?.document?.blocks || {})[tabId] || []);
    const chart = blocks.find((block) => {
      if (block?.type !== "chart") return false;
      if (!tradeDatasetId) return /trades chart/i.test(String(block.title || ""));
      return String(block.sourceSheetId || "").includes(tradeDatasetId) || String(block.datasetId || "").includes(tradeDatasetId);
    });
    if (!chart) continue;
    const marked = (chart.chartDesign?.options?.annotations || []).some((item) => item?.label === "Headline");
    if (marked) return { status: "success", capabilityId: "charts.update_config", data: { chartId: chart.id } };
    const tradeSheet = blocks.find((block) => block?.type === "sheet" && block.id === chart.sourceSheetId);
    last = await executeWorkspace(actor, "charts.update_config", {
      chartId: chart.id,
      field: "annotations",
      value: newsChartAnnotations({
        publishedAt,
        trades,
        tradeRows: tradeRows || tradeSheet?.records || [],
      }),
    }, {
      projectId,
      tabId,
      store,
      idempotencyKey: `research-news-ann-${chart.id}-${attempt}-${Date.now()}`,
    });
  }
  const saved = await store.get(projectId);
  const chart = ((saved?.document?.blocks || {})[tabId] || []).find((block) => block?.type === "chart" && (block.chartDesign?.options?.annotations || []).some((item) => item?.label === "Headline"));
  return chart ? { status: "success", capabilityId: "charts.update_config", data: { chartId: chart.id } } : last;
}

export function newsChartAnnotations({ publishedAt, trades, tradeRows } = {}) {
  const annotations = [];
  if (publishedAt) annotations.push({ x: publishedAt, label: "Headline", color: "#0d99ff" });
  const prints = (trades?.findings || []).filter((row) => row.kind === "large_execution" && row.timestamp);
  if (!prints.length) {
    const ranked = (Array.isArray(tradeRows) ? tradeRows : [])
      .map((row) => ({
        timestamp: row?.timestamp || row?.created_time || "",
        size: Math.abs(Number(row?.usdNotional ?? row?.contracts ?? row?.size ?? 0)),
      }))
      .filter((row) => row.timestamp && Number.isFinite(row.size) && row.size > 0)
      .sort((a, b) => b.size - a.size);
    if (ranked[0]) prints.push(ranked[0]);
  }
  const spaced = [];
  for (const print of prints) {
    const at = Date.parse(print.timestamp);
    if (!Number.isFinite(at)) continue;
    if (publishedAt && Math.abs(Date.parse(publishedAt) - at) < 90 * 1000) continue;
    if (spaced.some((row) => Math.abs(Date.parse(row.timestamp) - at) < 8 * 60 * 1000)) continue;
    spaced.push(print);
    if (spaced.length >= 2) break;
  }
  for (const print of spaced) annotations.push({ x: print.timestamp, label: "Print", color: "#0d99ff" });
  return annotations;
}

export function tradeTapePriceChange(rows, publishedAt) {
  const source = Array.isArray(rows) ? rows : [];
  const outcomes = [...new Set(source.map((row) => String(row?.outcome || "").trim()).filter(Boolean))];
  let scoped = source;
  let outcome = outcomes[0] || "";
  if (outcomes.length > 1) {
    const at = Date.parse(publishedAt || "");
    const anchor = [...source].reverse().find((row) => {
      const t = Date.parse(row?.timestamp || row?.created_time || "");
      return row?.outcome && (!Number.isFinite(at) || (Number.isFinite(t) && t <= at));
    });
    outcome = String(anchor?.outcome || outcomes[0]);
    scoped = source.filter((row) => String(row?.outcome || "") === outcome);
  }
  const points = scoped
    .map((row) => ({
      t: Date.parse(row?.timestamp || row?.created_time || ""),
      p: Number(row?.price),
    }))
    .filter((row) => Number.isFinite(row.t) && Number.isFinite(row.p))
    .sort((a, b) => a.t - b.t);
  if (points.length < 2) return null;
  const at = Date.parse(publishedAt || "");
  const before = Number.isFinite(at) ? [...points].reverse().find((row) => row.t <= at) : points[0];
  const after = Number.isFinite(at) ? [...points].reverse().find((row) => row.t >= at) : points[points.length - 1];
  if (!before || !after || before.t === after.t) {
    const first = points[0];
    const last = points[points.length - 1];
    if (first.t === last.t) return null;
    return { before: first.p, after: last.p, change: last.p - first.p, kind: "window", outcome, asOf: new Date(last.t).toISOString() };
  }
  return { before: before.p, after: after.p, change: after.p - before.p, kind: "around_publication", outcome, asOf: new Date(after.t).toISOString() };
}

export function chatResearchIntent(text) {
  const source = String(text || "");
  return {
    news: /\b(news|headlines?)\b/i.test(source),
    anomaly: /\b(unusual|anomal(?:y|ies|ous)|abnormal|equivalent window|window of the same length|prints stand out)\b/i.test(source),
    crossVenue: /\bcross[- ]venue\b|\bboth venues\b|\bkalshi\b[\s\S]{0,80}\bpolymarket\b|\bpolymarket\b[\s\S]{0,80}\bkalshi\b/i.test(source),
  };
}

function isoFromNewsTime(value) {
  if (value == null || value === "") return "";
  if (typeof value === "number" || /^\d+$/.test(String(value))) {
    const n = Number(value);
    return new Date(n > 1e12 ? n : n * 1000).toISOString();
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : "";
}

function inWindow(iso, start, end) {
  const ts = Date.parse(iso || "");
  const from = Date.parse(start || "");
  const to = Date.parse(end || "");
  if (!Number.isFinite(ts)) return true;
  if (Number.isFinite(from) && ts < from) return false;
  if (Number.isFinite(to) && ts > to) return false;
  return true;
}

async function executeWorkspace(actor, capabilityId, args, extra = {}) {
  const { executeWorkspaceCommand } = await import("../workspace/executor.js");
  const { getPlatformWorkspaceStore } = await import("../platform/stores.js");
  const store = extra.store || (await getPlatformWorkspaceStore());
  let revision = extra.expectedRevision;
  let result = null;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    result = await executeWorkspaceCommand(
      {
        schemaVersion: JARVIS_CONTRACT_VERSION,
        commandId: extra.commandId || `research-${capabilityId}-${Date.now()}`,
        idempotencyKey: extra.idempotencyKey || `research-${capabilityId}-${Date.now()}-${attempt}`,
        capabilityId,
        actor,
        target: { kind: "workspace", projectId: extra.projectId },
        expectedRevision: revision,
        args: { ...args, projectId: extra.projectId, tabId: extra.tabId || args.tabId },
      },
      store,
    );
    if (result?.errorCode !== "REVISION_CONFLICT") return result;
    const latest = await store.get(extra.projectId);
    revision = result.revision || latest?.revision || revision;
  }
  return result;
}

export function newsChangeWindow({ feedChange, tapeChange, feedWindow } = {}) {
  if (feedChange != null) return feedWindow || "news window";
  if (!tapeChange) return "";
  return tapeChange.kind === "around_publication" ? "around publication" : "investigation window";
}

export function newsInspectionNote({ source, publishedAt, matched, changeWindow } = {}) {
  const when = humanizePulseTimestamps(publishedAt || "") || "an unknown time";
  const windowLine = !matched
    ? "The market match is unavailable."
    : changeWindow
      ? `Matched markets were inspected. Change window: ${changeWindow}.`
      : "Matched markets were inspected. No labeled change window was available.";
  return `${source || "News"} at ${when}. ${windowLine} Price movement near a headline is not proof the article caused the move.`;
}

const MONTH_TOKEN = /^(january|february|march|april|may|june|july|august|september|october|november|december)$/;
const RACE_TITLE = /\b(nomination|nominee|election|presidential|primary|senate|governor)\b/i;
const RACE_STORY = /\b(nomination|nominee|election|presidential|primary|campaign|candidacy|candidate|polls?|ballot|running)\b/i;
const EVENT_STORY = /\b(pause|cut|cuts|hike|hikes|rate|rates|decision|officials|meeting|policy|inflation|ceasefire|strike|strikes|attack|war|alert|sanctions?|talks|deal|treaty|invasion|missile)\b/i;
const GENERIC_MARKET_TOKEN = new Set([
  "will", "win", "wins", "continue", "continues", "through", "decision", "before", "after",
  "republican", "democratic", "presidential", "nomination", "nominee", "election", "primary",
]);

function distinctiveMarketTokens(title) {
  return [...new Set(contentTokens(title))].filter((token) => (
    !GENERIC_MARKET_TOKEN.has(token) && !MONTH_TOKEN.test(token) && !/^\d+$/.test(token)
  ));
}

function tokenHit(token, headlineTokens) {
  if (headlineTokens.has(token)) return true;
  if (token.length < 5) return false;
  for (const word of headlineTokens) {
    if (word.length < 5) continue;
    if (token.startsWith(word.slice(0, 5)) || word.startsWith(token.slice(0, 5))) return true;
  }
  return false;
}

/**
 * Stable headline-to-market check on the existing relevance tokens.
 * A shared name is not a match. Two shared event tokens, or a race story, are.
 */
export function headlineAboutMarket(headline, title) {
  const marketTitle = String(title || "");
  const story = String(headline || "");
  if (!marketTitle.trim() || !story.trim()) return false;
  const headlineTokens = new Set(contentTokens(story));
  const shared = distinctiveMarketTokens(marketTitle).filter((token) => tokenHit(token, headlineTokens));
  if (RACE_TITLE.test(marketTitle)) return shared.length >= 1 && RACE_STORY.test(story);
  const marketTokens = distinctiveMarketTokens(marketTitle);
  if (marketTokens.length >= 2) return shared.length >= 2;
  return shared.length >= 1 && EVENT_STORY.test(story);
}

function marketTitleOf(market = {}) {
  return market.title || market.question || "";
}

/**
 * Ask the existing news-impact matcher, then keep a market only when the stable
 * headline rule says the headline is about that market. The same headline and
 * market always get the same result, including when the model disagrees.
 */
export async function marketsAboutHeadline(headline, markets, deps = {}) {
  const candidates = (Array.isArray(markets) ? markets : []).filter((market) => market && (marketTitleOf(market) || market.ticker || market.condition_id || market.conditionId));
  if (!candidates.length || !String(headline || "").trim()) return [];
  if (typeof deps.pickNewsMarkets === "function") {
    await deps.pickNewsMarkets({ headline, markets: candidates });
  } else {
    try {
      const { llmAvailable } = await import("@/lib/mcp/research/llm.js");
      if (llmAvailable()) {
        const { pickMarkets } = await import("@/lib/mcp/research/pick.js");
        await pickMarkets({
          understanding: { mode: "news_impact", subject: headline },
          request: headline,
          candidates: candidates.map((market) => ({
            venue: market.venue,
            title: marketTitleOf(market),
            yes_price: market.price ?? market.yes_price ?? null,
            volume_24h: market.volume_24h,
          })),
        });
      }
    } catch {
      // The stable headline rule still decides when the model call fails.
    }
  }
  return candidates.filter((market) => headlineAboutMarket(headline, marketTitleOf(market)));
}

export async function firstMatchedNewsItem(items, deps = {}) {
  for (const row of Array.isArray(items) ? items : []) {
    if (!row || row.demo || !row.headline) continue;
    const about = await marketsAboutHeadline(row.headline, Array.isArray(row.markets) ? row.markets : [], deps);
    if (about.length) return { ...row, markets: about };
  }
  return null;
}

export function marketIdentityFromNews(market = {}) {
  const venue = String(market.venue || "").toLowerCase();
  if (venue === "kalshi") {
    return { venue: "kalshi", marketId: market.ticker || market.marketId || "", ticker: market.ticker || market.marketId || "" };
  }
  return {
    venue: "polymarket",
    marketId: market.condition_id || market.conditionId || market.marketId || "",
    condition_id: market.condition_id || market.conditionId || market.marketId || "",
  };
}

export async function investigateLatestNewsToMarket({
  actor,
  window,
  projectId,
  tabId,
  deps = {},
} = {}) {
  const getNewsPulseFeed = deps.getNewsPulseFeed || (await import("@/lib/newsPulse")).getNewsPulseFeed;
  const feed = await getNewsPulseFeed({ force: false });
  if (feed?.demo) {
    return {
      playbookId: "news-to-market-impact",
      status: "unavailable",
      coverage: { ok: false, label: "Demo headlines are not live news coverage." },
      findings: [],
      placed: [],
    };
  }
  const items = Array.isArray(feed?.items) ? feed.items.filter((item) => item && !item.demo) : [];
  if (!items.length) {
    return {
      playbookId: "news-to-market-impact",
      status: "unavailable",
      coverage: { ok: false, label: "No live Lychee News headlines were available." },
      findings: [],
      placed: [],
    };
  }
  const matched = await firstMatchedNewsItem(items, deps);
  const item = matched || items.find((row) => Array.isArray(row.markets) && row.markets.length) || items[0] || null;
  return investigateNewsToMarket({ actor, window, item, projectId, tabId, deps });
}

export async function investigatePulseNewsItem({
  actor,
  window,
  item,
  projectId,
  tabId,
  deps = {},
} = {}) {
  const getNewsPulseFeed = deps.getNewsPulseFeed || (await import("@/lib/newsPulse")).getNewsPulseFeed;
  const feed = await getNewsPulseFeed({ force: false }).catch(() => ({ items: [] }));
  const seen = new Set();
  const items = [];
  for (const row of [item, ...(Array.isArray(feed?.items) ? feed.items : [])]) {
    const key = String(row?.headline || "").trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    items.push(row);
  }
  const matched = await firstMatchedNewsItem(items, deps);
  return investigateNewsToMarket({
    actor,
    window,
    item: matched || item,
    projectId,
    tabId,
    deps,
  });
}

export async function investigateNewsToMarket({
  actor,
  window,
  item,
  projectId,
  tabId,
  deps = {},
} = {}) {
  const playbook = getResearchPlaybook("news-to-market-impact");
  const publishedAt = isoFromNewsTime(item?.t || item?.publishedAt);
  const asOf = window?.requestedEnd || new Date().toISOString();
  const coverage = {
    ok: false,
    asOf,
    source: "lychee.newsPulse",
    publishedAt,
    demo: Boolean(item?.demo),
  };
  if (!item || item.demo) {
    return {
      playbookId: playbook.id,
      status: "unavailable",
      coverage: { ...coverage, label: "Demo or missing headlines are not live news coverage." },
      findings: [],
      placed: [],
    };
  }
  const markets = await marketsAboutHeadline(item.headline, Array.isArray(item.markets) ? item.markets : [], deps);
  const matched = markets.map(marketIdentityFromNews).filter((row) => row.marketId);
  const padStart = publishedAt
    ? new Date(Date.parse(publishedAt) - 6 * 3600000).toISOString()
    : window?.requestedStart;
  const tradeWindow = {
    requestedStart: padStart,
    requestedEnd: window?.requestedEnd || asOf,
  };
  const tradeMarkets = matched.map((row) => ({
    venue: row.venue,
    marketId: row.marketId,
    ticker: row.ticker,
    conditionId: row.condition_id,
    title: markets.find((market) => (market.ticker || market.condition_id || market.conditionId) === row.marketId)?.title || item.headline,
  }));
  let trades = { findings: [], summaries: [], coverage: { ok: false, label: "No matched market identity was available for a trade pull." } };
  if (tradeMarkets.length) {
    trades = await inspectBoundedTrades({
      markets: tradeMarkets,
      window: tradeWindow,
      actor,
      asOf,
      deps,
    });
  }
  let holders = { ok: false, rows: [], label: "Holder history was not requested or was unavailable." };
  const polyId = matched.find((row) => row.venue === "polymarket")?.condition_id;
  if (polyId && deps.skipHolders !== true) {
    try {
      const { queryIntegration } = await import("../data/integrationQuery.js");
      const held = deps.fetchHolders
        ? await deps.fetchHolders({ condition_id: polyId })
        : await queryIntegration({
            capabilityId: "data.integration_query",
            actor,
            args: { integrationId: "polymarket", operation: "getTopHolders", market: polyId, condition_id: polyId, limit: 20 },
          });
      const rows = held?.data?.rows || held?.rows || [];
      holders = {
        ok: Array.isArray(rows) && rows.length > 0,
        rows: Array.isArray(rows) ? rows.slice(0, 20) : [],
        label: rows.length ? "Current Polymarket holder snapshot. This is not a full holder-history tape." : "Holder snapshot returned no rows.",
      };
    } catch (error) {
      holders = { ok: false, rows: [], label: String(error.message || error) };
    }
  }
  const rows = [
    {
      headline: item.headline || "",
      source: item.source || "",
      publishedAt,
      url: item.url || "",
      venue: markets[0]?.venue || "",
      market: markets[0]?.title || "",
      marketId: matched[0]?.marketId || "",
      price: markets[0]?.price ?? "",
      price_change: markets[0]?.price_change ?? "",
      price_change_window: markets[0]?.price_change_window || "",
      price_as_of: isoFromNewsTime(markets[0]?.price_as_of) || "",
      association: "temporal",
      causation: false,
    },
  ];
  const tradeMarketId = matched[0]?.marketId || "";
  const primarySummary = (trades.summaries || []).find((summary) => {
    const id = String(summary.marketId || summary.conditionId || summary.ticker || "");
    return !tradeMarketId || id === tradeMarketId || String(summary.conditionId || "") === String(matched[0]?.condition_id || "");
  }) || (trades.summaries || [])[0];
  const tradeRows = primarySummary?.rows || [];
  const feedChange = labeledNumber(markets[0]?.price_change);
  const tapeChange = feedChange == null ? tradeTapePriceChange(tradeRows, publishedAt) : null;
  const labeledChange = feedChange != null ? feedChange : tapeChange?.change ?? null;
  const changeWindow = newsChangeWindow({
    feedChange,
    tapeChange,
    feedWindow: markets[0]?.price_change_window || "",
  });
  const priceAsOf = isoFromNewsTime(markets[0]?.price_as_of) || tapeChange?.asOf || "";
  if (rows[0]) {
    if (tapeChange?.after != null) rows[0].price = Number(tapeChange.after.toFixed(3));
    if (tapeChange?.outcome) rows[0].outcome = tapeChange.outcome;
    rows[0].price_change = labeledChange == null ? "" : Number(labeledChange.toFixed(3));
    rows[0].price_change_window = changeWindow;
    rows[0].price_as_of = priceAsOf;
  }
  const datasetId = await persistOwnedRows(actor, rows, {
    catalogId: "lychee.newsPulse",
    venue: matched[0]?.venue || "",
    source: "lychee.newsPulse",
    metric: "news_to_market",
    windowStart: tradeWindow.requestedStart,
    windowEnd: tradeWindow.requestedEnd,
    label: "Headline with matched-market observations. Temporal association is not causation.",
    complete: Boolean(matched.length),
  }, deps);
  const tradeDatasetId = tradeRows.length
    ? await persistOwnedRows(actor, tradeRows.map((row, index) => ({
        timestamp: row.timestamp,
        price: row.price,
        size: row.size ?? row.contracts ?? row.usdNotional,
        side: row.side,
        outcome: row.outcome,
        condition_id: row.conditionId || row.marketId || tradeMarketId,
        ticker: row.ticker || "",
        trade_id: row.trade_id || `news-${index}-${row.timestamp || ""}-${row.price ?? ""}-${row.size ?? row.contracts ?? ""}`,
      })), {
        catalogId: "historical.trades",
        venue: matched[0]?.venue || "",
        source: trades.coverage?.source || "bounded_trade_tape",
        metric: "headline_window_trades",
        windowStart: tradeWindow.requestedStart,
        windowEnd: tradeWindow.requestedEnd,
        condition_id: matched[0]?.condition_id || "",
        ticker: matched[0]?.ticker || "",
        query: tradeMarketId,
        label: "Trades around the headline publication window. Temporal association is not causation.",
        complete: trades.coverage?.ok === true,
      }, deps)
    : "";

  const placed = [];
  if (projectId && tabId && datasetId && deps.place !== false) {
    const sheet = await executeWorkspace(actor, "sheets.create", {
      title: String(item.headline || "News investigation").slice(0, 80),
      datasetId,
      chartsFirst: false,
      placeCharts: false,
    }, { projectId, tabId, store: deps.workspaceStore, idempotencyKey: `research-news-sheet-${datasetId}` });
    placed.push(sheet);
    let chartSheet = null;
    if (tradeDatasetId) {
      chartSheet = await executeWorkspace(actor, "sheets.create", {
        title: `${markets[0]?.title || item.headline || "Matched market"} trades`.slice(0, 80),
        datasetId: tradeDatasetId,
        chartsFirst: true,
        placeCharts: true,
      }, { projectId, tabId, store: deps.workspaceStore, idempotencyKey: `research-news-trades-${tradeDatasetId}` });
      placed.push(chartSheet);
    }
    let chartId = chartSheet?.data?.chartIds?.[0] || sheet?.data?.chartIds?.[0] || "";
    if (!chartId && tradeDatasetId) {
      const { getPlatformWorkspaceStore } = await import("../platform/stores.js");
      const store = deps.workspaceStore || (await getPlatformWorkspaceStore());
      const saved = await store.get(projectId);
      const chart = ((saved?.document?.blocks || {})[tabId] || []).find((block) => block?.type === "chart" && String(block.sourceSheetId || "").includes(tradeDatasetId));
      chartId = chart?.id || "";
    }
    if (publishedAt) {
      const annotated = await ensureNewsChartMarker({
        actor,
        projectId,
        tabId,
        tradeDatasetId,
        publishedAt,
        trades,
        tradeRows,
        deps,
      });
      if (annotated) placed.push(annotated);
    }
    const note = await executeWorkspace(actor, "text.create", {
      title: String(item.headline || "News").slice(0, 80),
      body: newsInspectionNote({
        source: item.source,
        publishedAt,
        matched: matched.length > 0,
        changeWindow,
      }),
    }, { projectId, tabId, store: deps.workspaceStore, idempotencyKey: `research-news-text-${datasetId}` });
    placed.push(note);
  }

  const finding = {
    id: `news-to-market:${matched[0]?.marketId || item.id || item.headline}`,
    kind: "breaking_news",
    playbookId: playbook.id,
    venue: matched[0]?.venue || "",
    marketId: matched[0]?.marketId || "",
    title: item.headline || "News",
    timestamp: publishedAt || asOf,
    metric: "headline",
    measuredValue: labeledChange ?? markets[0]?.price ?? null,
    units: labeledChange != null ? "probability_change" : "headline",
    reason: `${item.source || "News"}: ${item.headline || "Headline"}. ${
      !matched.length
        ? "No market is about this headline. The market match is unavailable."
        : `${markets[0]?.title || markets[0]?.question ? `Matched market: ${markets[0].title || markets[0].question}. ` : ""}${
          feedChange != null
            ? `Matched price change ${formatProbability(feedChange)} over ${changeWindow}.`
            : tapeChange
              ? `The matched ${tapeChange.outcome ? `${tapeChange.outcome} ` : ""}trade tape moved from ${formatProbability(tapeChange.before)} to ${formatProbability(tapeChange.after)} (${tapeChange.change >= 0 ? "+" : ""}${tapeChange.change.toFixed(3)}). Change window: ${changeWindow}.`
              : "No labeled price change was available, and the trade tape did not support a before-and-after price."
        }`
    } Temporal association is not causation.`,
    uncertainty: "Price change near a headline is not proof the article caused the move.",
    sourceIds: ["lychee.newsPulse"],
    datasetRefs: [datasetId, tradeDatasetId].filter(Boolean),
    rows,
    completeness: matched.length ? "matched" : "match_unavailable",
    placements: placed
      .filter((row) => row?.capabilityId === "sheets.create" && (row.status === "success" || row.status === "partial"))
      .map((row) => ({
        datasetId: row.data?.datasetId || "",
        sheetId: row.data?.sheetId || "",
        chartIds: row.data?.chartIds || [],
        rowCount: row.data?.rowCount || 0,
        clientApplied: row.data?.clientApplied ?? null,
      })),
  };
  coverage.ok = true;
  coverage.label = matched.length
    ? "Headline matched through the existing Lychee News path. Trade coverage is bounded to those markets."
    : "The market match is unavailable. No market in the news feed is about this headline.";
  coverage.trade = trades.coverage;
  coverage.holders = { ok: holders.ok, label: holders.label };
  const visible = placed.some((row) => row?.data?.clientApplied === true);
  const saved = placed.some((row) => row?.status === "success" || row?.status === "partial");
  return {
    playbookId: playbook.id,
    status: !datasetId ? "unavailable" : visible ? "visible" : saved ? "persisted" : "researched",
    coverage,
    findings: [finding],
    datasetId,
    tradeDatasetId,
    placed,
    followUps: playbook.followUps,
  };
}

export async function investigateMarketAnomaly({
  actor,
  window,
  market,
  projectId,
  tabId,
  deps = {},
} = {}) {
  const playbook = getResearchPlaybook("market-anomaly-investigation");
  const asOf = window?.requestedEnd || new Date().toISOString();
  const baselineWindow = equivalentBaselineWindow(window);
  const current = await inspectBoundedTrades({
    markets: [market],
    window,
    actor,
    asOf,
    deps,
  });
  const baseline = baselineWindow
    ? await inspectBoundedTrades({
        markets: [market],
        window: baselineWindow,
        actor,
        asOf: baselineWindow.requestedEnd,
        deps,
      })
    : { summaries: [], findings: [], coverage: { ok: false } };
  const currentSummary = current.summaries[0] || null;
  const baselineSummary = baseline.summaries[0] || null;
  const venue = market?.venue || currentSummary?.venue;
  const currentValue = venue === "kalshi" ? currentSummary?.contracts : currentSummary?.usdNotional;
  const baselineValue = venue === "kalshi" ? baselineSummary?.contracts : baselineSummary?.usdNotional;
  const comparison = compareEquivalentWindows({
    currentValue,
    baselineValue,
    baselineSamples: baselineSummary?.tradeCount || 0,
    currentSamples: currentSummary?.tradeCount || 0,
  });
  const tapeValues = (currentSummary?.rows || []).map((row) => (venue === "kalshi" ? row.contracts : row.usdNotional));
  const prints = [];
  for (const row of currentSummary?.rows || []) {
    const printValue = venue === "kalshi" ? row.contracts : row.usdNotional;
    const vsTape = largePrintVersusTape({ printValue, tapeValues: tapeValues.filter((value) => value !== printValue) });
    if (vsTape.unusual) prints.push({ ...row, comparison: vsTape });
  }
  const rows = [
    {
      market: market?.title || market?.question || currentSummary?.title || "",
      venue,
      windowStart: window?.requestedStart || "",
      windowEnd: window?.requestedEnd || asOf,
      currentValue: comparison.current,
      baselineValue: comparison.baseline,
      ratio: roundedRatio(comparison.ratio),
      currentTrades: comparison.currentSamples,
      baselineTrades: comparison.baselineSamples,
      unusual: comparison.unusual,
      reason: plainAnomalyReason(comparison.reason),
      units: venue === "kalshi" ? "kalshi_fixed_point_contracts" : "usd_notional",
    },
    ...(currentSummary?.rows || []),
  ];
  const datasetId = await persistOwnedRows(actor, (currentSummary?.rows || []).map((row, index) => ({
    timestamp: row.timestamp,
    price: row.price,
    size: row.size ?? row.contracts ?? row.usdNotional,
    side: row.side,
    outcome: row.outcome,
    condition_id: row.conditionId || row.marketId || market?.conditionId || "",
    ticker: row.ticker || market?.ticker || "",
    trade_id: row.trade_id || `anomaly-${index}-${row.timestamp || ""}-${row.price ?? ""}-${row.size ?? row.contracts ?? ""}`,
    currentValue: comparison.current,
    baselineValue: comparison.baseline,
    ratio: roundedRatio(comparison.ratio),
    unusual: comparison.unusual,
    reason: plainAnomalyReason(comparison.reason),
  })), {
    catalogId: "historical.trades",
    venue,
    source: currentSummary?.source || "bounded_trade_tape",
    metric: "equivalent_window_activity",
    windowStart: window?.requestedStart,
    windowEnd: window?.requestedEnd,
    condition_id: market?.conditionId || "",
    ticker: market?.ticker || "",
    query: market?.marketId || market?.ticker || market?.conditionId || "",
    label: "Requested window compared with the preceding window of equal length. A 24h snapshot is not the baseline.",
    complete: current.coverage?.ok === true,
  }, deps);
  const placed = [];
  const pulseKeepsFinding = deps.requireUnusual !== true || comparison.unusual === true;
  if (projectId && tabId && datasetId && deps.place !== false && pulseKeepsFinding) {
    placed.push(await executeWorkspace(actor, "sheets.create", {
      title: `${market?.title || "Market"} activity`.slice(0, 80),
      datasetId,
      placeCharts: true,
    }, { projectId, tabId, store: deps.workspaceStore, idempotencyKey: `research-anomaly-sheet-${datasetId}` }));
  }
  const measuredComparison = comparison.current != null && comparison.baseline != null
    && comparison.reason !== "insufficient_baseline"
    && comparison.reason !== "missing_current";
  const comparisonReason = measuredComparison
    ? `${market?.title || "Market"} traded ${Number(comparison.current).toFixed(2)} in the requested window versus ${Number(comparison.baseline).toFixed(2)} in the preceding equivalent window.`
    : "";
  const printReason = prints.length
    ? `${prints.length} print${prints.length === 1 ? "" : "s"} stood out versus the median of the same tape.`
    : "";
  const finding = pulseKeepsFinding && (measuredComparison || prints.length)
    ? {
        id: `anomaly:${venue}:${market?.marketId || market?.ticker || market?.conditionId}`,
        kind: "unusual_activity",
        playbookId: playbook.id,
        venue,
        marketId: String(market?.marketId || market?.ticker || market?.conditionId || ""),
        title: market?.title || market?.question || currentSummary?.title || "Market",
        timestamp: asOf,
        metric: "equivalent_window_activity",
        measuredValue: comparison.current,
        baseline: comparison.baseline,
        units: venue === "kalshi" ? "kalshi_fixed_point_contracts" : "usd_notional",
        reason: [comparisonReason, printReason].filter(Boolean).join(" "),
        uncertainty: "This comparison uses a bounded trade sample. It is not an exchange-wide scan. A 24h snapshot was not used as the baseline.",
        sourceIds: [currentSummary?.source].filter(Boolean),
        datasetRefs: datasetId ? [datasetId] : [],
        rows,
        completeness: comparison.reason === "insufficient_baseline" ? "incomplete" : "trade_aggregate",
        placements: placed
          .filter((row) => row?.capabilityId === "sheets.create" && (row.status === "success" || row.status === "partial"))
          .map((row) => ({
            datasetId: row.data?.datasetId || datasetId,
            sheetId: row.data?.sheetId || "",
            chartIds: row.data?.chartIds || [],
            rowCount: row.data?.rowCount || 0,
            clientApplied: row.data?.clientApplied ?? null,
          })),
      }
    : null;
  return {
    playbookId: playbook.id,
    status: finding ? "researched" : "no_anomaly",
    comparison,
    coverage: {
      ok: Boolean(currentSummary),
      asOf,
      source: "bounded_trade_tape",
      baselineWindow,
      label: comparison.reason === "insufficient_baseline"
        ? "The equivalent baseline window did not have enough trades for an anomaly call."
        : "Compared the requested window with the preceding window of equal length.",
    },
    findings: finding ? [finding] : [],
    datasetId,
    placed,
    followUps: playbook.followUps,
  };
}

export async function investigateCrossVenue({
  actor,
  kalshiRows,
  polyRows,
  projectId,
  tabId,
  deps = {},
} = {}) {
  const playbook = getResearchPlaybook("cross-venue-investigation");
  const asOf = new Date().toISOString();
  const compared = await compareMatchedVenues({ kalshiRows, polyRows, asOf, deps });
  const findings = (compared.findings || []).map((finding) => ({
    ...finding,
    playbookId: playbook.id,
    uncertainty: finding.uncertainty || "Observed price divergence is indicative unless bids, asks, fees, size, and resolution rules are verified.",
  }));
  let datasetId = "";
  const rows = findings.flatMap((finding) => finding.rows || []);
  if (rows.length) {
    datasetId = await persistOwnedRows(actor, rows, {
      catalogId: "lychee.cross_venue_match",
      venue: "cross",
      source: "lychee.cross_venue_match",
      metric: "observed_price_gap",
      label: "Matched Kalshi and Polymarket prices. Gaps are indicative, not executable arbitrage.",
      complete: true,
    }, deps);
  }
  const placed = [];
  if (projectId && tabId && datasetId && deps.place !== false) {
    placed.push(await executeWorkspace(actor, "sheets.create", {
      title: "Cross-venue comparison",
      datasetId,
      placeCharts: true,
    }, { projectId, tabId, store: deps.workspaceStore, idempotencyKey: `research-cross-sheet-${datasetId}` }));
  }
  return {
    playbookId: playbook.id,
    status: findings.length ? "researched" : "no_match",
    coverage: compared.coverage,
    findings: findings.map((finding) => ({
      ...finding,
      placements: placed
        .filter((row) => row?.capabilityId === "sheets.create" && (row.status === "success" || row.status === "partial"))
        .map((row) => ({
          datasetId: row.data?.datasetId || datasetId,
          sheetId: row.data?.sheetId || "",
          chartIds: row.data?.chartIds || [],
          rowCount: row.data?.rowCount || 0,
          clientApplied: row.data?.clientApplied ?? null,
        })),
    })),
    datasetId,
    placed,
    followUps: playbook.followUps,
  };
}

async function matchedNewsMarketOnTab({ projectId, tabId, deps = {} } = {}) {
  try {
    const { getPlatformWorkspaceStore } = await import("../platform/stores.js");
    const store = deps.workspaceStore || (await getPlatformWorkspaceStore());
    const saved = await store.get(projectId);
    const blocks = ((saved?.document?.blocks || saved?.blocks || {})[tabId] || []);
    const sheet = [...blocks].reverse().find((block) => (
      block?.type === "sheet" && (block.records || []).some((row) => row?.headline && (row.marketId || row.condition_id || row.conditionId))
    ));
    const row = (sheet?.records || []).find((item) => item?.headline && (item.marketId || item.condition_id || item.conditionId));
    if (!row) return null;
    const marketId = String(row.marketId || row.condition_id || row.conditionId || "");
    if (!marketId) return null;
    return {
      venue: row.venue || "polymarket",
      marketId,
      title: row.market || sheet.title || "",
      conditionId: row.condition_id || row.conditionId || marketId,
    };
  } catch {
    return null;
  }
}

export async function runChatResearchPlaybooks({
  actor,
  requestText,
  projectId,
  tabId,
  referencedMarket = null,
  forceNews = false,
  deps = {},
} = {}) {
  const intent = chatResearchIntent(requestText);
  if (forceNews) intent.news = true;
  const window = {
    requestedStart: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
    requestedEnd: new Date().toISOString(),
  };
  const results = [];
  if (intent.news) {
    results.push(await investigateLatestNewsToMarket({ actor, window, projectId, tabId, deps }));
  }
  if (intent.anomaly) {
    let market = referencedMarket;
    if (!market?.marketId) {
      const { latestCompletedPulseBriefing } = await import("../pulse/store.js");
      const briefing = await latestCompletedPulseBriefing(actor?.userId).catch(() => null);
      const finding = Array.isArray(briefing?.findings) ? briefing.findings.find((row) => row?.marketId) : null;
      if (finding?.marketId) {
        market = {
          venue: finding.venue || "",
          marketId: finding.marketId,
          title: finding.title || "",
        };
      }
    }
    if (!market?.marketId && projectId) {
      market = await matchedNewsMarketOnTab({ actor, projectId, tabId, deps });
    }
    if (market?.marketId) {
      const venue = String(market.venue || "").toLowerCase();
      results.push(await investigateMarketAnomaly({
        actor,
        window,
        market: {
          venue: venue || "polymarket",
          marketId: market.marketId,
          title: market.title || "",
          ticker: market.ticker || (venue === "kalshi" ? market.marketId : ""),
          conditionId: market.conditionId || market.condition_id || (venue === "kalshi" ? "" : market.marketId),
        },
        projectId,
        tabId,
        deps,
      }));
    } else {
      results.push({
        playbookId: "market-anomaly-investigation",
        status: "unavailable",
        findings: [],
        placed: [],
        coverage: { ok: false, label: "Name a market before an equivalent-window comparison." },
      });
    }
  }
  if (intent.crossVenue) {
    const { acquirePulseObservations } = await import("../pulse/acquire.js");
    const { loadPulsePreferences } = await import("../pulse/store.js");
    const prefs = deps.preferences || (await loadPulsePreferences(actor.userId));
    const observations = deps.observations || (await acquirePulseObservations({ window, prefs, actor, deps }));
    results.push(await investigateCrossVenue({
      actor,
      kalshiRows: (observations.rankedRows || []).filter((row) => row.venue === "kalshi" || row.ticker),
      polyRows: (observations.rankedRows || []).filter((row) => row.venue === "polymarket" || row.conditionId),
      projectId,
      tabId,
      deps,
    }));
  }
  return results;
}

export async function choosePulseInvestigations({ shortlist, coverage, window, prefs, deps = {} } = {}) {
  const fallback = deterministicPulseChoice({ shortlist, coverage });
  if (deps.chooseInvestigations) return deps.chooseInvestigations({ shortlist, coverage, window, prefs });
  if (deps.skipSynthesis || String(process.env.JARVIS_LLM_DISABLED || "") === "1") return fallback;
  try {
    const { loadJarvisPlannerProvider } = await import("../core/storeConfig.js");
    const provider = deps.provider || loadJarvisPlannerProvider();
    if (!provider?.complete || provider.available === false) return fallback;
    const completion = await provider.complete({
      tools: [],
      messages: [
        {
          role: "system",
          content:
            "Choose 1 to 3 Pulse investigations from the shortlist. Prefer insightful developments over generic volume lists. News is a strong start when fresh headlines exist, but another direction is allowed. Return JSON only: {\"choices\":[{\"playbookId\":\"news-to-market-impact|market-anomaly-investigation|cross-venue-investigation\",\"candidateId\":\"...\",\"reason\":\"...\"}]}. Do not invent candidate ids.",
        },
        {
          role: "user",
          content: JSON.stringify({
            window,
            preferences: { exchanges: prefs?.exchanges || [], categories: prefs?.categories || [] },
            coverage,
            shortlist: (shortlist || []).slice(0, 12).map((row) => ({
              id: row.id,
              kind: row.kind,
              title: row.title,
              venue: row.venue,
              metric: row.metric,
              measuredValue: row.measuredValue,
            })),
          }),
        },
      ],
    });
    const text = String(completion?.text || "").trim();
    const jsonStart = text.indexOf("{");
    const parsed = jsonStart >= 0 ? JSON.parse(text.slice(jsonStart)) : null;
    const choices = Array.isArray(parsed?.choices) ? parsed.choices : [];
    const allowed = new Set((shortlist || []).map((row) => row.id));
    const valid = choices.filter((choice) => allowed.has(choice.candidateId) && getResearchPlaybook(choice.playbookId)).slice(0, 3);
    return valid.length ? valid : fallback;
  } catch {
    return fallback;
  }
}

export function deterministicPulseChoice({ shortlist, coverage } = {}) {
  const rows = Array.isArray(shortlist) ? shortlist : [];
  const choices = [];
  const news = rows.find((row) => row.kind === "breaking_news" || row.metric === "headline");
  if (news && coverage?.news?.ok !== false) {
    choices.push({ playbookId: "news-to-market-impact", candidateId: news.id, reason: "Fresh headlines are available." });
  }
  const anomaly = rows.find((row) => row.kind === "unusual_activity" || row.kind === "hidden_anomaly" || row.kind === "large_execution");
  if (anomaly) {
    choices.push({ playbookId: "market-anomaly-investigation", candidateId: anomaly.id, reason: "A measured move or tape observation is available." });
  }
  const cross = rows.find((row) => row.kind === "cross_venue");
  if (cross) {
    choices.push({ playbookId: "cross-venue-investigation", candidateId: cross.id, reason: "A matched cross-venue pair is available." });
  }
  if (!choices.length && rows[0]) {
    const kind = rows[0].kind === "cross_venue" ? "cross-venue-investigation" : rows[0].kind === "breaking_news" ? "news-to-market-impact" : "market-anomaly-investigation";
    choices.push({ playbookId: kind, candidateId: rows[0].id, reason: "Investigate the strongest available development." });
  }
  return choices.slice(0, 3);
}

export { polymarketTradeNotional, kalshiTradeNotional, finite, inWindow };
