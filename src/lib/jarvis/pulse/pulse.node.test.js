import test from "node:test";
import assert from "node:assert/strict";
import { resolveBriefingWindow, coverageDoesNotAdvanceOnFailure } from "./window.js";
import { candidatePassesPreferences, parsePreferenceUtterance, sanitizePulsePreferences } from "./preferences.js";
import { labeledVolumeSnapshotCandidate, priceChangeCandidate, selectFindings } from "./candidates.js";
import { formatBriefingWindow } from "./window.js";
import { kalshiTradeNotional, largeExecutionCandidate } from "./research.js";
import { PULSE_SCORE_WEIGHTS } from "./config.js";
import { resetPulseMemoryStore, savePulsePreferences, loadPulsePreferences, claimPulseBriefing } from "./store.js";
import { acquirePulseObservations } from "./acquire.js";
import { resolvePulseLanding, runPulseBriefing } from "./briefing.js";
import { canvasHasOverlap, fittedTextHeight, formatCoverageLines, humanizePulseTimestamps, orderSnapshotRows, presentPulseDocument } from "./presentation.js";
import { marketFromPulseRows, pulseBriefingContextText, pulseFollowUpAsksForFirstMarket } from "./reference.js";
import { createMemoryWorkspaceStore } from "../workspace/store.js";
import { createMemoryStore } from "../core/stores/memory.js";
import { createCreditService } from "../core/credits.js";
import { fixtureActor } from "../workspace/testHelpers.js";

test("first visit window is the previous 24 hours ending at the captured UTC time", () => {
  const now = new Date("2026-06-01T15:00:00.000Z");
  const window = resolveBriefingWindow({ now });
  assert.equal(window.kind, "first_visit");
  assert.equal(window.requestedEnd, "2026-06-01T15:00:00.000Z");
  assert.equal(window.requestedStart, "2026-05-31T15:00:00.000Z");
});

test("returning visit uses the prior interactive time, not a silent 24h window", () => {
  const window = resolveBriefingWindow({
    now: new Date("2026-06-01T14:00:00.000Z"),
    lastInteractiveAt: "2026-06-01T11:00:00.000Z",
  });
  assert.equal(window.kind, "returning");
  assert.equal(window.requestedStart, "2026-06-01T11:00:00.000Z");
  assert.equal(window.requestedEnd, "2026-06-01T14:00:00.000Z");
  assert.equal(window.lookbackHours, 3);
});

test("a source failure does not advance its coverage watermark", () => {
  const previous = { asOf: "2026-06-01T11:00:00.000Z" };
  assert.deepEqual(coverageDoesNotAdvanceOnFailure(previous, { ok: false }), previous);
});

test("NYC weather Polymarket preference excludes NFL and Kalshi fixtures", () => {
  const prefs = sanitizePulsePreferences(parsePreferenceUtterance("Only NYC weather on Polymarket"));
  const weather = {
    title: "NYC weather high temp",
    venue: "polymarket",
    category: "weather",
    location: "NYC weather",
    tags: ["NYC weather"],
  };
  const nfl = { title: "NFL winner", venue: "polymarket", category: "sports", tags: ["NFL"] };
  const kalshi = { title: "NYC weather", venue: "kalshi", category: "weather", tags: ["NYC weather"] };
  assert.equal(candidatePassesPreferences(weather, prefs), true);
  assert.equal(candidatePassesPreferences(nfl, prefs), false);
  assert.equal(candidatePassesPreferences(kalshi, prefs), false);
});

test("24h snapshot is labeled and is not treated as 3h interval volume", () => {
  const candidate = labeledVolumeSnapshotCandidate(
    { question: "Fixture market", volume24hr: 12000, conditionId: "m1" },
    { venue: "polymarket", windowHours: 24, asOf: "2026-06-01T14:00:00.000Z" },
  );
  assert.equal(candidate.metric, "volume_24h_snapshot");
  assert.match(candidate.reason, /snapshot/);
  const selected = selectFindings(
    [
      candidate,
      labeledVolumeSnapshotCandidate(
        { question: "NFL", volume24hr: 999999, conditionId: "nfl", category: "sports" },
        { venue: "kalshi", windowHours: 24, asOf: "2026-06-01T14:00:00.000Z" },
      ),
    ],
    { prefs: sanitizePulsePreferences(parsePreferenceUtterance("Only NYC weather on Polymarket")), personalized: true },
  );
  assert.equal(selected.length, 0);
});

