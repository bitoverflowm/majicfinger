import test from "node:test";
import assert from "node:assert/strict";
import { compareEquivalentWindows, equivalentBaselineWindow, largePrintVersusTape } from "./anomaly.js";
import { validateResearchPlan } from "./plan.js";
import { listResearchPlaybooks, researchKnowledgePromptText } from "../contract/researchKnowledge.js";
import { listOperationContracts } from "../contract/operations.js";
import { investigateNewsToMarket, investigateLatestNewsToMarket, investigatePulseNewsItem, investigateMarketAnomaly, runChatResearchPlaybooks, deterministicPulseChoice, tradeTapePriceChange, chatResearchIntent, newsChartAnnotations, marketsAboutHeadline, headlineAboutMarket, newsInspectionNote, plainAnomalyReason } from "./methods.js";
import { validatePlannerToolPlan } from "./plan.js";
import { shortFindingLine } from "../pulse/presentation.js";
import { draftSheetFromDataset } from "../../visualizations/nativePlacement.js";
import { describeCatalogSource } from "../data/catalog.js";
import { executeDataCapability } from "../data/execute.js";
import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { presentPulseDocument } from "../pulse/presentation.js";
import { replayableTranscript } from "../core/planner.js";
import { bindOpenDashboardArgs, missingDashboardOutputs, placementVisibility, receiptsHaveVisibleSheet } from "../core/dashboardCompletion.js";
import { rejectInvalidCandidate } from "../pulse/candidates.js";
import { sanitizeWorkspaceDashboard } from "../../workspaceDashboardDocument.js";

test("research playbooks have the required founder schema", () => {
  const playbooks = listResearchPlaybooks();
  assert.equal(playbooks.length, 3);
  for (const playbook of playbooks) {
    for (const key of ["id", "version", "purpose", "exampleQuestions", "requiredEvidence", "optionalEnrichment", "capabilities", "prerequisites", "methods", "qualityChecks", "limitations", "fallbacks", "visuals", "followUps"]) {
      assert.ok(playbook[key], `${playbook.id} missing ${key}`);
    }
  }
  assert.match(researchKnowledgePromptText(), /news-to-market-impact/);
  assert.ok(listOperationContracts().some((row) => row.id === "data.materialize" && row.parameters.length));
});

test("plan validation rejects unknown capabilities and missing dependencies", () => {
  const bad = validateResearchPlan({
    steps: [{ id: "a", capabilityId: "research.invent_data", args: {}, dependsOn: ["missing"] }],
  });
  assert.equal(bad.ok, false);
  const good = validateResearchPlan({
    playbookId: "news-to-market-impact",
    steps: [
      { id: "news", capabilityId: "catalog.describe", args: { sourceId: "news.archive" } },
      { id: "trades", capabilityId: "data.materialize", args: { venue: "polymarket" }, dependsOn: ["news"] },
    ],
  });
  assert.equal(good.ok, true);
});

test("anomaly comparison uses equivalent windows and rejects a missing baseline", () => {
  const window = equivalentBaselineWindow({
    requestedStart: "2026-06-01T12:00:00.000Z",
    requestedEnd: "2026-06-01T15:00:00.000Z",
  });
  assert.equal(window.requestedStart, "2026-06-01T09:00:00.000Z");
  assert.equal(window.requestedEnd, "2026-06-01T12:00:00.000Z");
  const thin = compareEquivalentWindows({ currentValue: 9000, baselineValue: 100, baselineSamples: 1 });
  assert.equal(thin.unusual, false);
  assert.equal(thin.reason, "insufficient_baseline");
  const unusual = compareEquivalentWindows({ currentValue: 9000, baselineValue: 1000, baselineSamples: 8, currentSamples: 10 });
  assert.equal(unusual.unusual, true);
  const print = largePrintVersusTape({ printValue: 800, tapeValues: [20, 25, 30, 40] });
  assert.equal(print.unusual, true);
  assert.equal(rejectInvalidCandidate({
    id: "unusual_activity:x",
    kind: "unusual_activity",
    measuredValue: 12000,
    metric: "volume_24h_snapshot",
    baseline: 1000,
    baselineSamples: 8,
  }), "snapshot_not_interval");
});

