import test from "node:test";
import assert from "node:assert/strict";
import { runXJarvisCronTick } from "./cronTick.js";

test("cron tick returns paused without fetching mentions", async () => {
  const prev = process.env.X_JARVIS_AUTO_REPLIES;
  delete process.env.X_JARVIS_AUTO_REPLIES;
  try {
    const data = await runXJarvisCronTick({ live: true, max: 10 });
    assert.equal(data.ok, true);
    assert.equal(data.paused, true);
    assert.equal(data.live, false);
    assert.equal(data.fetched, 0);
    assert.deepEqual(data.results, []);
  } finally {
    if (prev === undefined) delete process.env.X_JARVIS_AUTO_REPLIES;
    else process.env.X_JARVIS_AUTO_REPLIES = prev;
  }
});