test("score weights stay at the documented defaults", () => {
  assert.equal(PULSE_SCORE_WEIGHTS.significance, 0.35);
  assert.equal(PULSE_SCORE_WEIGHTS.recency, 0.2);
  assert.equal(PULSE_SCORE_WEIGHTS.relevance, 0.25);
  assert.equal(PULSE_SCORE_WEIGHTS.dataQuality, 0.15);
  assert.equal(PULSE_SCORE_WEIGHTS.novelty, 0.05);
});

test("preferences persist in the fixture memory store", async () => {
  resetPulseMemoryStore();
  const saved = await savePulsePreferences("user-pulse-1", parsePreferenceUtterance("Only NYC weather on Polymarket"));
  const loaded = await loadPulsePreferences("user-pulse-1");
  assert.equal(saved.exchanges[0].id, "polymarket");
  assert.equal(loaded.locations[0].label, "NYC weather");
});

test("personalized acquisition lists weather events and does not rank the global board", async () => {
  const calls = [];
  const prefs = sanitizePulsePreferences(parsePreferenceUtterance("Only NYC weather on Polymarket"));
  const result = await acquirePulseObservations({
    window: { requestedEnd: "2026-06-01T14:00:00.000Z", lookbackHours: 24 },
    prefs,
    actor: { userId: "user-pulse-nyc" },
    deps: {
      store: {
        async put(record) {
          return { ...record, rowCount: record.rows.length };
        },
      },
      fetchJson: async (url) => {
        calls.push(url);
        if (String(url).includes("/events")) {
          return [
            {
              title: "NYC high temperature",
              slug: "nyc-high",
              tags: [{ slug: "weather", label: "Weather" }],
              markets: [{ conditionId: "0xnyc", question: "Highest temperature in NYC above 90", volume24hr: 8000 }],
            },
            {
              title: "Miami high temperature",
              slug: "miami-high",
              tags: [{ slug: "weather", label: "Weather" }],
              markets: [{ conditionId: "0xmia", question: "Highest temperature in Miami above 90", volume24hr: 9000 }],
            },
          ];
        }
        throw new Error(`unexpected url ${url}`);
      },
      getNewsPulseFeed: async () => ({ items: [], demo: false }),
      listWatches: async () => [],
    },
  });
  assert.equal(calls.some((url) => String(url).includes("tag_slug=weather")), true);
  assert.equal(calls.some((url) => /\/markets(\?|$)/.test(String(url))), false);
  assert.equal(result.candidates.some((row) => /NYC/i.test(row.title)), true);
  assert.equal(result.candidates.some((row) => /Miami/i.test(row.title)), false);
  const selected = selectFindings(result.candidates, { prefs, personalized: true });
  assert.ok(selected.length >= 1);
  assert.equal(selected[0].datasetRefs.length, 1);
});

test("fixture acquisition does not call live providers", async () => {
  const result = await acquirePulseObservations({
    window: { requestedEnd: "2026-06-01T14:00:00.000Z", lookbackHours: 3 },
    prefs: {},
    actor: { userId: "user-pulse-1" },
    deps: {
      fixtureCandidates: [{ id: "fixture-1", kind: "volume_snapshot" }],
      fixtureCoverage: { fixture: { ok: true } },
    },
  });
  assert.equal(result.live, false);
  assert.equal(result.candidates[0].id, "fixture-1");
});

