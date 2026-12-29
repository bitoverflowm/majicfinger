import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createPlannerClient } from "./plannerClient.js";
import { createFixturePlannerPort } from "./fixtureTransport.js";
import { createVoiceClient } from "./voiceClient.js";
import {
  detectWakeWordSupport,
  loadWakeWordAssets,
  readWakeWordSetting,
  WAKEWORD_MODEL_SHA256,
  WAKEWORD_MODEL_URL,
  WAKEWORD_SETTING_KEY,
  writeWakeWordSetting,
} from "./wakeWordAssets.js";
import { createWakeWordController } from "./wakeWordController.js";
import {
  createSilenceFinalizer,
  shouldAcceptWakeDetection,
  WAKEWORD_NOISE_THRESHOLD,
  WAKEWORD_THRESHOLD,
} from "./wakeWordGate.js";
import { createMemoryTabStorage, createWakeTabLock } from "./wakeWordTabs.js";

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
    removeItem(key) {
      delete data[key];
    },
  };
}

function fakeTrack() {
  const listeners = {};
  return {
    kind: "audio",
    enabled: true,
    readyState: "live",
    stopped: false,
    stop() {
      this.stopped = true;
      this.readyState = "ended";
    },
    addEventListener(type, fn) {
      listeners[type] = fn;
    },
    end() {
      this.readyState = "ended";
      listeners.ended?.();
    },
  };
}

function fakeStream() {
  const track = fakeTrack();
  return {
    track,
    getTracks: () => [track],
    getAudioTracks: () => [track],
  };
}

function createFixtureListener() {
  let pending = null;
  let waiters = [];
  let stopped = false;
  return {
    startedWith: null,
    async start() {},
    push(detection) {
      if (waiters.length) waiters.shift().resolve(detection);
      else pending = detection;
    },
    waitForDetection() {
      if (stopped) return Promise.reject(new Error("stopped"));
      if (pending) {
        const next = pending;
        pending = null;
        return Promise.resolve(next);
      }
      return new Promise((resolve, reject) => waiters.push({ resolve, reject }));
    },
    async stop() {
      stopped = true;
      for (const waiter of waiters.splice(0)) waiter.reject(new Error("stopped"));
    },
  };
}

function createHarness(overrides = {}) {
  const storage = overrides.storage || memoryStorage();
  const stream = overrides.stream || fakeStream();
  const fetches = [];
  const activations = [];
  let listener = createFixtureListener();
  const mediaDevices = {
    calls: 0,
    async getUserMedia() {
      this.calls += 1;
      if (overrides.denyMic) {
        const error = new Error("Permission denied");
        error.name = "NotAllowedError";
        throw error;
      }
      return stream;
    },
    async permissionsQuery() {
      return overrides.permission || "granted";
    },
  };
  const controller = createWakeWordController({
    mediaDevices,
    storage,
    tabId: overrides.tabId || "tab-a",
    tabLock: overrides.tabLock,
    now: overrides.now || (() => 10_000),
    getVisibility: overrides.getVisibility || (() => "visible"),
    signedIn: overrides.signedIn || (() => true),
    support: overrides.support || (() => ({ ok: true, missing: [] })),
    loadRuntime: async () => {
      if (overrides.initFail) throw new Error("wasm failed");
      fetches.push(WAKEWORD_MODEL_URL);
    },
    createListener: async ({ stream: source }) => {
      listener = createFixtureListener();
      listener.startedWith = source;
      return listener;
    },
    onActivate: async (payload) => {
      activations.push(payload);
      if (overrides.onActivate) await overrides.onActivate(payload);
    },
  });
  return {
    controller,
    storage,
    stream,
    fetches,
    activations,
    mediaDevices,
    get listener() {
      return listener;
    },
  };
}