test("news investigation labels temporal association and keeps market identity", async () => {
  const puts = [];
  const result = await investigateNewsToMarket({
    actor: { userId: "u-news" },
    window: { requestedStart: "2026-06-01T12:00:00.000Z", requestedEnd: "2026-06-01T15:00:00.000Z" },
    item: {
      headline: "Fed officials signal a pause",
      source: "Reuters",
      t: Date.parse("2026-06-01T13:00:00.000Z"),
      demo: false,
      markets: [{
        venue: "polymarket",
        title: "Fed decision in June?",
        condition_id: "0xabc",
        price: 0.42,
        price_change: 0.03,
        price_change_window: "since_article",
      }],
    },
    deps: {
      place: false,
      skipHolders: true,
      pickNewsMarkets: async ({ markets }) => markets,
      store: {
        async put(record) {
          puts.push(record);
          return { ...record, datasetId: record.datasetId || "ds-news" };
        },
        async requireOwned() {
          return { ok: false };
        },
      },
      fetchHistoricalData: async () => ({
        datasets: [{
          rows: [
            { timestamp: "2026-06-01T12:50:00.000Z", price: 0.4, size: 10 },
            { timestamp: "2026-06-01T13:10:00.000Z", price: 0.43, size: 12 },
            { timestamp: "2026-06-01T13:20:00.000Z", price: 0.44, size: 11 },
            { timestamp: "2026-06-01T13:30:00.000Z", price: 0.45, size: 9 },
          ],
        }],
      }),
    },
  });
  assert.equal(result.playbookId, "news-to-market-impact");
  assert.equal(result.findings[0].marketId, "0xabc");
  assert.match(result.findings[0].reason, /not causation/);
  assert.match(result.findings[0].reason, /Matched market: Fed decision in June\?/);
  assert.match(result.findings[0].reason, /Matched price change 0\.030/);
  assert.equal(result.findings[0].rows[0].causation, false);
  assert.equal(result.findings[0].rows.length, 1);
  assert.ok(result.tradeDatasetId);
});

test("news investigation measures a trade-tape change when the feed has no labeled price change", async () => {
  const result = await investigateNewsToMarket({
    actor: { userId: "u-news" },
    window: { requestedStart: "2026-06-01T12:00:00.000Z", requestedEnd: "2026-06-01T15:00:00.000Z" },
    item: {
      headline: "Fed officials signal a pause",
      source: "Reuters",
      t: Date.parse("2026-06-01T13:00:00.000Z"),
      demo: false,
      markets: [{ venue: "polymarket", title: "Fed decision in June?", condition_id: "0xabc", price: 0.42, price_change: null }],
    },
    deps: {
      place: false,
      skipHolders: true,
      pickNewsMarkets: async ({ markets }) => markets,
      store: {
        async put(record) {
          return { ...record, datasetId: record.datasetId || "ds-news" };
        },
      },
      fetchHistoricalData: async () => ({
        datasets: [{
          rows: [
            { timestamp: "2026-06-01T12:50:00.000Z", price: 0.4, size: 10 },
            { timestamp: "2026-06-01T13:10:00.000Z", price: 0.43, size: 12 },
            { timestamp: "2026-06-01T13:20:00.000Z", price: 0.44, size: 11 },
          ],
        }],
      }),
    },
  });
  assert.match(result.findings[0].reason, /Matched market: Fed decision in June\?/);
  assert.match(result.findings[0].reason, /trade tape moved from 0\.400 to 0\.440/);
  assert.match(result.findings[0].reason, /Change window: around publication/);
  assert.equal(result.findings[0].rows[0].price_change_window, "around publication");
  assert.match(newsInspectionNote({
    source: "Reuters",
    publishedAt: "2026-06-01T13:00:00.000Z",
    matched: true,
    changeWindow: result.findings[0].rows[0].price_change_window,
  }), /Change window: around publication/);
  assert.equal(/no labeled price change/i.test(result.findings[0].reason), false);
  assert.equal(tradeTapePriceChange([
    { timestamp: "2026-06-01T12:50:00.000Z", price: 0.4 },
    { timestamp: "2026-06-01T13:20:00.000Z", price: 0.44 },
  ], "2026-06-01T13:00:00.000Z").change.toFixed(3), "0.040");
  const mixed = tradeTapePriceChange([
    { timestamp: "2026-06-01T12:50:00.000Z", price: 0.64, outcome: "No" },
    { timestamp: "2026-06-01T12:55:00.000Z", price: 0.36, outcome: "Yes" },
    { timestamp: "2026-06-01T13:10:00.000Z", price: 0.31, outcome: "Yes" },
    { timestamp: "2026-06-01T13:20:00.000Z", price: 0.68, outcome: "No" },
  ], "2026-06-01T13:00:00.000Z");
  assert.equal(mixed.outcome, "Yes");
  assert.equal(mixed.before, 0.36);
  assert.equal(mixed.after, 0.31);
});