test("fixture briefing places native sheets from labeled snapshots and does not call live providers", async () => {
  resetPulseMemoryStore();
  const workspaceStore = createMemoryWorkspaceStore();
  const actor = fixtureActor({ userId: "pulse-fixture-user", authorizedProjectIds: [] });
  const project = await workspaceStore.insert({
    actor,
    document: { name: "Jarvis Pulse", welcome_removed: true },
  });
  actor.authorizedProjectIds = [project.projectId];
  const rows = [
    { title: "Fixture NYC weather", venue: "polymarket", volume24hr: 12000, conditionId: "m-weather", category: "weather" },
    { title: "Fixture NFL", venue: "kalshi", volume24hr: 999999, conditionId: "m-nfl", category: "sports" },
  ];
  const result = await runPulseBriefing({
    actor,
    projectId: project.projectId,
    generation: 1,
    deps: {
      claim: false,
      skipPersist: true,
      skipCredits: true,
      persistDatasets: true,
      workspaceStore,
      preferences: {
        enabled: true,
        defaultLanding: "pulse",
        exchanges: [{ id: "polymarket", label: "Polymarket" }],
        locations: [{ id: "nyc", label: "NYC weather" }],
        categories: [{ id: "weather", label: "weather" }],
        version: 2,
      },
      visit: { lastInteractiveAt: null, coverageWatermarks: {}, currentGeneration: 0 },
      fixtureCandidates: rows.map((row, index) => ({
        id: `fixture-${index}`,
        kind: "volume_snapshot",
        category: row.category,
        venue: row.venue,
        marketId: row.conditionId,
        title: row.title,
        timestamp: "2026-06-01T15:00:00.000Z",
        metric: "volume_24h_snapshot",
        measuredValue: row.volume24hr,
        units: "usd_volume",
        completeness: "snapshot",
        reason: `${row.title} labeled 24h snapshot`,
        snapshotLabel: "24h volume snapshot",
        tags: [row.category, row.title],
        rows: [row],
      })),
      fixtureCoverage: { fixture: { ok: true, asOf: "2026-06-01T15:00:00.000Z" } },
      now: new Date("2026-06-01T15:00:00.000Z"),
    },
  });
  assert.equal(result.findings.length, 1);
  assert.equal(result.findings[0].finding.title, "Fixture NYC weather");
  assert.equal(result.findings.some((row) => /NFL/i.test(row.finding.title)), false);
  assert.match(result.window.label, /24 hours/);
  assert.ok(result.findings[0].datasetId);
  assert.ok(result.findings[0].rowCount >= 1);
  const saved = await workspaceStore.get(project.projectId);
  const blocks = Object.values(saved.document.blocks || {}).flat();
  assert.ok(blocks.some((block) => block.type === "text" && /NYC weather/.test(block.title || block.body || "")));
  const sheet = blocks.find((block) => block.type === "sheet");
  assert.ok(sheet);
  assert.equal(sheet.datasetId, result.findings[0].datasetId);
  assert.ok((sheet.records || []).length >= 1);
  assert.equal(sheet.integrationId, "polymarket");
  assert.equal(blocks.some((block) => /polymarket_volume|lychee\.newsPulse|kalshi_volume/.test(String(block.body || ""))), false);
  const activeBlocks = saved.document.blocks[saved.document.active_tab_id] || blocks;
  assert.equal(canvasHasOverlap(activeBlocks), false);
  const heading = activeBlocks.find((block) => block.title === "Jarvis Pulse");
  assert.ok(heading);
  assert.equal(heading.textTheme?.fontSize, "lg");
  assert.match(heading.body, /24 hours/);
  assert.ok(sheet.dataset);
});

test("lifetime volume is not used for a 24h snapshot candidate", () => {
  const missing = labeledVolumeSnapshotCandidate(
    { question: "Lifetime only", volume: 999999, volumeNum: 999999, conditionId: "life" },
    { venue: "polymarket", windowHours: 24, asOf: "2026-06-01T14:00:00.000Z" },
  );
  assert.equal(missing, null);
  const labeled = labeledVolumeSnapshotCandidate(
    { question: "Windowed", volume: 1, volume24hr: 12000, conditionId: "win" },
    { venue: "polymarket", windowHours: 24, asOf: "2026-06-01T14:00:00.000Z" },
  );
  assert.equal(labeled.measuredValue, 12000);
});

