import assert from "node:assert/strict";
import {
  armKalshiVsPolymarketDuplicateRerun,
  clearKalshiVsPolymarketDuplicateRerun,
  ensureWorkspaceCanvasPage,
  peekKalshiVsPolymarketDuplicateRerun,
  resolveKalshiVsPolymarketPlacePageId,
  takeKalshiVsPolymarketDuplicateRerun,
} from "./kalshiVsPolymarketDuplicateRerun.js";

clearKalshiVsPolymarketDuplicateRerun();

{
  armKalshiVsPolymarketDuplicateRerun({
    sourceBlocks: [{ id: "calc-1", role: "calculation" }],
    preferredJoinIds: ["trades", "getTradesByMarket"],
    targetTabId: "tab-mxagd45u-68xnz",
  });
  const peeked = peekKalshiVsPolymarketDuplicateRerun();
  assert.ok(peeked);
  assert.equal(peeked.preferredJoinIds.length, 2);
  assert.equal(peeked.targetTabId, "tab-mxagd45u-68xnz");
  assert.equal(peekKalshiVsPolymarketDuplicateRerun(), peeked, "peek is non-destructive");
  const taken = takeKalshiVsPolymarketDuplicateRerun();
  assert.equal(taken?.targetTabId, "tab-mxagd45u-68xnz");
  assert.equal(peekKalshiVsPolymarketDuplicateRerun(), null, "take clears armed handoff");
}

{
  armKalshiVsPolymarketDuplicateRerun({
    sourceBlocks: [{ id: "a" }],
    preferredJoinIds: ["trades"],
    targetTabId: "tab-mxacy7a8-kt4g8",
  });
  clearKalshiVsPolymarketDuplicateRerun();
  assert.equal(peekKalshiVsPolymarketDuplicateRerun(), null, "clear drops armed handoff on cancel");
}

{
  // Armed Duplicate blank tab wins over a drifted active page (the blank-canvas bug).
  const pageId = resolveKalshiVsPolymarketPlacePageId(
    { targetTabId: "tab-mxagd45u-68xnz" },
    { pageId: "welcome:tab-mxacy7a8-kt4g8", getPageId: () => "welcome:tab-mxacy7a8-kt4g8" },
  );
  assert.equal(pageId, "welcome:tab-mxagd45u-68xnz");
  assert.equal(
    resolveKalshiVsPolymarketPlacePageId(null, {
      pageId: "stale",
      getPageId: () => "welcome:tab-live",
    }),
    "welcome:tab-live",
  );
}

{
  let live = "welcome:tab-old";
  const requested = [];
  const canvas = {
    getPageId: () => live,
    pageId: live,
    requestTab: (id) => {
      requested.push(id);
      live = `welcome:${id}`;
    },
  };
  const ok = await ensureWorkspaceCanvasPage(canvas, "welcome:tab-mxagd45u-68xnz", {
    timeoutMs: 500,
  });
  assert.equal(ok, true);
  assert.deepEqual(requested, ["tab-mxagd45u-68xnz"]);
  assert.equal(live, "welcome:tab-mxagd45u-68xnz");
}

console.log("kalshiVsPolymarketDuplicateRerun.test.js: ok");