test("Pulse findings stay readable and round long fractions", () => {
  const line = shortFindingLine({
    id: "anomaly:polymarket:0xabc",
    kind: "unusual_activity",
    metric: "equivalent_window_activity",
    title: "US x Iran effective ceasefire continues through December 31, 2026?",
    venue: "polymarket",
    measuredValue: 106341.75913125002,
    baseline: 81234.12991,
    reason: "US x Iran effective ceasefire continues through December 31, 2026? traded 106341.75913125002 in the requested window versus 81234.12991 in the preceding equivalent window.",
  });
  assert.match(line, /106341\.76/);
  assert.match(line, /81234\.13/);
  assert.equal(line.includes("106341.75913125002"), false);
  assert.equal(line.includes("…"), false);
});

test("news sheets use human column names and keep the measured change beside the headline", () => {
  const headline = "Israel's military action against Iran hinges on US decision: Report";
  const draft = draftSheetFromDataset({
    record: {
      catalogId: "lychee.newsPulse",
      schema: [
        { id: "headline", title: "headline", type: "text" },
        { id: "venue", title: "venue", type: "text" },
        { id: "price", title: "price", type: "number" },
        { id: "outcome", title: "outcome", type: "text" },
        { id: "price_change", title: "price_change", type: "number" },
        { id: "price_change_window", title: "price_change_window", type: "text" },
        { id: "price_as_of", title: "price_as_of", type: "text" },
      ],
    },
    rows: [{ headline, venue: "polymarket", price: 0.62, outcome: "No", price_change: 0.013, price_change_window: "around publication", price_as_of: "2027-01-01T18:00:00.000Z" }],
    title: "News",
    datasetId: "ds-news-sheet",
  });
  assert.equal(draft.columns.find((column) => column.id === "headline").title, "Headline");
  assert.ok(draft.columns.find((column) => column.id === "headline").width >= headline.length * 7);
  assert.deepEqual(draft.columns.slice(0, 5).map((column) => column.id), ["headline", "price_change", "price_change_window", "price", "outcome"]);
  assert.ok(draft.columns.filter((column) => ["headline", "price_change", "price_change_window", "price", "outcome", "venue"].includes(column.id)).reduce((sum, column) => sum + column.width, 0) <= 1220);
  const presented = presentPulseDocument({
    blocks: {
      tab: [{
        id: "news-sheet",
        type: "sheet",
        title: "News",
        w: 1040,
        columns: draft.columns,
        records: draft.rows,
      }],
    },
  });
  assert.ok((presented.document.blocks.tab.find((block) => block.id === "news-sheet")?.w || 0) >= 1280);
  assert.equal(draftSheetFromDataset({
    record: { catalogId: "lychee.newsPulse", schema: [{ id: "headline", title: "headline", width: 120 }] },
    rows: [{ headline: "Readable headline" }],
    title: "News",
    datasetId: "ds-news-width",
  }).columns.find((column) => column.id === "headline").width >= 480, true);
  assert.equal(draft.columns.find((column) => column.id === "price_change").title, "Price change");
  assert.equal(draft.columns.find((column) => column.id === "price_change_window").title, "Change window");
  assert.equal(draft.columns.find((column) => column.id === "price_as_of").title, "Price as of");
});

test("chat replay drops a transcript that starts with an orphan tool result", () => {
  const replayed = replayableTranscript([
    { role: "tool", tool_call_id: "call_old", content: "partial" },
    { role: "assistant", content: null, tool_calls: [{ id: "call_next", type: "function", function: { name: "data_query", arguments: "{}" } }] },
    { role: "tool", tool_call_id: "call_next", content: "ok" },
    { role: "assistant", content: "Done." },
  ]);
  assert.equal(replayed[0].role, "assistant");
  assert.equal(replayed.some((row) => row.tool_call_id === "call_old"), false);
  assert.equal(replayed.at(-1).content, "Done.");
});

test("news chart annotations keep the headline and a separated print", () => {
  const annotations = newsChartAnnotations({
    publishedAt: "2026-06-01T13:00:00.000Z",
    trades: { findings: [] },
    tradeRows: [
      { timestamp: "2026-06-01T12:50:00.000Z", size: 10 },
      { timestamp: "2026-06-01T13:20:00.000Z", size: 40 },
    ],
  });
  assert.equal(annotations[0].label, "Headline");
  assert.equal(annotations[1].label, "Print");
  assert.equal(annotations[1].x, "2026-06-01T13:20:00.000Z");
});