test("volume and price-change observations about the same market can both be selected", () => {
  const volume = labeledVolumeSnapshotCandidate(
    { question: "Shared market", volume24hr: 50000, conditionId: "shared" },
    { venue: "polymarket", windowHours: 24, asOf: "2026-06-01T14:00:00.000Z" },
  );
  const change = priceChangeCandidate(
    { question: "Shared market", oneDayPriceChange: 0.12, conditionId: "shared" },
    { venue: "polymarket", asOf: "2026-06-01T14:00:00.000Z" },
  );
  const selected = selectFindings([volume, change], { prefs: {}, personalized: false, max: 5 });
  assert.equal(selected.some((row) => row.kind === "volume_snapshot"), true);
  assert.equal(selected.some((row) => row.metric === "oneDayPriceChange"), true);
});

test("a failed Pulse briefing starts a new generation on the next login", async () => {
  const landing = await resolvePulseLanding({
    actor: { userId: "u-failed" },
    deps: {
      visit: {
        lastInteractiveAt: new Date().toISOString(),
        currentGeneration: 2,
        pulseProjectId: "pulse-project",
      },
      preferences: { enabled: true, defaultLanding: "pulse", version: 1 },
      briefing: {
        generation: 3,
        projectId: "pulse-project",
        status: "failed",
        preferenceVersion: 1,
      },
      workspaceStore: {
        list: async () => [{ projectId: "pulse-project", name: "Jarvis Pulse", userId: "u-failed" }],
        get: async () => ({ projectId: "pulse-project", userId: "u-failed", revision: 1, document: { name: "Jarvis Pulse", blocks: {} } }),
      },
    },
  });
  assert.equal(landing.generation, 4);
  assert.equal(landing.resume, false);
});

test("human briefing window does not lead with a raw ISO heading", () => {
  const window = {
    kind: "first_visit",
    lookbackHours: 24,
    requestedStart: "2026-05-31T15:00:00.000Z",
    requestedEnd: "2026-06-01T15:00:00.000Z",
  };
  const label = formatBriefingWindow(window, "UTC");
  assert.match(label, /Previous 24 hours/);
  assert.equal(label.startsWith("2026-"), false);
});

test("Kalshi large execution uses contract count and dollar notional from source fields", () => {
  const notion = kalshiTradeNotional({ count_fp: 800, yes_price_dollars: 0.42 });
  assert.equal(notion.contracts, 800);
  assert.equal(notion.usd, 336);
  const candidate = largeExecutionCandidate(
    {
      venue: "kalshi",
      marketId: "KXTEST",
      marketTitle: "Fixture",
      timestamp: "2026-06-01T14:00:00.000Z",
      contracts: 800,
      usdNotional: 336,
      side: "yes",
    },
    {
      asOf: "2026-06-01T15:00:00.000Z",
      window: { requestedStart: "2026-06-01T12:00:00.000Z", requestedEnd: "2026-06-01T15:00:00.000Z" },
      tapeValues: [20, 30, 40, 50],
    },
  );
  assert.equal(candidate.kind, "large_execution");
  const lone = largeExecutionCandidate(
    {
      venue: "kalshi",
      marketId: "KXTEST",
      marketTitle: "Fixture",
      timestamp: "2026-06-01T14:00:00.000Z",
      contracts: 800,
      usdNotional: 336,
    },
    { asOf: "2026-06-01T15:00:00.000Z", window: { requestedStart: "2026-06-01T12:00:00.000Z", requestedEnd: "2026-06-01T15:00:00.000Z" } },
  );
  assert.equal(lone, null);
  assert.match(candidate.uncertainty, /not an exchange-wide scan/);
});

test("public rank cache does not reuse another user's dataset id", async () => {
  const { resetPulseObservationCache, acquirePulseObservations } = await import("./acquire.js");
  resetPulseObservationCache();
  const puts = [];
  const store = {
    async put(record) {
      puts.push(record);
      return { ...record, rowCount: record.rows.length };
    },
  };
  const rankMarkets = async () => ({
    data: {
      exact: [{
        venue: "polymarket",
        rows: [{ question: "Shared snapshot", volume24hr: 1000, conditionId: "m-share", oneDayPriceChange: 0.01 }],
        coverage: { complete: true },
        source: "fixture-rank",
      }],
      qualifiedAlternatives: [],
    },
  });
  const deps = {
    store,
    rankMarkets,
    liveResearch: false,
    getNewsPulseFeed: async () => ({ items: [], demo: false }),
    listWatches: async () => [],
  };
  const first = await acquirePulseObservations({
    window: { requestedEnd: "2026-06-01T14:00:00.000Z", lookbackHours: 24 },
    prefs: {},
    actor: { userId: "user-a" },
    deps,
  });
  const second = await acquirePulseObservations({
    window: { requestedEnd: "2026-06-01T14:00:00.000Z", lookbackHours: 24 },
    prefs: {},
    actor: { userId: "user-b" },
    deps,
  });
  const firstId = first.coverage.polymarket_volume.datasetId;
  const secondId = second.coverage.polymarket_volume.datasetId;
  assert.ok(firstId);
  assert.ok(secondId);
  assert.notEqual(firstId, secondId);
  assert.equal(puts.every((row) => row.userId === "user-a" || row.userId === "user-b"), true);
});