test("wake-word assets stay unloaded until the user opts in", async () => {
  const calls = [];
  const blocked = await loadWakeWordAssets({
    allowed: false,
    fetchImpl: async (url) => {
      calls.push(url);
      return { ok: true };
    },
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "not_enabled");
  assert.deepEqual(calls, []);

  const loaded = await loadWakeWordAssets({
    allowed: true,
    cachesImpl: null,
    fetchImpl: async (url) => {
      calls.push(url);
      return {
        ok: true,
        arrayBuffer: async () => new ArrayBuffer(4),
      };
    },
  });
  assert.equal(loaded.ok, true);
  assert.ok(calls.includes(WAKEWORD_MODEL_URL));
  assert.ok(calls.every((url) => String(url).startsWith("/jarvis/wakeword/")));
});

test("false activations and noisy scores do not start a session", () => {
  assert.equal(
    shouldAcceptWakeDetection({
      detection: { name: "hey_jarvis", confidence: 0.41 },
    }).accept,
    false,
  );
  assert.equal(
    shouldAcceptWakeDetection({
      detection: { name: "hey_jarvis", confidence: WAKEWORD_THRESHOLD - 0.01 },
    }).reason,
    "below_threshold",
  );
  const noisy = shouldAcceptWakeDetection({
    detection: { name: "hey_jarvis", confidence: 0.66 },
    noisy: true,
    rms: 0.2,
  });
  assert.equal(noisy.accept, false);
  assert.equal(noisy.reason, "noise");
  assert.ok(WAKEWORD_NOISE_THRESHOLD > WAKEWORD_THRESHOLD);
  assert.equal(
    shouldAcceptWakeDetection({
      detection: { name: "hey_jarvis", confidence: 0.91 },
      speaking: true,
    }).reason,
    "speaking",
  );
  assert.equal(
    shouldAcceptWakeDetection({
      detection: { name: "hey_jarvis", confidence: 0.91 },
      sessionActive: true,
    }).reason,
    "session_active",
  );
});

test("opt-in local listening makes no Jarvis API calls before detection", async () => {
  const harness = createHarness();
  const enabled = await harness.controller.enable();
  assert.equal(enabled.state, "local-listening");
  assert.equal(readWakeWordSetting(harness.storage), true);
  assert.deepEqual(harness.fetches, [WAKEWORD_MODEL_URL]);
  assert.equal(harness.controller.snapshot().apiCalls.length, 0);
  assert.equal(harness.activations.length, 0);
  assert.equal(harness.mediaDevices.calls, 1);
});

test("detection reuses the microphone stream and preserves the follow-on command", async () => {
  const port = createFixturePlannerPort();
  const planner = createPlannerClient({ transport: port });
  let reused = null;
  const harness = createHarness({
    onActivate: async ({ stream }) => {
      reused = stream;
      const voice = createVoiceClient({
        mediaDevices: {
          async getUserMedia() {
            throw new Error("wake path must reuse the existing stream");
          },
        },
        planner,
        mintSession: async () => ({ available: false }),
        transcribeAudio: async () => ({
          text: "show today's markets",
          segmentId: "seg-follow-1",
        }),
      });
      const started = await voice.start({
        conversationId: "conv-wake",
        existingStream: stream,
        retainStream: true,
        pushToTalk: false,
        singleUtterance: true,
        preferCapture: true,
      });
      assert.equal(started.ok, true);
      const result = await voice.handleFinalTranscript({
        text: "show today's markets",
        segmentId: "seg-follow-1",
        conversationId: "conv-wake",
        isFinal: true,
      });
      assert.equal(result.duplicate, false);
      await voice.dispose();
    },
  });

  await harness.controller.enable();
  harness.listener.push({ name: "hey_jarvis", confidence: 0.93, timestamp: 1 });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(harness.activations.length, 1);
  assert.equal(reused, harness.stream);
  assert.equal(harness.stream.track.stopped, false);
  assert.equal(port.submitCount(), 1);
  assert.equal(harness.controller.snapshot().state, "local-listening");
});

test("duplicate detections and speech playback do not retrigger", async () => {
  let now = 5_000;
  const harness = createHarness({ now: () => now });
  await harness.controller.enable();
  harness.listener.push({ name: "hey_jarvis", confidence: 0.95 });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(harness.activations.length, 1);

  await harness.controller.noteSpeaking(true);
  const speaking = shouldAcceptWakeDetection({
    detection: { name: "hey_jarvis", confidence: 0.99 },
    speaking: true,
    lastActivationAt: 5_000,
    now: 5_100,
  });
  assert.equal(speaking.accept, false);

  now = 5_500;
  harness.listener.push({ name: "hey_jarvis", confidence: 0.99 });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(harness.activations.length, 1);
});

test("hidden tab, opt-out, logout, and permission loss release the microphone", async () => {
  let visibility = "visible";
  const harness = createHarness({
    getVisibility: () => visibility,
  });
  await harness.controller.enable();
  assert.equal(harness.controller.snapshot().hasStream, true);

  visibility = "hidden";
  await harness.controller.handleVisibility("hidden");
  assert.equal(harness.controller.snapshot().state, "paused");
  assert.equal(harness.controller.snapshot().hasStream, false);
  assert.equal(harness.stream.track.stopped, true);

  const second = createHarness();
  await second.controller.enable();
  await second.controller.disable("opt_out");
  assert.equal(second.controller.snapshot().state, "disabled");
  assert.equal(second.stream.track.stopped, true);
  assert.equal(second.storage.getItem(WAKEWORD_SETTING_KEY), null);

  const third = createHarness();
  await third.controller.enable();
  await third.controller.handleLogout();
  assert.equal(third.controller.snapshot().enabled, false);
  assert.equal(third.stream.track.stopped, true);

  const fourth = createHarness();
  await fourth.controller.enable();
  fourth.stream.track.end();
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(fourth.controller.snapshot().state, "disabled");
  assert.equal(fourth.controller.snapshot().reason, "permission_revoked");
});

test("only one visible tab owns local listening", async () => {
  const storage = createMemoryTabStorage();
  let now = 1_000;
  const lockA = createWakeTabLock({ tabId: "a", storage, now: () => now, ttlMs: 4000 });
  const lockB = createWakeTabLock({ tabId: "b", storage, now: () => now, ttlMs: 4000 });
  const tabA = createHarness({ storage, tabLock: lockA, tabId: "a", now: () => now });
  const tabB = createHarness({
    storage,
    tabLock: lockB,
    tabId: "b",
    now: () => now,
    stream: fakeStream(),
  });

  await tabA.controller.enable();
  assert.equal(tabA.controller.snapshot().state, "local-listening");
  await tabB.controller.enable();
  assert.equal(tabB.controller.snapshot().state, "paused");
  assert.equal(tabB.controller.snapshot().reason, "other_tab");
  assert.equal(tabB.mediaDevices.calls, 0);

  await tabA.controller.handleVisibility("hidden");
  now = 1_100;
  await tabB.controller.handleVisibility("visible");
  assert.equal(tabB.controller.snapshot().state, "local-listening");
});

test("unsupported browsers and init failure keep manual voice and text available", async () => {
  const support = detectWakeWordSupport({
    WebAssembly: null,
    navigator: {},
  });
  assert.equal(support.ok, false);

  const unsupported = createHarness({
    support: () => ({ ok: false, missing: ["wasm"] }),
  });
  const denied = await unsupported.controller.enable();
  assert.equal(denied.state, "disabled");
  assert.equal(denied.reason, "unsupported");

  const failed = createHarness({ initFail: true });
  const init = await failed.controller.enable();
  assert.equal(init.state, "disabled");
  assert.equal(init.reason, "init_failed");

  const port = createFixturePlannerPort();
  const planner = createPlannerClient({ transport: port });
  const voice = createVoiceClient({ mediaDevices: null, planner });
  const started = await voice.start({ conversationId: "conv-fallback" });
  assert.equal(started.textFallback, true);
  const submitted = await planner.submitTurn({
    text: "List registered capability families",
    conversationId: "conv-fallback",
    source: "text",
  });
  assert.equal(submitted.duplicate, false);
  assert.equal(port.submitCount(), 1);
});

test("rapid phrase-to-command transition starts capture on the same stream", async () => {
  const order = [];
  const harness = createHarness({
    onActivate: async ({ stream, followOn }) => {
      order.push("activate");
      assert.equal(followOn, true);
      assert.equal(stream.track.stopped, false);
      const voice = createVoiceClient({
        mediaDevices: {
          async getUserMedia() {
            order.push("getUserMedia");
            return stream;
          },
        },
        planner: createPlannerClient({ transport: createFixturePlannerPort() }),
        mintSession: async () => {
          order.push("mint");
          return { available: false };
        },
      });
      await voice.start({
        existingStream: stream,
        retainStream: true,
        preferCapture: true,
        pushToTalk: false,
        singleUtterance: true,
      });
      order.push("listening");
      await voice.dispose();
    },
  });
  await harness.controller.enable();
  order.push("armed");
  harness.listener.push({ name: "hey_jarvis", confidence: 0.94 });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(order, ["armed", "activate", "mint", "listening"]);
  assert.equal(harness.stream.track.stopped, false);
});

test("silence after a follow-on command finalizes once", () => {
  let now = 0;
  const finalizer = createSilenceFinalizer({
    now: () => now,
    silenceMs: 1000,
    maxListenMs: 5000,
  });
  finalizer.start();
  now = 100;
  assert.equal(finalizer.observe(0.2).finalize, false);
  now = 400;
  assert.equal(finalizer.observe(0.01).finalize, false);
  now = 1500;
  const done = finalizer.observe(0.01);
  assert.equal(done.finalize, true);
  assert.equal(done.reason, "silence");
  assert.equal(finalizer.observe(0.01).finalize, false);
});

test("pinned wake-word packages and model checksum stay exact", () => {
  const pkg = JSON.parse(readFileSync(join(here, "../../../../package.json"), "utf8"));
  assert.equal(pkg.dependencies["@livekit/wakeword"], "2.2.0");
  assert.equal(pkg.dependencies["onnxruntime-web"], "1.31.1");
  const sync = readFileSync(join(here, "../../../../scripts/sync-jarvis-wakeword.mjs"), "utf8");
  assert.equal(sync.includes(WAKEWORD_MODEL_SHA256), true);
  assert.equal(sync.includes("livekit-wakeword/releases/download/v2.2.0/hey_jarvis.onnx"), true);
  writeWakeWordSetting(memoryStorage(), false);
});