test("a shared name is not a news match when the headline is not about the market", async () => {
  const photo = "J.D. Vance Shares Family Photo From Thursday Night’s Bengals Game";
  const nomination = {
    venue: "polymarket",
    title: "Will J.D. Vance win the 2028 Republican presidential nomination?",
    condition_id: "0xvance",
    price: 0.35,
    price_change: 0.037,
    price_change_window: "investigation window",
  };
  const kept = await marketsAboutHeadline(photo, [nomination], {
    pickNewsMarkets: async () => [],
  });
  assert.deepEqual(kept, []);
  const result = await investigateNewsToMarket({
    actor: { userId: "u-news" },
    window: { requestedStart: "2026-06-01T12:00:00.000Z", requestedEnd: "2026-06-01T15:00:00.000Z" },
    item: {
      headline: photo,
      source: "The Spun",
      t: Date.parse("2026-06-01T13:00:00.000Z"),
      demo: false,
      markets: [nomination],
    },
    deps: {
      place: false,
      skipHolders: true,
      pickNewsMarkets: async () => [],
      store: {
        async put(record) {
          return { ...record, datasetId: record.datasetId || "ds-news-unmatched" };
        },
      },
      fetchHistoricalData: async () => {
        throw new Error("unmatched headlines must not pull a market tape");
      },
    },
  });
  assert.equal(result.findings[0].marketId, "");
  assert.match(result.findings[0].reason, /market match is unavailable/i);
  assert.equal(/0\.037|trade tape moved/i.test(result.findings[0].reason), false);
  assert.equal(result.findings[0].rows[0].price_change, "");
  assert.equal(result.coverage.label.includes("unavailable"), true);
  assert.equal(result.tradeDatasetId, "");
  const note = newsInspectionNote({
    source: "The Spun",
    publishedAt: "2026-06-01T13:00:00.000Z",
    matched: false,
    changeWindow: "investigation window",
  });
  assert.match(note, /market match is unavailable/i);
  assert.equal(/around publication/i.test(note), false);
  const matchedNote = newsInspectionNote({
    source: "Reuters",
    publishedAt: "2026-06-01T13:00:00.000Z",
    matched: true,
    changeWindow: "investigation window",
  });
  assert.match(matchedNote, /Change window: investigation window/);
  assert.equal(/around publication/i.test(matchedNote), false);
});

test("latest news investigation skips a headline whose feed market is not about it", async () => {
  const live = await investigateLatestNewsToMarket({
    actor: { userId: "u-news" },
    window: { requestedStart: "2026-06-01T12:00:00.000Z", requestedEnd: "2026-06-01T15:00:00.000Z" },
    deps: {
      place: false,
      skipHolders: true,
      pickNewsMarkets: async ({ headline, markets }) => (
        /Fed officials/i.test(headline) ? markets : []
      ),
      getNewsPulseFeed: async () => ({
        demo: false,
        items: [
          {
            headline: "J.D. Vance Shares Family Photo From Thursday Night’s Bengals Game",
            source: "The Spun",
            t: Date.parse("2026-06-01T14:00:00.000Z"),
            markets: [{ venue: "polymarket", title: "Will J.D. Vance win the 2028 Republican presidential nomination?", condition_id: "0xvance", price_change: 0.037 }],
          },
          {
            headline: "Fed officials signal a pause",
            source: "Reuters",
            t: Date.parse("2026-06-01T13:00:00.000Z"),
            markets: [{ venue: "polymarket", title: "Fed decision in June?", condition_id: "0xabc", price_change: 0.03, price_change_window: "since_article" }],
          },
        ],
      }),
      store: {
        async put(record) {
          return { ...record, datasetId: record.datasetId || "ds-news" };
        },
      },
      fetchHistoricalData: async () => ({ datasets: [{ rows: [{ timestamp: "2026-06-01T13:10:00.000Z", price: 0.43, size: 12 }] }] }),
    },
  });
  assert.equal(live.findings[0].marketId, "0xabc");
  assert.match(live.findings[0].title, /Fed officials/);
});

