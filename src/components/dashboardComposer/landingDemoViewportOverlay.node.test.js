import assert from "node:assert/strict";
import { VIEWPORT_OVERLAY_Z_CLASS } from "./viewportOverlayLayers.js";

/** Connect dialog + tip + overlay use the same Tailwind z-* scale. */
const CONNECT_DIALOG_Z = 560;
const FEATURE_TIP_Z = 580;

function zRank(className) {
  const match = String(className).match(/z-\[(\d+)\]/);
  assert.ok(match, `expected Tailwind z-[n] class, got ${className}`);
  return Number(match[1]);
}

assert.ok(zRank(VIEWPORT_OVERLAY_Z_CLASS) > CONNECT_DIALOG_Z, "viewport overlays must clear IntegrationConnectDialog");
assert.ok(zRank(VIEWPORT_OVERLAY_Z_CLASS) > FEATURE_TIP_Z, "viewport overlays must clear FeatureTip so Same tab stays clickable");

console.log("landingDemoViewportOverlay.node.test.js: ok");
