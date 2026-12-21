import assert from "node:assert/strict";
import {
  actionPriceLabel,
  buildSignalEnrichment,
  openReturnForPosition,
  priceQualifier,
  readyWindowReturn,
  indexById,
} from "./enrichment.js";

assert.equal(actionPriceLabel("open"), "Entry");
assert.equal(actionPriceLabel("increase"), "Add");
assert.equal(actionPriceLabel("decrease"), "Trim");
assert.equal(actionPriceLabel("close"), "Close");

assert.equal(priceQualifier({ assumed: true, priceStatus: "final" }), "Inferred");
assert.equal(priceQualifier({ assumed: false, priceStatus: "provisional" }), "Provisional");
assert.equal(priceQualifier({ assumed: false, priceStatus: "final" }), null);

const openById = indexById([
  { id: 11, currentReturnPercentage: 81.2, openPrice: 419.44, currentPrice: 760 },
  { id: 12, currentReturnPercentage: null },
]);
assert.equal(openReturnForPosition(openById, 11), 81.2);
assert.equal(openReturnForPosition(openById, 12), null);
assert.equal(openReturnForPosition(openById, 99), null);

assert.equal(
  readyWindowReturn({ timeBasedPerformances: { "30D": { status: "ready", returnPercentage: 0 } } }),
  0,
);
assert.equal(
  readyWindowReturn({ timeBasedPerformances: { "30D": { status: "too_young", returnPercentage: 12 } } }),
  null,
);
assert.equal(
  readyWindowReturn({ timeBasedPerformances: { "30D": { status: "ready", returnPercentage: null } } }),
  null,
);

const payload = buildSignalEnrichment({
  positionIds: [11, 22],
  openRows: [{ id: 11, currentReturnPercentage: 81, openPrice: 10, currentPrice: 18, quoteSymbol: "USD" }],
  historyRows: [
    { id: 11, openPrice: 10, timeBasedPerformances: { "30D": { status: "ready", returnPercentage: 4 } } },
    { id: 22, openPrice: 5, timeBasedPerformances: { "30D": { status: "ready", returnPercentage: -3.5 } } },
  ],
  avgReturnRows: [
    {
      traderId: 7,
      rank: 4,
      metricValue: 12.5,
      timeBasedPerformance: {
        averageReturnPercentage: 12.5,
        medianReturnPercentage: 8,
        winRatePercentage: 61,
        sharpeRatio: 1.4,
        coverage: { scoredPositionsCount: 18 },
      },
    },
  ],
  assetRankings: {
    99: [{ traderId: 7, rank: 2, metricValue: 9, timeBasedPerformance: { coverage: { scoredPositionsCount: 11 } } }],
  },
});

assert.equal(payload.positions[11].open, true);
assert.equal(payload.positions[11].currentReturnPercentage, 81);
assert.equal(payload.positions[11].return30d, null);
assert.equal(payload.positions[22].open, false);
assert.equal(payload.positions[22].return30d, -3.5);
assert.equal(payload.traders[7].rank, 4);
assert.equal(payload.traders[7].sharpeRatio, 1.4);
assert.equal(payload.assets[99][7].rank, 2);
assert.equal(payload.traders[8], undefined);

console.log("socialSignals/enrichment.node.test.js: ok");
