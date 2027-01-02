import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { classifyMediaError, textComposerEnabled } from "./micStates.js";
import {
  computePanelLayout,
  clampPanelWidth,
  readPanelState,
  writePanelState,
  JARVIS_PANEL_STORAGE_KEY,
} from "./panelLayout.js";
import { createTranscriptGate } from "./transcriptDedup.js";
import { createPlannerClient } from "./plannerClient.js";
import { createFixturePlannerPort } from "./fixtureTransport.js";
import { createVoiceClient } from "./voiceClient.js";
import { clearWorkingRun, reduceJarvisEvents } from "./eventReduce.js";
import { followOwnedRunEvents } from "./runStreamClient.js";
import { isJarvisPublicHiddenPath, isJarvisUiEnabled, isJarvisUiSurface } from "./flag.js";
import {
  publishBrowserClientContext,
  readBrowserClientContext,
  subscribeBrowserClientContext,
} from "./clientContext.js";
import { assertNoPublicSecret, resolveJarvisServerApiKey } from "./keys.js";

const here = dirname(fileURLToPath(import.meta.url));

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = String(value);
    },
  };
}

test("microphone permission denied keeps text composer available", async () => {
  const port = createFixturePlannerPort();
  const planner = createPlannerClient({ transport: port });
  const voice = createVoiceClient({
    mediaDevices: {
      async getUserMedia() {
        const error = new Error("Permission denied");
        error.name = "NotAllowedError";
        throw error;
      },
    },
    planner,
  });

  const started = await voice.start({ conversationId: "conv-1" });
  assert.equal(started.ok, false);
  assert.equal(started.state, "permission_denied");
  assert.equal(started.textFallback, true);
  assert.equal(classifyMediaError({ name: "NotAllowedError" }), "permission_denied");
  assert.equal(textComposerEnabled(), true);
  assert.equal(voice.textFallbackAvailable(), true);

  const submitted = await planner.submitTurn({
    text: "What can you do with this chart?",
    conversationId: "conv-1",
    source: "text",
  });
  assert.equal(submitted.duplicate, false);
  assert.ok(submitted.events.some((event) => event.type === "run.completed"));
  assert.equal(port.submitCount(), 1);
});

test("text fallback submits when voice is unused or unsupported", async () => {
  const port = createFixturePlannerPort();
  const planner = createPlannerClient({ transport: port });
  const voice = createVoiceClient({
    mediaDevices: null,
    planner,
  });
  const started = await voice.start({ conversationId: "conv-text" });
  assert.equal(started.state, "unsupported");
  assert.equal(started.textFallback, true);

  const first = await planner.submitTurn({
    text: "List registered capability families",
    conversationId: "conv-text",
    source: "text",
  });
  const reduced = reduceJarvisEvents(
    { id: "conv-text", messages: [], receipts: [], steps: [] },
    first.events,
  );
  assert.equal(reduced.runStatus, "completed");
  assert.ok(reduced.messages[0].content.length > 0);
  assert.equal(port.submitCount(), 1);
});

test("duplicate finalized transcript does not double-submit", async () => {
  const port = createFixturePlannerPort();
  const planner = createPlannerClient({ transport: port });
  const gate = createTranscriptGate();
  const payload = {
    text: "Can you edit this chart title?",
    segmentId: "seg-dup-1",
    turnId: "turn-dup-1",
    isFinal: true,
    source: "voice",
  };

  const first = await planner.submitTurn({
    ...payload,
    conversationId: "conv-dup",
  });
  const second = await planner.submitTurn({
    ...payload,
    conversationId: "conv-dup",
  });
  assert.equal(first.duplicate, false);
  assert.equal(second.skipped, true);
  assert.equal(second.reason, "duplicate_segment");
  assert.equal(port.submitCount(), 1);

  assert.equal(gate.consider(payload).submit, true);
  assert.equal(gate.consider(payload).submit, false);
  assert.equal(gate.consider({ ...payload, isFinal: false, partial: true }).reason, "partial");

  const replay = port.submitTurn({
    text: payload.text,
    conversationId: "conv-dup",
    idempotencyKey: "voice:seg-dup-1",
    source: "voice",
  });
  assert.equal(replay.duplicate, true);
  assert.equal(port.submitCount(), 1);
});