test("personalized Kalshi acquisition uses series category and does not fall back to featured ranking", async () => {
  const prefs = sanitizePulsePreferences({
    exchanges: [{ id: "kalshi", label: "Kalshi" }],
    categories: [{ id: "weather", label: "weather" }],
    locations: [{ id: "nyc", label: "NYC weather" }],
  });
  const result = await acquirePulseObservations({
    window: { requestedEnd: "2026-06-01T14:00:00.000Z", lookbackHours: 24 },
    prefs,
    actor: { userId: "user-pulse-kalshi" },
    deps: {
      liveResearch: false,
      store: {
        async put(record) {
          return { ...record, rowCount: record.rows.length };
        },
      },
      fetchKalshiSeries: async ({ category }) => {
        assert.equal(category, "Climate & Weather");
        return { series: [{ ticker: "KXHIGHNY", title: "NYC high", category: "Climate & Weather", volume_fp: 10 }] };
      },
      fetchKalshiLiveMarketsPage: async () => ({
        rows: [{ ticker: "KXHIGHNY-26JUN01", title: "NYC weather high temp", yes_sub_title: "NYC weather high temp", volume_24h_fp: 4400 }],
      }),
      fetchJson: async (url) => {
        if (String(url).includes("/events")) return [];
        throw new Error(`unexpected url ${url}`);
      },
      getNewsPulseFeed: async () => ({ items: [], demo: false }),
      listWatches: async () => [],
    },
  });
  assert.equal(result.coverage.kalshi_volume.ok, true);
  assert.equal(result.candidates.some((row) => /NYC/i.test(row.title)), true);
  assert.match(result.coverage.kalshi_volume.label, /not described as exchange-wide|series/i);
});

test("zero-credit fixture refuses provider work and does not settle a debit", async () => {
  const store = createMemoryStore();
  const credits = createCreditService({ store });
  const actor = { userId: "pulse-zero-credit", isOwner: false };
  await store.putAccount(actor.userId, { userId: actor.userId, balance: 0, reserved: 0, unlimited: false, lifetimeSpent: 0 });
  const reserved = await credits.reserve({
    actor,
    operationId: "pulse:pulse-zero-credit:1",
    idempotencyKey: "pulse:pulse-zero-credit:1",
    capability: { id: "pulse.briefing", usageCategory: "sample" },
    estimatedCredits: 8,
  });
  assert.equal(reserved.ok, false);
  assert.equal(reserved.code, "CREDITS_EXHAUSTED");
  const account = await store.getAccount(actor.userId);
  assert.equal(account.balance, 0);
  assert.equal(account.lifetimeSpent || 0, 0);
});

test("funded fixture reservation is idempotent and rejects a payload mismatch", async () => {
  const store = createMemoryStore();
  const credits = createCreditService({ store });
  const actor = { userId: "pulse-funded", isOwner: false };
  await store.putAccount(actor.userId, { userId: actor.userId, balance: 20, reserved: 0, unlimited: false, lifetimeSpent: 0 });
  const first = await credits.reserve({
    actor,
    operationId: "pulse:pulse-funded:1",
    idempotencyKey: "pulse:pulse-funded:1",
    capability: { id: "pulse.briefing", usageCategory: "sample" },
    estimatedCredits: 8,
  });
  assert.equal(first.ok, true);
  const replay = await credits.reserve({
    actor,
    operationId: "pulse:pulse-funded:1",
    idempotencyKey: "pulse:pulse-funded:1",
    capability: { id: "pulse.briefing", usageCategory: "sample" },
    estimatedCredits: 8,
  });
  assert.equal(replay.ok, true);
  assert.equal(replay.replay, true);
  const mismatch = await credits.reserve({
    actor,
    operationId: "pulse:pulse-funded:1",
    idempotencyKey: "pulse:pulse-funded:other",
    capability: { id: "pulse.briefing", usageCategory: "sample" },
    estimatedCredits: 8,
  });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.code, "IDEMPOTENCY_PAYLOAD_MISMATCH");
  await credits.settle({ actor, operationId: "pulse:pulse-funded:1", actualCredits: 2 });
  const account = await store.getAccount(actor.userId);
  assert.equal(account.lifetimeSpent, 2);
});

