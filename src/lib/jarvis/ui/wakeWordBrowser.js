import {
  detectWakeWordSupport,
  loadWakeWordAssets,
  WAKEWORD_ASSET_BASE,
  WAKEWORD_MODEL_URL,
} from "./wakeWordAssets.js";
import { WAKEWORD_DEBOUNCE_MS, WAKEWORD_THRESHOLD } from "./wakeWordGate.js";

let runtimePromise = null;

async function importWakeWordRuntime() {
  const wake = await import("@livekit/wakeword/web");
  return wake;
}

/**
 * Lazy-load LiveKit WakeWord v2 only after opt-in. Self-hosted WASM + model.
 */
export async function createBrowserWakeRuntime({
  fetchImpl,
  cachesImpl,
} = {}) {
  if (runtimePromise) return runtimePromise;
  runtimePromise = (async () => {
    const support = detectWakeWordSupport();
    if (!support.ok) {
      const error = new Error(`Wake word unsupported: ${support.missing.join(",")}`);
      error.code = "unsupported";
      throw error;
    }
    const assets = await loadWakeWordAssets({
      fetchImpl,
      cachesImpl,
      allowed: true,
    });
    if (!assets.ok) {
      const error = new Error("Wake-word assets failed to load");
      error.code = assets.reason;
      throw error;
    }
    const wake = await importWakeWordRuntime();
    if (wake.env?.wasm) {
      wake.env.wasm.wasmPaths = WAKEWORD_ASSET_BASE;
      wake.env.wasm.numThreads = 1;
    }
    const model = await wake.WakeWordModel.create([WAKEWORD_MODEL_URL]);
    return { wake, model, assets };
  })().catch((error) => {
    runtimePromise = null;
    throw error;
  });
  return runtimePromise;
}

export function resetBrowserWakeRuntime() {
  runtimePromise = null;
}

export async function createBrowserWakeListener({
  stream,
  onScores,
  fetchImpl,
  cachesImpl,
} = {}) {
  const runtime = await createBrowserWakeRuntime({ fetchImpl, cachesImpl });
  const listener = new runtime.wake.WakeWordListener(runtime.model, {
    threshold: WAKEWORD_THRESHOLD,
    debounce: WAKEWORD_DEBOUNCE_MS / 1000,
    onScores,
  });
  const source = stream?.getAudioTracks?.()[0] || stream;
  await listener.start({ source });
  return {
    listener,
    waitForDetection: () => listener.waitForDetection(),
    stop: () => listener.stop(),
  };
}
