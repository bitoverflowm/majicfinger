import test from "node:test";
import assert from "node:assert/strict";
import { postPublicReply } from "./deliver.js";

test("postPublicReply refuses while auto-replies are paused", async () => {
  const prev = process.env.X_JARVIS_AUTO_REPLIES;
  delete process.env.X_JARVIS_AUTO_REPLIES;
  try {
    await assert.rejects(
      () => postPublicReply({ in_reply_to_tweet_id: "1", text: "should not post" }),
      (err) => err?.code === "X_JARVIS_REPLIES_PAUSED",
    );
  } finally {
    if (prev === undefined) delete process.env.X_JARVIS_AUTO_REPLIES;
    else process.env.X_JARVIS_AUTO_REPLIES = prev;
  }
});