test("claim mismatch is rejected for the same generation", async () => {
  resetPulseMemoryStore();
  try {
    const dbConnect = (await import("@/lib/dbConnect")).default;
    await dbConnect();
    const { JarvisPulseBriefing } = await import("@/models/JarvisPulseState");
    await JarvisPulseBriefing.deleteMany({ userId: "u1" });
  } catch {
    /* memory fallback */
  }
  const first = await claimPulseBriefing({
    userId: "u1",
    generation: 1,
    projectId: "p1",
    idempotencyKey: "pulse:u1:1",
    window: { kind: "first_visit" },
    preferenceVersion: 1,
  });
  assert.equal(first.claimed, true);
  const mismatch = await claimPulseBriefing({
    userId: "u1",
    generation: 1,
    projectId: "p2",
    idempotencyKey: "pulse:u1:1",
    window: { kind: "first_visit" },
    preferenceVersion: 1,
  });
  assert.equal(mismatch.claimed, false);
  assert.equal(mismatch.mismatch, true);
});

test("Pulse coverage lines use human source names and a readable layout", () => {
  const lines = formatCoverageLines({
    polymarket_volume: { ok: true, label: "24h volume snapshot" },
    news: { ok: true, source: "lychee.newsPulse" },
    kalshi_volume: { ok: true, label: "Kalshi featured pool, not exchange-wide" },
    cross_venue: { ok: false, label: "No matched pair had comparable prices" },
  });
  assert.deepEqual(lines, [
    "Polymarket volume: 24h snapshot, not this window",
    "News: headlines available",
    "Kalshi volume: featured pool, not exchange-wide; 24h snapshot",
    "Cross-venue: unavailable — no comparable prices in this scan",
  ]);
  assert.equal(lines.join("\n").includes("polymarket_volume"), false);
  assert.equal(lines.join("\n").includes("lychee.newsPulse"), false);

  const presented = presentPulseDocument({
    active_tab_id: "tab1",
    blocks: {
      tab1: [
        { id: "h", type: "text", title: "Jarvis Pulse", body: "Previous 24 hours. Pulse is on.", textVariant: "heading", x: 28, y: 88, w: 520, h: 112 },
        { id: "s", type: "text", title: "What stands out", body: "Some sources were unavailable: polymarket_volume (failed).", x: 568, y: 88, w: 520, h: 168 },
        { id: "c", type: "text", title: "Source coverage", body: "polymarket_volume: 24h volume snapshot\nnews: lychee.newsPulse", x: 28, y: 220, w: 520, h: 168 },
        { id: "f", type: "text", title: "Fed meeting", body: "A labeled snapshot moved.", x: 28, y: 400, w: 520, h: 120 },
        { id: "sheet", type: "sheet", title: "polymarket 24h volume snapshot", x: 28, y: 540, w: 540, h: 320 },
      ],
    },
  }, {
    coverage: {
      polymarket_volume: { ok: true, label: "24h volume snapshot" },
      news: { ok: true, source: "lychee.newsPulse" },
    },
    window: {
      kind: "first_visit",
      lookbackHours: 24,
      requestedStart: "2026-05-31T15:00:00.000Z",
      requestedEnd: "2026-06-01T15:00:00.000Z",
    },
  });
  assert.equal(presented.changed, true);
  const laid = presented.document.blocks.tab1;
  assert.equal(canvasHasOverlap(laid), false);
  assert.equal(laid.some((block) => /polymarket_volume|lychee\.newsPulse/.test(String(block.body || ""))), false);
  assert.match(laid.find((block) => block.id === "h").body, /Previous 24 hours/);
  assert.equal(laid.find((block) => block.id === "c").textTheme.fontSize, "sm");
  const ranked = presentPulseDocument({
    active_tab_id: "tab1",
    blocks: {
      tab1: [
        { id: "h", type: "text", title: "Jarvis Pulse", body: "Previous 24 hours", textVariant: "heading", x: 0, y: 0, w: 100, h: 40 },
        {
          id: "sheet",
          type: "sheet",
          title: "Polymarket 24h volume snapshot",
          columns: [
            { id: "marketId", title: "marketId" },
            { id: "slug", title: "slug" },
            { id: "rank", title: "rank" },
            { id: "title", title: "title" },
          ],
          records: [
            { rank: 2, title: "Second", marketId: "m2", slug: "second" },
            { rank: 1, title: "First", marketId: "m1", slug: "first" },
          ],
        },
      ],
    },
  });
  const sheet = ranked.document.blocks.tab1.find((block) => block.id === "sheet");
  assert.equal(sheet.records[0].rank, 1);
  assert.equal(sheet.columns.find((column) => column.id === "slug").hidden, true);
  assert.equal(sheet.columns.find((column) => column.id === "rank").hidden, false);
  assert.equal(sheet.columns.find((column) => column.id === "title").title, "Market");
  assert.equal(sheet.columns.find((column) => column.id === "question")?.hidden ?? true, true);
  assert.equal(labeledVolumeSnapshotCandidate({ title: "Iran", volume24hr: 10, marketId: "0xabc" }, { venue: "polymarket", windowHours: 24, asOf: "2026-06-01T15:00:00.000Z" }).marketId, "0xabc");
  assert.equal(sheet.records[0].marketId, "m1");
  const trades = presentPulseDocument({
    active_tab_id: "tab-follow",
    blocks: {
      "tab-follow": [
        {
          id: "trades",
          type: "sheet",
          title: "Recent trades",
          columns: [
            { id: "timestamp", title: "timestamp", type: "datetime" },
            { id: "condition_id", title: "condition_id" },
            { id: "price", title: "price" },
          ],
          records: [{ timestamp: "2027-01-01T12:00:00.000Z", condition_id: "0xabc", price: 0.42 }],
        },
      ],
    },
  });
  const tradeSheet = trades.document.blocks["tab-follow"][0];
  assert.equal(tradeSheet.columns.find((column) => column.id === "condition_id").hidden, true);
  assert.equal(tradeSheet.columns.find((column) => column.id === "timestamp").title, "Time");
  const anomaly = presentPulseDocument({
    blocks: {
      "tab-follow": [{
        id: "anomaly",
        type: "sheet",
        title: "Activity",
        columns: [{ id: "reason", title: "reason" }, { id: "ratio", title: "ratio" }],
        records: [{ reason: "within_baseline", ratio: 0.83 }],
      }],
    },
  });
  assert.equal(anomaly.document.blocks["tab-follow"][0].records[0].reason, "Within the prior window");
});