test("the same Iran and Israel headline keeps the same ceasefire match", async () => {
  const headline = "Trump and Israel’s Eisenkot Discuss Iran by Phone Before U.S. Meeting";
  const ceasefire = {
    venue: "polymarket",
    title: "Israel x Iran ceasefire continues through January 31, 2027?",
    condition_id: "0xiran",
  };
  const nomination = {
    venue: "polymarket",
    title: "Will J.D. Vance win the 2028 Republican presidential nomination?",
    condition_id: "0xvance",
  };
  assert.equal(headlineAboutMarket(headline, ceasefire.title), true);
  assert.equal(headlineAboutMarket("J.D. Vance Shares Family Photo From Thursday Night’s Bengals Game", nomination.title), false);
  assert.equal(headlineAboutMarket("Fed officials signal a pause", "Fed decision in June?"), true);
  const disagree = {
    pickNewsMarkets: async () => [],
  };
  const first = await marketsAboutHeadline(headline, [ceasefire], disagree);
  const second = await marketsAboutHeadline(headline, [ceasefire], { pickNewsMarkets: async () => [ceasefire] });
  assert.deepEqual(first.map((row) => row.condition_id), ["0xiran"]);
  assert.deepEqual(second.map((row) => row.condition_id), ["0xiran"]);
  const named = await marketsAboutHeadline(
    "J.D. Vance Shares Family Photo From Thursday Night’s Bengals Game",
    [nomination],
    { pickNewsMarkets: async () => [nomination] },
  );
  assert.deepEqual(named, []);
});

test("Pulse investigates a matched headline when the chosen headline has no market", async () => {
  const result = await investigatePulseNewsItem({
    actor: { userId: "u-news" },
    window: { requestedStart: "2026-06-01T12:00:00.000Z", requestedEnd: "2026-06-01T15:00:00.000Z" },
    item: {
      headline: "J.D. Vance Shares Family Photo From Thursday Night’s Bengals Game",
      source: "The Spun",
      t: Date.parse("2026-06-01T14:00:00.000Z"),
      markets: [{ venue: "polymarket", title: "Will J.D. Vance win the 2028 Republican presidential nomination?", condition_id: "0xvance", price_change: 0.037 }],
    },
    deps: {
      place: false,
      skipHolders: true,
      pickNewsMarkets: async () => [],
      getNewsPulseFeed: async () => ({
        demo: false,
        items: [
          {
            headline: "J.D. Vance Shares Family Photo From Thursday Night’s Bengals Game",
            source: "The Spun",
            t: Date.parse("2026-06-01T14:00:00.000Z"),
            markets: [{ venue: "polymarket", title: "Will J.D. Vance win the 2028 Republican presidential nomination?", condition_id: "0xvance", price_change: 0.037 }],
          },
          {
            headline: "Trump and Israel’s Eisenkot Discuss Iran by Phone Before U.S. Meeting",
            source: "ClashReport",
            t: Date.parse("2026-06-01T13:00:00.000Z"),
            markets: [{ venue: "polymarket", title: "Israel x Iran ceasefire continues through January 31, 2027?", condition_id: "0xiran", price_change: 0.01, price_change_window: "since_article" }],
          },
        ],
      }),
      store: {
        async put(record) {
          return { ...record, datasetId: record.datasetId || "ds-pulse-news" };
        },
      },
      fetchHistoricalData: async () => ({ datasets: [{ rows: [{ timestamp: "2026-06-01T13:10:00.000Z", price: 0.22, size: 12 }] }] }),
    },
  });
  assert.equal(result.findings[0].marketId, "0xiran");
  assert.match(result.findings[0].title, /Eisenkot/);
  assert.equal(/market match is unavailable/i.test(result.findings[0].reason), false);
});

