import assert from "node:assert/strict";
import {
  matchSmartMoney,
  normalizeAssetPositioning,
  normalizeRankedTraders,
  researchResponseIsCurrent,
} from "./assetResearch.js";

const ready = normalizeAssetPositioning(
  {
    data: {
      results: [
        {
          assetId: 1,
          openLongPositionsCount: 8,
          openShortPositionsCount: 2,
          totalOpenPositionsCount: 10,
          distinctHoldersCount: 7,
          longPercentage: 80,
          shortPercentage: 20,
          dataComputedAt: "2026-12-21T10:00:00Z",
        },
      ],
      meta: { missingAssetIds: [] },
    },
  },
  1,
);
assert.equal(ready.status, "ready");
assert.equal(ready.longPercentage, 80);
assert.equal(ready.shortPercentage, 20);
assert.equal(ready.totalOpenPositionsCount, 10);
assert.equal(ready.distinctHoldersCount, 7);

const zero = normalizeAssetPositioning(
  {
    data: {
      results: [
        {
          assetId: 1,
          openLongPositionsCount: 0,
          openShortPositionsCount: 0,
          totalOpenPositionsCount: 0,
          distinctHoldersCount: 0,
          longPercentage: null,
          shortPercentage: null,
        },
      ],
    },
  },
  1,
);
assert.equal(zero.status, "empty");
assert.equal(zero.longPercentage, null);

const missing = normalizeAssetPositioning(
  { data: { results: [], meta: { missingAssetIds: [1] } } },
  1,
);
assert.equal(missing.status, "missing");

const otherAsset = normalizeAssetPositioning(
  {
    data: {
      results: [{ assetId: 9, totalOpenPositionsCount: 4, longPercentage: 50, shortPercentage: 50 }],
    },
  },
  1,
);
assert.equal(otherAsset.status, "missing");

const ranked = matchSmartMoney(
  {
    data: {
      calculationAt: "2026-12-21T10:00:00Z",
      results: [
        {
          assetId: 1,
          gap: 24,
          smart: { netPercent: 40, eligibleCount: 12, direction: "long" },
          crowd: { netPercent: -16, eligibleCount: 40, direction: "short" },
        },
      ],
    },
  },
  1,
);
assert.equal(ranked.status, "ready");
assert.equal(ranked.gap, 24);
assert.equal(ranked.smart.netPercent, 40);
assert.equal(ranked.crowd.eligibleCount, 40);

const unranked = matchSmartMoney({ data: { results: [{ assetId: 2, gap: 10, smart: { netPercent: 1 }, crowd: { netPercent: -1 } }] } }, 1);
assert.equal(unranked.status, "unranked");

const traders = normalizeRankedTraders(
  [
    {
      traderId: 7,
      rank: 1,
      metricValue: 12.5,
      timeBasedPerformance: {
        medianReturnPercentage: 12.5,
        winRatePercentage: 61,
        positionsCount: 14,
        coverage: { scoredPositionsCount: 14 },
      },
    },
    {
      traderId: 8,
      rank: 2,
      timeBasedPerformance: { medianReturnPercentage: -3, positionsCount: 11 },
    },
  ],
  [{ id: 7, name: "Ada", avatarUrl: "https://example.com/ada.png" }],
);
assert.equal(traders.length, 2);
assert.equal(traders[0].name, "Ada");
assert.equal(traders[0].winRatePercentage, 61);
assert.equal(traders[1].winRatePercentage, null);
assert.equal(traders[1].name, null);
assert.equal(traders[1].evaluatedPositions, 11);

assert.equal(researchResponseIsCurrent("1:positioning", "1:positioning", 2, 2), true);
assert.equal(researchResponseIsCurrent("1:positioning", "2:positioning", 2, 2), false);
assert.equal(researchResponseIsCurrent("1:positioning", "1:positioning", 2, 3), false);
