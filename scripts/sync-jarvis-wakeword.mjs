#!/usr/bin/env node
/**
 * Self-host LiveKit WakeWord v2 assets for optional "Hey Jarvis" activation.
 *
 * Copies onnxruntime-web WASM next to the official Apache-2.0 hey_jarvis.onnx
 * model so the browser never loads a CDN or LiveKit Cloud runtime. The 7 MB
 * model is downloaded once (GitHub release v2.2.0) and pinned by SHA-256.
 *
 * Run from postinstall / build / manually after bumping wake-word deps.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const destRoot = path.join(root, "public", "jarvis", "wakeword");
const ortRoot = path.join(root, "node_modules", "onnxruntime-web", "dist");
const wakeRoot = path.join(root, "node_modules", "@livekit", "wakeword");

export const HEY_JARVIS_MODEL = "hey_jarvis.onnx";
export const HEY_JARVIS_SHA256 =
  "8b554c50809888ac14f67fa21acc3bd85e58f5678ee4f2be5d0041f9a2e62843";
export const HEY_JARVIS_URL =
  "https://github.com/livekit/livekit-wakeword/releases/download/v2.2.0/hey_jarvis.onnx";

const WASM_FILES = [
  "ort-wasm-simd-threaded.wasm",
  "ort-wasm-simd-threaded.mjs",
];

function sha256File(filePath) {
  const hash = createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

async function downloadModel(dest) {
  const response = await fetch(HEY_JARVIS_URL, { redirect: "follow" });
  if (!response.ok) {
    throw new Error(`hey_jarvis.onnx download failed: ${response.status}`);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  const digest = createHash("sha256").update(bytes).digest("hex");
  if (digest !== HEY_JARVIS_SHA256) {
    throw new Error(`hey_jarvis.onnx checksum mismatch: ${digest}`);
  }
  fs.writeFileSync(dest, bytes);
}

async function ensureModel() {
  const dest = path.join(destRoot, HEY_JARVIS_MODEL);
  if (fs.existsSync(dest) && sha256File(dest) === HEY_JARVIS_SHA256) {
    return dest;
  }
  await downloadModel(dest);
  return dest;
}

function copyIfPresent(from, to) {
  if (!fs.existsSync(from)) {
    throw new Error(`missing ${from}`);
  }
  fs.copyFileSync(from, to);
}

async function main() {
  if (!fs.existsSync(ortRoot) || !fs.existsSync(wakeRoot)) {
    console.warn("[sync-jarvis-wakeword] wake-word packages not installed; skip");
    process.exit(0);
  }

  fs.mkdirSync(destRoot, { recursive: true });

  for (const file of WASM_FILES) {
    copyIfPresent(path.join(ortRoot, file), path.join(destRoot, file));
  }

  copyIfPresent(path.join(wakeRoot, "LICENSE"), path.join(destRoot, "LICENSE"));
  copyIfPresent(path.join(wakeRoot, "NOTICE"), path.join(destRoot, "NOTICE"));

  await ensureModel();

  const manifest = {
    wakeword: "@livekit/wakeword@2.2.0",
    onnxruntimeWeb: "onnxruntime-web@1.31.1",
    model: HEY_JARVIS_MODEL,
    modelRelease: "v2.2.0",
    modelSha256: HEY_JARVIS_SHA256,
    wasm: WASM_FILES,
    syncedAt: new Date().toISOString(),
  };
  fs.writeFileSync(
    path.join(destRoot, "manifest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );

  console.log(`[sync-jarvis-wakeword] wrote ${destRoot}`);
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirect) {
  main().catch((error) => {
    console.error(`[sync-jarvis-wakeword] ${error.message}`);
    process.exit(1);
  });
}