test("anomaly chat states the measured window comparison even when the ratio is not unusual", async () => {
  const puts = [];
  const result = await investigateMarketAnomaly({
    actor: { userId: "u-anomaly" },
    window: { requestedStart: "2026-06-01T12:00:00.000Z", requestedEnd: "2026-06-01T15:00:00.000Z" },
    market: { venue: "polymarket", marketId: "0xabc", conditionId: "0xabc", title: "Ceasefire market" },
    deps: {
      place: false,
      store: {
        async put(record) {
          puts.push(record);
          return { ...record, datasetId: record.datasetId || "ds-anomaly" };
        },
      },
      fetchHistoricalData: async ({ start_utc }) => {
        const current = String(start_utc || "").startsWith("2026-06-01T12:00:00");
        const rows = current
          ? [
              { timestamp: "2026-06-01T12:10:00.000Z", price: 0.5, size: 200 },
              { timestamp: "2026-06-01T13:10:00.000Z", price: 0.5, size: 200 },
              { timestamp: "2026-06-01T14:10:00.000Z", price: 0.5, size: 200 },
              { timestamp: "2026-06-01T14:40:00.000Z", price: 0.5, size: 40 },
            ]
          : [
              { timestamp: "2026-06-01T09:10:00.000Z", price: 0.5, size: 160 },
              { timestamp: "2026-06-01T10:10:00.000Z", price: 0.5, size: 160 },
              { timestamp: "2026-06-01T11:10:00.000Z", price: 0.5, size: 160 },
              { timestamp: "2026-06-01T11:40:00.000Z", price: 0.5, size: 40 },
            ];
        return { datasets: [{ rows }] };
      },
    },
  });
  assert.equal(result.comparison.unusual, false);
  assert.match(result.findings[0].reason, /traded 320\.00 in the requested window versus 260\.00 in the preceding equivalent window/);
  assert.equal(/specify the time window|ask for a window/i.test(result.findings[0].reason), false);
  assert.equal(result.findings[0].rows[0].ratio, 1.23);
  const sheetRows = puts.find((record) => record.rows?.some((row) => row.ratio != null))?.rows || [];
  assert.ok(sheetRows.length > 1);
  assert.equal(sheetRows.every((row) => row.ratio === 1.23), true);
  assert.equal(sheetRows.every((row) => row.reason === "Within the prior window"), true);
  assert.equal(plainAnomalyReason("within_baseline"), "Within the prior window");
  const pulse = await investigateMarketAnomaly({
    actor: { userId: "u-anomaly" },
    window: { requestedStart: "2026-06-01T12:00:00.000Z", requestedEnd: "2026-06-01T15:00:00.000Z" },
    market: { venue: "polymarket", marketId: "0xabc", conditionId: "0xabc", title: "Ceasefire market large execution" },
    projectId: "project-1",
    tabId: "tab-1",
    deps: {
      requireUnusual: true,
      place: true,
      workspaceStore: {
        async get() { return { revision: 1, document: { blocks: {} } }; },
      },
      store: {
        async put(record) {
          return { ...record, datasetId: record.datasetId || "ds-anomaly-pulse" };
        },
      },
      fetchHistoricalData: async ({ start_utc }) => {
        const current = String(start_utc || "").startsWith("2026-06-01T12:00:00");
        const rows = current
          ? [
              { timestamp: "2026-06-01T12:10:00.000Z", price: 0.5, size: 200 },
              { timestamp: "2026-06-01T13:10:00.000Z", price: 0.5, size: 200 },
              { timestamp: "2026-06-01T14:10:00.000Z", price: 0.5, size: 200 },
              { timestamp: "2026-06-01T14:40:00.000Z", price: 0.5, size: 40 },
            ]
          : [
              { timestamp: "2026-06-01T09:10:00.000Z", price: 0.5, size: 160 },
              { timestamp: "2026-06-01T10:10:00.000Z", price: 0.5, size: 160 },
              { timestamp: "2026-06-01T11:10:00.000Z", price: 0.5, size: 160 },
              { timestamp: "2026-06-01T11:40:00.000Z", price: 0.5, size: 40 },
            ];
        return { datasets: [{ rows }] };
      },
    },
  });
  assert.equal(pulse.comparison.unusual, false);
  assert.deepEqual(pulse.findings, []);
  assert.deepEqual(pulse.placed, []);
  assert.equal(
    /large print/i.test(shortFindingLine({
      kind: "unusual_activity",
      metric: "equivalent_window_activity",
      id: "anomaly:polymarket:0xabc",
      title: "Ceasefire market large execution",
      measuredValue: 320,
      baseline: 260,
    })),
    false,
  );
});