test("panel layout docks on desktop and uses a full-width drawer on mobile", () => {
  const desktop = computePanelLayout({
    viewportWidth: 1280,
    open: true,
    width: 400,
  });
  assert.equal(desktop.mode, "dock");
  assert.equal(desktop.overlay, true);
  assert.equal(desktop.panelWidth, 400);
  assert.equal(desktop.reflowPx, 0);
  assert.ok(desktop.insetPx > 0);
  assert.equal(desktop.coversKeyControls, false);

  const wide = computePanelLayout({
    viewportWidth: 1920,
    open: true,
    width: 900,
  });
  assert.equal(wide.panelWidth, clampPanelWidth(900, 1920));
  assert.ok(wide.panelWidth >= 320);
  assert.ok(wide.panelWidth <= 960);

  const mobile = computePanelLayout({
    viewportWidth: 375,
    open: true,
    width: 400,
  });
  assert.equal(mobile.mode, "drawer");
  assert.equal(mobile.overlay, true);
  assert.equal(mobile.panelWidth, 375);
  assert.equal(mobile.reflowPx, 0);

  const tablet = computePanelLayout({ viewportWidth: 768, open: true });
  assert.equal(tablet.mode, "dock");

  const leftoverCollapsed = computePanelLayout({
    viewportWidth: 1280,
    open: true,
    collapsed: true,
  });
  assert.equal(leftoverCollapsed.mode, "dock");
  assert.equal(leftoverCollapsed.reflowPx, 0);

  const storage = memoryStorage();
  writePanelState(storage, { open: true, width: 410, conversationId: "conv-1" });
  const restored = readPanelState(storage);
  assert.equal(restored.open, true);
  assert.equal(restored.width, 410);
  assert.equal(restored.conversationId, "conv-1");
  assert.equal("collapsed" in restored, false);
  assert.equal(JSON.parse(storage.getItem(JARVIS_PANEL_STORAGE_KEY)).collapsed, undefined);
  assert.ok(storage.getItem(JARVIS_PANEL_STORAGE_KEY));

  const legacy = memoryStorage({
    [JARVIS_PANEL_STORAGE_KEY]: JSON.stringify({
      open: true,
      collapsed: true,
      full: false,
      width: 400,
    }),
  });
  const restoredLegacy = readPanelState(legacy);
  assert.equal(restoredLegacy.open, true);
  assert.equal("collapsed" in restoredLegacy, false);
  assert.equal(computePanelLayout({ viewportWidth: 1280, open: restoredLegacy.open }).mode, "dock");
});

test("Jarvis UI stays off on the public homepage and visualization gallery", () => {
  assert.equal(isJarvisPublicHiddenPath("/"), true);
  assert.equal(isJarvisPublicHiddenPath("/visualizations"), true);
  assert.equal(isJarvisUiSurface("/"), false);
  assert.equal(isJarvisUiSurface("/visualizations"), false);
  assert.equal(isJarvisUiSurface("/dashboard"), true);
  assert.equal(isJarvisUiSurface("/dashboard/projects"), true);
  assert.equal(isJarvisUiSurface("/war-room"), true);
  assert.equal(isJarvisUiSurface(""), true);
});

test("UI flag stays on by default and public secret names are rejected", () => {
  assert.equal(isJarvisUiEnabled({}), true);
  assert.equal(isJarvisUiEnabled({ JARVIS_FULL_PLATFORM_ENABLED: "true" }), true);
  assert.equal(isJarvisUiEnabled({ JARVIS_FULL_PLATFORM_ENABLED: "0" }), false);
  assert.equal(isJarvisUiEnabled({ JARVIS_UI_PREVIEW: "1" }), true);
  assert.deepEqual(assertNoPublicSecret({ NEXT_PUBLIC_OPENAI_API_KEY: "x" }), [
    "NEXT_PUBLIC_OPENAI_API_KEY",
  ]);
  const resolved = resolveJarvisServerApiKey({
    JARVIS_LLM_API_KEY: "server-only",
    NEXT_PUBLIC_JARVIS_LLM_API_KEY: "nope",
  });
  assert.equal(resolved.source, "JARVIS_LLM_API_KEY");
});

