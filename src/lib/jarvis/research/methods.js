/**
 * Bounded research methods. Each method composes existing Lychee retrieval,
 * dataset, matching, and workspace paths. No new native tools.
 */

import { getResearchPlaybook } from "../contract/researchKnowledge.js";
import { persistOwnedRows, inspectBoundedTrades, compareMatchedVenues, polymarketTradeNotional, kalshiTradeNotional } from "../pulse/research.js";
import { equivalentBaselineWindow, compareEquivalentWindows, largePrintVersusTape } from "./anomaly.js";
import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";

function finite(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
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
  const item = items.find((row) => Array.isArray(row.markets) && row.markets.length) || items[0] || null;
  if (!item) {
    return {
      playbookId: "news-to-market-impact",
      status: "unavailable",
      coverage: { ok: false, label: "No live Lychee News headlines were available." },
      findings: [],
      placed: [],
    };
  }
  return investigateNewsToMarket({ actor, window, item, projectId, tabId, deps });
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
  const markets = Array.isArray(item.markets) ? item.markets : [];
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
    ...((trades.summaries || []).flatMap((summary) => (summary.rows || []).map((row) => ({
      ...row,
      headline: item.headline || "",
      publishedAt,
      source: item.source || row.source || "",
    })))),
    ...(holders.rows || []).map((row) => ({ ...row, enrichment: "holders" })),
  ];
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

  const tradeMarketId = matched[0]?.marketId || "";
  const primarySummary = (trades.summaries || []).find((summary) => {
    const id = String(summary.marketId || summary.conditionId || summary.ticker || "");
    return !tradeMarketId || id === tradeMarketId || String(summary.conditionId || "") === String(matched[0]?.condition_id || "");
  }) || (trades.summaries || [])[0];
  const tradeRows = primarySummary?.rows || [];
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
    const chartId = chartSheet?.data?.chartIds?.[0] || sheet?.data?.chartIds?.[0];
    if (chartId && publishedAt) {
      const annotations = [{ x: publishedAt, label: "Headline", color: "#0d99ff" }];
      for (const print of (trades.findings || []).filter((row) => row.kind === "large_execution").slice(0, 4)) {
        if (print.timestamp) annotations.push({ x: print.timestamp, label: "Print", color: "#0d99ff" });
      }
      const annotated = await executeWorkspace(actor, "charts.update_config", {
        chartId,
        field: "annotations",
        value: annotations,
      }, { projectId, tabId, store: deps.workspaceStore, idempotencyKey: `research-news-ann-${chartId}` });
      placed.push(annotated);
    }
    const note = await executeWorkspace(actor, "text.create", {
      title: String(item.headline || "News").slice(0, 80),
      body: `${item.source || "News"} at ${publishedAt || "an unknown time"}. ${matched.length ? "Matched markets were inspected around publication." : "No market identity was available."} Price movement near a headline is not proof the article caused the move.`,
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
    measuredValue: markets[0]?.price_change ?? markets[0]?.price ?? null,
    units: markets[0]?.price_change != null ? "probability_change" : "headline",
    reason: `${item.source || "News"}: ${item.headline || "Headline"}. ${Number.isFinite(Number(markets[0]?.price_change)) && markets[0]?.price_change !== "" && markets[0]?.price_change != null ? `Matched price change ${markets[0].price_change} over ${markets[0].price_change_window || "the news window"}.` : "No labeled price change was available."} Temporal association is not causation.`,
    uncertainty: "Price change near a headline is not proof the article caused the move.",
    sourceIds: ["lychee.newsPulse"],
    datasetRefs: [datasetId, tradeDatasetId].filter(Boolean),
    rows,
    completeness: matched.length ? "matched" : "missing_identity",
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
    : "Headline retrieved. No market identity was available for a trade pull.";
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
      ratio: comparison.ratio,
      currentTrades: comparison.currentSamples,
      baselineTrades: comparison.baselineSamples,
      unusual: comparison.unusual,
      reason: comparison.reason,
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
    ratio: comparison.ratio,
    unusual: comparison.unusual,
    reason: comparison.reason,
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
  if (projectId && tabId && datasetId && deps.place !== false) {
    placed.push(await executeWorkspace(actor, "sheets.create", {
      title: `${market?.title || "Market"} activity`.slice(0, 80),
      datasetId,
      placeCharts: true,
    }, { projectId, tabId, store: deps.workspaceStore, idempotencyKey: `research-anomaly-sheet-${datasetId}` }));
  }
  const finding = comparison.unusual || prints.length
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
        reason: comparison.unusual
          ? `${market?.title || "Market"} traded ${Number(comparison.current).toFixed(2)} in the requested window versus ${Number(comparison.baseline).toFixed(2)} in the preceding equivalent window.`
          : `${prints.length} print${prints.length === 1 ? "" : "s"} stood out versus the median of the same tape.`,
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
