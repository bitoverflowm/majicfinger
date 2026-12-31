export const WAKEWORD_PACKAGE = "@livekit/wakeword";
export const WAKEWORD_VERSION = "2.2.0";
export const ONNXRUNTIME_WEB_VERSION = "1.31.1";
export const WAKEWORD_ASSET_BASE = "/jarvis/wakeword/";
export const WAKEWORD_MODEL_FILE = "hey_jarvis.onnx";
export const WAKEWORD_MODEL_URL = `${WAKEWORD_ASSET_BASE}${WAKEWORD_MODEL_FILE}`;
export const WAKEWORD_MODEL_SHA256 =
  "8b554c50809888ac14f67fa21acc3bd85e58f5678ee4f2be5d0041f9a2e62843";
export const WAKEWORD_CACHE_NAME = "lychee-jarvis-wakeword-v2.2.0";
export const WAKEWORD_SETTING_KEY = "lychee.jarvis.heyJarvis";
export const WAKEWORD_WASM_FILES = Object.freeze([
  "ort-wasm-simd-threaded.wasm",
  "ort-wasm-simd-threaded.mjs",
]);

export const WAKEWORD_ASSET_URLS = Object.freeze([
  WAKEWORD_MODEL_URL,
  ...WAKEWORD_WASM_FILES.map((file) => `${WAKEWORD_ASSET_BASE}${file}`),
]);

export function detectWakeWordSupport(env = globalThis) {
  const missing = [];
  const wasm = env.WebAssembly;
  const audioContext = env.AudioContext || env.webkitAudioContext;
  const worklet = env.AudioWorkletNode || audioContext;
  const media = env.navigator?.mediaDevices?.getUserMedia;
  if (!wasm) missing.push("wasm");
  if (!audioContext) missing.push("audio");
  if (!worklet) missing.push("worklet");
  if (typeof media !== "function") missing.push("microphone");
  return { ok: missing.length === 0, missing };
}

export function readWakeWordSetting(storage) {
  try {
    return storage?.getItem?.(WAKEWORD_SETTING_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeWakeWordSetting(storage, enabled) {
  try {
    if (!storage?.setItem) return;
    if (enabled) storage.setItem(WAKEWORD_SETTING_KEY, "1");
    else storage.removeItem?.(WAKEWORD_SETTING_KEY);
  } catch {
    /* private mode */
  }
}

function cacheStorage(env = globalThis) {
  return env.caches || null;
}

async function putCache(cache, url, response) {
  if (!cache || !response) return;
  try {
    await cache.put(url, response.clone ? response.clone() : response);
  } catch {
    /* Cache API is optional */
  }
}

/**
 * Fetch and cache self-hosted wake-word assets. Call only after the user opts in.
 * Does not talk to Jarvis APIs.
 */
export async function loadWakeWordAssets({
  fetchImpl = typeof fetch === "function" ? fetch : null,
  cachesImpl = cacheStorage(),
  allowed = false,
} = {}) {
  if (!allowed) {
    return { ok: false, reason: "not_enabled" };
  }
  if (typeof fetchImpl !== "function") {
    return { ok: false, reason: "fetch_unavailable" };
  }

  let cache = null;
  try {
    cache = cachesImpl?.open ? await cachesImpl.open(WAKEWORD_CACHE_NAME) : null;
  } catch {
    cache = null;
  }

  const loaded = {};
  for (const url of WAKEWORD_ASSET_URLS) {
    let response = null;
    try {
      response = cache?.match ? await cache.match(url) : null;
    } catch {
      response = null;
    }
    if (!response) {
      response = await fetchImpl(url, { cache: "force-cache" });
      if (!response?.ok) {
        return { ok: false, reason: "asset_fetch_failed", url };
      }
      await putCache(cache, url, response);
    }
    loaded[url] = response;
  }

  const modelResponse = loaded[WAKEWORD_MODEL_URL];
  const modelBytes = modelResponse?.arrayBuffer
    ? new Uint8Array(await modelResponse.arrayBuffer())
    : null;

  return {
    ok: true,
    modelUrl: WAKEWORD_MODEL_URL,
    wasmBase: WAKEWORD_ASSET_BASE,
    modelBytes,
    cacheName: WAKEWORD_CACHE_NAME,
  };
}