test("unchanged client context does not emit a new snapshot", () => {
  let emissions = 0;
  const stop = subscribeBrowserClientContext(() => {
    emissions += 1;
  });
  publishBrowserClientContext({ clientId: "cli-idle", route: "/dashboard", chartId: "chart-1" });
  const first = readBrowserClientContext();
  publishBrowserClientContext({ clientId: "cli-idle", route: "/dashboard", chartId: "chart-1" });
  const second = readBrowserClientContext();
  stop();
  assert.equal(emissions, 1);
  assert.equal(second.capturedAt, first.capturedAt);
  assert.equal(second.chartId, "chart-1");
});

test("owned run follow keeps polling until the run finishes", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  const seen = [];
  globalThis.fetch = async () => {
    calls += 1;
    const events =
      calls < 3
        ? [
            {
              schemaVersion: "1.0.0",
              eventId: `evt-progress-${calls}xx`,
              type: "run.progress",
              occurredAt: new Date().toISOString(),
              actorUserId: "user-a",
              runId: "run-follow-1",
              cursor: `cur-progress-${calls}`,
              payload: { publicSummary: "Planning the next research step.", status: "running" },
            },
          ]
        : [
            {
              schemaVersion: "1.0.0",
              eventId: "evt-complete-1xxxx",
              type: "run.completed",
              occurredAt: new Date().toISOString(),
              actorUserId: "user-a",
              runId: "run-follow-1",
              cursor: "cur-complete-1",
              payload: { text: "The dashboard sheet is ready." },
            },
          ];
    return {
      ok: true,
      status: 200,
      json: async () => ({ events }),
    };
  };
  try {
    await new Promise((resolve, reject) => {
      const follower = followOwnedRunEvents({
        runId: "run-follow-1",
        onEvent: (event) => seen.push(event.type),
        onDone: (reason) => {
          try {
            assert.equal(reason, "terminal");
            resolve();
          } catch (error) {
            reject(error);
          }
        },
      });
      setTimeout(() => {
        follower.close();
        reject(new Error("follow timed out"));
      }, 4000);
    });
    assert.ok(calls >= 3);
    assert.equal(seen.includes("run.completed"), true);
    const source = readFileSync(join(here, "runStreamClient.js"), "utf8");
    assert.equal(source.includes("20_000"), false);
    assert.equal(source.includes("followBudgetMs"), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Stop clears a stuck Working conversation after the run already finished", () => {
  const stuck = {
    id: "cnv-stuck",
    messages: [{ id: "msg-user", role: "user", content: "build a dashboard" }],
    receipts: [],
    steps: [{ id: "step-1", label: "Planning the next research step.", status: "running" }],
    runId: "run-stuck",
    runStatus: "running",
  };
  const finished = reduceJarvisEvents(stuck, [
    {
      schemaVersion: "1.0.0",
      eventId: "evt-complete-stuck",
      type: "run.completed",
      occurredAt: new Date().toISOString(),
      actorUserId: "user-a",
      runId: "run-stuck",
      cursor: "cur-complete-stuck",
      payload: { text: "I've created a sheet titled Polymarket Top 24h Volume." },
    },
  ]);
  assert.equal(finished.runStatus, "completed");
  assert.equal(finished.messages.at(-1).role, "assistant");
  const cleared = clearWorkingRun({ ...stuck, runStatus: "running" }, "completed");
  assert.equal(cleared.runStatus, "completed");
  assert.equal(cleared.steps[0].status, "completed");
});

test("client modules do not reference raw provider API keys", () => {
  const clientFiles = [
    "plannerClient.js",
    "voiceClient.js",
    "realtimeBrowser.js",
    "panelLayout.js",
    "wakeWordAssets.js",
    "wakeWordBrowser.js",
    "wakeWordController.js",
    "wakeWordGate.js",
    "wakeWordTabs.js",
  ];
  for (const file of clientFiles) {
    const source = readFileSync(join(here, file), "utf8");
    assert.equal(source.includes("OPENAI_API_KEY"), false, file);
    assert.equal(source.includes("JARVIS_LLM_API_KEY"), false, file);
    assert.equal(source.includes("NEXT_PUBLIC_"), false, file);
  }
});