test("Pulse synthesis keeps finding text when coverage keys appear", () => {
  const presented = presentPulseDocument(
    {
      blocks: {
        tab1: [
          { id: "h", type: "text", title: "Jarvis Pulse", body: "Previous 24 hours", x: 0, y: 0, w: 400, h: 40 },
          { id: "s", type: "text", title: "What stands out", body: "US x Iran is first. polymarket_volume is a 24h snapshot.", x: 0, y: 40, w: 400, h: 80 },
          { id: "c", type: "text", title: "Source coverage", body: "polymarket_volume: available", x: 0, y: 120, w: 400, h: 80 },
        ],
      },
    },
    { coverage: { polymarket_volume: { ok: true, label: "24h volume snapshot" } } },
  );
  const synthesis = presented.document.blocks.tab1.find((block) => block.id === "s");
  assert.match(synthesis.body, /US x Iran is first/);
  assert.equal(/polymarket_volume/.test(synthesis.body), false);
});

test("narrow Pulse finding text is taller than the old clipped height", () => {
  const body = "US x Iran effective ceasefire continues through December 31, 2026? is on the labeled 24h volume snapshot. This is not volume since the last visit unless the window is exactly that snapshot.";
  assert.ok(fittedTextHeight(body, "paragraph", 400) > fittedTextHeight(body, "paragraph", 1040));
  assert.ok(fittedTextHeight(body, "paragraph", 400) > 90);
  assert.deepEqual(
    orderSnapshotRows([{ rank: 10 }, { rank: 1 }, { rank: 2 }]).map((row) => row.rank),
    [1, 2, 10],
  );
});

