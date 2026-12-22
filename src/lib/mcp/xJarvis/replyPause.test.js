import test from "node:test";
import assert from "node:assert/strict";
import { xJarvisAutoRepliesPaused } from "./replyPause.js";

test("auto-replies stay paused unless X_JARVIS_AUTO_REPLIES=1", () => {
  const prev = process.env.X_JARVIS_AUTO_REPLIES;
  try {
    delete process.env.X_JARVIS_AUTO_REPLIES;
    assert.equal(xJarvisAutoRepliesPaused(), true);
    process.env.X_JARVIS_AUTO_REPLIES = "0";
    assert.equal(xJarvisAutoRepliesPaused(), true);
    process.env.X_JARVIS_AUTO_REPLIES = "true";
    assert.equal(xJarvisAutoRepliesPaused(), true);
    process.env.X_JARVIS_AUTO_REPLIES = "1";
    assert.equal(xJarvisAutoRepliesPaused(), false);
  } finally {
    if (prev === undefined) delete process.env.X_JARVIS_AUTO_REPLIES;
    else process.env.X_JARVIS_AUTO_REPLIES = prev;
  }
});
