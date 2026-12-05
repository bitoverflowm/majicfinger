import assert from "node:assert/strict";
import {
  armKalshiVsPolymarketDuplicateRerun,
  clearKalshiVsPolymarketDuplicateRerun,
  peekKalshiVsPolymarketDuplicateRerun,
  takeKalshiVsPolymarketDuplicateRerun,
} from "./kalshiVsPolymarketDuplicateRerun.js";

clearKalshiVsPolymarketDuplicateRerun();

{
  armKalshiVsPolymarketDuplicateRerun({
    sourceBlocks: [{ id: "fn-1", type: "sheet" }],
    preferredJoinIds: ["trades", "getTradesByMarket"],
  });
  const peeked = peekKalshiVsPolymarketDuplicateRerun();
  assert.ok(peeked, "armed handoff is peekable while Place/Rerun is open");
  assert.equal(peeked.preferredJoinIds.length, 2);
  assert.equal(peekKalshiVsPolymarketDuplicateRerun(), peeked, "peek is non-destructive");
  const taken = takeKalshiVsPolymarketDuplicateRerun();
  assert.equal(taken, peeked);
  assert.equal(peekKalshiVsPolymarketDuplicateRerun(), null, "take clears armed handoff");
}

{
  armKalshiVsPolymarketDuplicateRerun({ sourceBlocks: [{ id: "a" }], preferredJoinIds: ["trades"] });
  clearKalshiVsPolymarketDuplicateRerun();
  assert.equal(peekKalshiVsPolymarketDuplicateRerun(), null, "clear drops armed handoff on cancel");
}

console.log("kalshiVsPolymarketDuplicateRerun.test.js: ok");
