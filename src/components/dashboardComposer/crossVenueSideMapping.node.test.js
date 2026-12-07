import assert from "node:assert/strict";
import test from "node:test";

import { crossVenueSideMappingFromSelectionOrder } from "./crossVenueSideMapping.js";

test("crossVenueSideMappingFromSelectionOrder maps kalshi-first → kalshi left", () => {
  const exchangeMetaByVenue = {
    kalshi: { summaryChildId: "summary-kalshi", tradesChildId: "kalshi-trades" },
    polymarket: { summaryChildId: "summary-poly", tradesChildId: "polymarket-trades" },
  };
  const mapped = crossVenueSideMappingFromSelectionOrder({
    selectionOrder: ["kalshi", "polymarket"],
    exchangeMetaByVenue,
  });
  assert.deepEqual(mapped.left, exchangeMetaByVenue.kalshi);
  assert.deepEqual(mapped.right, exchangeMetaByVenue.polymarket);
  assert.equal(mapped.leftVenue, "kalshi");
  assert.equal(mapped.rightVenue, "polymarket");
});

test("crossVenueSideMappingFromSelectionOrder maps polymarket-first → polymarket left", () => {
  const exchangeMetaByVenue = {
    kalshi: { summaryChildId: "summary-kalshi", tradesChildId: "kalshi-trades" },
    polymarket: { summaryChildId: "summary-poly", tradesChildId: "polymarket-trades" },
  };
  const mapped = crossVenueSideMappingFromSelectionOrder({
    selectionOrder: ["polymarket", "kalshi"],
    exchangeMetaByVenue,
  });
  assert.deepEqual(mapped.left, exchangeMetaByVenue.polymarket);
  assert.deepEqual(mapped.right, exchangeMetaByVenue.kalshi);
  assert.equal(mapped.leftVenue, "polymarket");
  assert.equal(mapped.rightVenue, "kalshi");
});

test("crossVenueSideMappingFromSelectionOrder defaults to kalshi-left on missing input", () => {
  const exchangeMetaByVenue = {
    kalshi: { id: "K" },
    polymarket: { id: "P" },
  };
  const mapped = crossVenueSideMappingFromSelectionOrder({ selectionOrder: [], exchangeMetaByVenue });
  assert.equal(mapped.leftVenue, "kalshi");
  assert.equal(mapped.rightVenue, "polymarket");
  assert.deepEqual(mapped.left, exchangeMetaByVenue.kalshi);
  assert.deepEqual(mapped.right, exchangeMetaByVenue.polymarket);
});