test("Pulse opening findings stay short and coverage drops the raw Kalshi sentence", () => {
  const presented = presentPulseDocument(
    {
      blocks: {
        tab1: [
          { id: "h", type: "text", title: "Jarvis Pulse", body: "Since last visit", x: 0, y: 0, w: 400, h: 40 },
          {
            id: "s",
            type: "text",
            title: "What stands out",
            body: "US x Iran effective ceasefire continues through December 31, 2026?: 24h volume snapshot\nTemperature in New York City on Jan 1, 2027 at 8am EST? — Will the temp in New York City be above 28.99° on Jan 1, 2027 at 8am EST?: Temperature in New York City on Jan 1, 2027 at 8am EST? — Will the temp in New York City be above 28.99° on Jan 1, 2027 at 8am EST?",
            x: 0,
            y: 40,
            w: 400,
            h: 80,
          },
          {
            id: "c",
            type: "text",
            title: "Source coverage",
            body: "Kalshi volume: Kalshi GET /markets has no server volume sort.",
            x: 0,
            y: 120,
            w: 400,
            h: 80,
          },
        ],
      },
    },
    {
      coverage: {
        kalshi_volume: {
          ok: true,
          label: "Kalshi GET /markets has no server volume sort. This ranking uses Lychee's existing discovery featured pool, which probes open markets and is not an exchange-wide ranking.; 24h volume snapshot, not interval volume for the requested window",
        },
      },
      findings: [
        {
          id: "volume_snapshot:polymarket:iran",
          title: "US x Iran effective ceasefire continues through December 31, 2026?",
          venue: "polymarket",
          metric: "volume_24h_snapshot",
        },
        {
          id: "unusual_activity:kalshi:temp",
          title: "Temperature in New York City on Jan 1, 2027 at 8am EST? — Will the temp in New York City be above 28.99° on Jan 1, 2027 at 8am EST?",
          venue: "kalshi",
          metric: "interval_trade_aggregate",
        },
      ],
    },
  );
  const synthesis = presented.document.blocks.tab1.find((block) => block.id === "s").body;
  const coverage = presented.document.blocks.tab1.find((block) => block.id === "c").body;
  assert.match(synthesis, /leads the 24h volume snapshot/);
  assert.match(synthesis, /unusual trading/);
  assert.equal(synthesis.includes("Temperature in New York City on Jan 1, 2027 at 8am EST?: Temperature"), false);
  assert.equal(/GET \/markets/.test(coverage), false);
  assert.match(coverage, /featured pool/);
});

test("Pulse finding timestamps are shown as local times", () => {
  const text = humanizePulseTimestamps("printed 930 contracts at 2027-01-01T11:35:35.429Z.", "UTC");
  assert.equal(text.includes("2027-01-01T11:35:35.429Z"), false);
  assert.match(text, /1 Jan 2027/);
  assert.match(text, /11:35/);
});

test("Pulse follow-up resolves the first highlighted market from ranked rows", () => {
  assert.equal(pulseFollowUpAsksForFirstMarket("Take the first market you just highlighted, show me its recent trades."), true);
  const market = marketFromPulseRows(
    [
      { rank: 2, title: "Second", conditionId: "m2", venue: "polymarket" },
      { rank: 1, question: "First market", conditionId: "m1", venue: "polymarket" },
    ],
    { datasetId: "ds_1" },
  );
  assert.equal(market.marketId, "m1");
  assert.equal(market.title, "First market");
  assert.match(pulseBriefingContextText({ findings: [{ title: "First market", venue: "polymarket", marketId: "m1" }] }), /First market/);
});