test("anomaly chat uses the matched news market already on the open tab", async () => {
  const results = await runChatResearchPlaybooks({
    actor: { userId: "u-anomaly" },
    requestText: "Is trading on this market unusual compared with the previous window of the same length?",
    projectId: "project-1",
    tabId: "tab-1",
    deps: {
      place: false,
      workspaceStore: {
        async get() {
          return {
            document: {
              blocks: {
                "tab-1": [{
                  type: "sheet",
                  title: "Iran headline",
                  records: [{
                    headline: "Trump and Israel discuss Iran",
                    market: "Israel x Iran ceasefire continues through January 4, 2027?",
                    marketId: "0xabc",
                    venue: "polymarket",
                  }],
                }],
              },
            },
          };
        },
      },
      store: {
        async put(record) {
          return { ...record, datasetId: record.datasetId || "ds-anomaly-tab" };
        },
      },
      fetchHistoricalData: async ({ start_utc }) => {
        const current = Date.parse(start_utc) > Date.now() - 30 * 3600000;
        const rows = [1, 2, 3, 4].map((hour) => ({
          timestamp: new Date(Date.parse(start_utc) + hour * 3600000).toISOString(),
          price: 0.5,
          size: current ? 200 : 80,
        }));
        return { datasets: [{ rows }] };
      },
    },
  });
  assert.equal(results[0].playbookId, "market-anomaly-investigation");
  assert.match(results[0].findings[0].reason, /requested window versus/);
  assert.equal(/Name a market/i.test(results[0].coverage?.label || ""), false);
});

test("ordinary chat can request the three research playbooks", () => {
  assert.equal(chatResearchIntent("Investigate the latest news headlines").news, true);
  assert.equal(chatResearchIntent("Is trading on this market unusual compared with the previous window of the same length?").anomaly, true);
  assert.equal(chatResearchIntent("Are Kalshi and Polymarket pricing the same event differently?").crossVenue, true);
});

test("live planner tool plans are checked against the capability registry", () => {
  const bad = validatePlannerToolPlan([{ id: "a", capabilityId: "research.invent_data", args: {} }]);
  assert.equal(bad.ok, false);
  const good = validatePlannerToolPlan([{ id: "a", capabilityId: "data.query", args: { sourceId: "lychee.newsPulse" } }]);
  assert.equal(good.ok, true);
});

test("latest news investigation uses a live headline and skips demo coverage", async () => {
  const demo = await investigateLatestNewsToMarket({
    actor: { userId: "u-news" },
    deps: { place: false, getNewsPulseFeed: async () => ({ demo: true, items: [{ headline: "Demo", demo: true }] }) },
  });
  assert.equal(demo.status, "unavailable");
  const live = await investigateLatestNewsToMarket({
    actor: { userId: "u-news" },
    window: { requestedStart: "2026-06-01T12:00:00.000Z", requestedEnd: "2026-06-01T15:00:00.000Z" },
    deps: {
      place: false,
      skipHolders: true,
      pickNewsMarkets: async ({ markets }) => markets,
      getNewsPulseFeed: async () => ({
        demo: false,
        items: [{
          headline: "Fed officials signal a pause",
          source: "Reuters",
          t: Date.parse("2026-06-01T13:00:00.000Z"),
          markets: [{ venue: "polymarket", title: "Fed decision in June?", condition_id: "0xabc", price_change: 0.03, price_change_window: "since_article" }],
        }],
      }),
      store: {
        async put(record) {
          return { ...record, datasetId: record.datasetId || "ds-news" };
        },
      },
      fetchHistoricalData: async () => ({ datasets: [{ rows: [{ timestamp: "2026-06-01T13:10:00.000Z", price: 0.43, size: 12 }] }] }),
    },
  });
  assert.equal(live.findings[0].marketId, "0xabc");
});

test("news catalog ids resolve and data.query can retrieve matched headlines", async () => {
  assert.equal(describeCatalogSource("lychee.newsPulse").found, true);
  assert.equal(describeCatalogSource("lychee_news_headlines").id, "lychee.newsPulse");
  assert.equal(describeCatalogSource("news.archive").found, true);
  const missingQuery = await executeDataCapability({
    schemaVersion: JARVIS_CONTRACT_VERSION,
    capabilityId: "data.query",
    operationId: "news-archive-query",
    actor: { userId: "u-news", schemaVersion: JARVIS_CONTRACT_VERSION },
    args: { sourceId: "news.archive" },
  }, {
    store: {
      async put(record) {
        return { ...record, datasetId: "ds-archive", revision: 1 };
      },
    },
  });
  assert.equal(missingQuery.status, "needs_clarification");
  const feed = await executeDataCapability({
    schemaVersion: JARVIS_CONTRACT_VERSION,
    capabilityId: "data.query",
    operationId: "news-pulse-query",
    actor: { userId: "u-news", schemaVersion: JARVIS_CONTRACT_VERSION },
    args: { sourceId: "lychee_news_headlines", limit: 5 },
  }, {
    store: {
      async put(record) {
        return { ...record, datasetId: "ds-pulse-news", revision: 1, rowCount: record.rows.length };
      },
    },
    pullNewsSource: async () => ({
      meta: { id: "lychee.newsPulse", venue: "news" },
      title: "Lychee News headlines",
      rows: [{ headline: "Fed officials signal a pause", source: "Reuters", publishedAt: "2026-06-01T13:00:00.000Z", marketId: "0xabc" }],
    }),
  });
  assert.equal(feed.status, "success");
  assert.equal(feed.data.preview[0].marketId, "0xabc");
});

