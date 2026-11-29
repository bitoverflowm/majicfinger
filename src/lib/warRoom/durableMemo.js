/**
 * Cross-request memo for War Room pools (Kalshi tradable / live desk / Gamma boosts).
 *
 * Vercel isolates lose module-level `let` on cold start. This keeps a last-good
 * payload in `globalThis` (same isolate) and `/tmp` (warm instance disk) so shell
 * and mid-tier paths can paint without redoing ~80 Kalshi series / Gamma pages.
 *
 * Not a shared Redis/KV — no package in this repo — but durable enough across
 * warm serverless reuse and concurrent handlers on the same instance.
 */

import fs from "fs";
import path from "path";

const ROOT = path.join("/tmp", "lychee-war-room-durable");
const GLOBAL_KEY = "__lycheeWarRoomDurableMemo";

/** @returns {Map<string, { at: number; value: unknown }>} */
function memoryMap() {
  const g = globalThis;
  if (!g[GLOBAL_KEY]) g[GLOBAL_KEY] = new Map();
  return g[GLOBAL_KEY];
}

function filePath(key) {
  const safe = String(key || "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .slice(0, 120);
  return path.join(ROOT, `${safe || "default"}.json`);
}

/**
 * @param {string} key
 * @param {number} maxAgeMs
 * @returns {unknown | null}
 */
export function readDurableMemo(key, maxAgeMs) {
  const now = Date.now();
  const ttl = Math.max(0, Number(maxAgeMs) || 0);
  const mem = memoryMap().get(key);
  if (mem && (ttl === 0 || now - mem.at < ttl) && mem.value != null) {
    return mem.value;
  }

  try {
    const raw = fs.readFileSync(filePath(key), "utf8");
    const parsed = JSON.parse(raw);
    const at = Number(parsed?.at) || 0;
    if (!at || (ttl > 0 && now - at >= ttl)) return null;
    if (parsed?.value == null) return null;
    memoryMap().set(key, { at, value: parsed.value });
    return parsed.value;
  } catch {
    return null;
  }
}

/**
 * @param {string} key
 * @param {unknown} value
 */
export function writeDurableMemo(key, value) {
  if (value == null) return;
  const at = Date.now();
  memoryMap().set(key, { at, value });
  try {
    fs.mkdirSync(ROOT, { recursive: true });
    fs.writeFileSync(filePath(key), JSON.stringify({ at, value }), "utf8");
  } catch {
    /* /tmp may be unavailable in some runtimes — memory still helps. */
  }
}
