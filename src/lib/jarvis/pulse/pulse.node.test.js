import test from "node:test";
import assert from "node:assert/strict";
import { resolveBriefingWindow, coverageDoesNotAdvanceOnFailure } from "./window.js";
import { candidatePassesPreferences, parsePreferenceUtterance, sanitizePulsePreferences } from "./preferences.js";
import { labeledVolumeSnapshotCandidate, selectFindings } from "./candidates.js";
import { PULSE_SCORE_WEIGHTS } from "./config.js";
import { resetPulseMemoryStore, savePulsePreferences, loadPulsePreferences, claimPulseBriefing } from "./store.js";
import { acquirePulseObservations } from "./acquire.js";
import { runPulseBriefing } from "./briefing.js";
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
  assert.ok(sheet.dataset);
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