test("Pulse shortlist prefers news when headlines exist", () => {
  const choices = deterministicPulseChoice({
    coverage: { news: { ok: true } },
    shortlist: [
      { id: "n1", kind: "breaking_news", title: "Headline" },
      { id: "v1", kind: "volume_snapshot", title: "Volume leader" },
    ],
  });
  assert.equal(choices[0].playbookId, "news-to-market-impact");
});

test("Pulse presentation pinned to one tab leaves older briefings intact", () => {
  const presented = presentPulseDocument({
    active_tab_id: "tab-new",
    blocks: {
      "tab-old": [
        { id: "h1", type: "text", title: "Jarvis Pulse", body: "Old window", textVariant: "heading", x: 0, y: 0, w: 100, h: 40 },
        { id: "s1", type: "text", title: "What stands out", body: "Manual edit stays.", x: 0, y: 50, w: 100, h: 40 },
      ],
      "tab-new": [
        { id: "h2", type: "text", title: "Jarvis Pulse", body: "New window", textVariant: "heading", x: 0, y: 0, w: 100, h: 40 },
        { id: "s2", type: "text", title: "What stands out", body: "polymarket_volume: 24h volume snapshot", x: 0, y: 50, w: 100, h: 40 },
      ],
    },
  }, {
    tabId: "tab-new",
    coverage: { polymarket_volume: { ok: true, label: "24h volume snapshot" } },
    window: { kind: "first_visit", lookbackHours: 24, requestedStart: "2026-05-31T15:00:00.000Z", requestedEnd: "2026-06-01T15:00:00.000Z" },
    findings: [{ id: "f", title: "Fed", metric: "headline", kind: "breaking_news" }],
  });
  assert.equal(presented.document.blocks["tab-old"].find((block) => block.id === "s1").body, "Manual edit stays.");
  assert.equal(presented.document.blocks["tab-old"].find((block) => block.id === "h1").body, "Old window");
});

test("an open dashboard investigation places a sheet unless the user asked for chat only", () => {
  const missing = missingDashboardOutputs({
    userText: "Investigate the latest news headlines and how they related to market prices around publication.",
    context: { projectId: "proj-1", tabId: "welcome" },
    receipts: [{ capabilityId: "data.query", status: "success", data: { datasetId: "ds-news" } }],
    datasets: [{ datasetId: "ds-news" }],
  });
  assert.equal(missing.datasetId, "ds-news");
  assert.equal(missing.needSheet, true);
});

test("open dashboard placement uses the live tab, not a page id or an older briefing tab", () => {
  const bound = bindOpenDashboardArgs("sheets.create", { projectId: "proj-1", tabId: "tab-old", datasetId: "ds-1" }, { projectId: "proj-1", tabId: "welcome:tab-live" });
  assert.equal(bound.tabId, "tab-live");
});

test("native sheet charts keep a saved design so headline annotations can persist", () => {
  const saved = sanitizeWorkspaceDashboard({
    name: "Pulse",
    active_tab_id: "welcome",
    tabs: [{ id: "welcome", name: "Welcome" }],
    blocks: {
      welcome: [{
        id: "chart-1",
        type: "chart",
        source: "sheet-chart",
        sourceSheetId: "sheet-1",
        chartView: "trade-line",
        title: "Trades chart",
        chartDesign: {
          type: "line",
          style: "default",
          mapping: {},
          options: { annotations: [{ id: "a1", sourceId: "sheet-1", x: "2027-01-01T17:28:49.000Z", label: "Headline", mode: "rows", rows: [], columns: [], cells: [], values: [] }] },
        },
      }],
    },
  });
  assert.equal(saved.blocks.welcome[0].chartDesign.options.annotations[0].label, "Headline");
});

test("saved sheets without client confirmation are not visible success", () => {
  const receipts = [{
    capabilityId: "sheets.create",
    status: "partial",
    data: { rowCount: 4, clientApplied: false, sheetId: "s1" },
  }];
  assert.equal(receiptsHaveVisibleSheet(receipts), false);
  assert.deepEqual(placementVisibility(receipts), { researched: true, persisted: true, visible: false });
});
