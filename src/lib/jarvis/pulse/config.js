/** Versioned Pulse bounds and scoring. Tunable defaults, not scientific constants. */

export const PULSE_CONFIG_VERSION = "1.0.0";

export const PULSE_CAPS = Object.freeze({
  firstVisitLookbackHours: 24,
  maxReturningLookbackHours: 72,
  maxFindings: 5,
  minFindingsWhenAvailable: 3,
  candidatePool: 80,
  providerRequests: 16,
  pagesPerSource: 2,
  rowsPerDataset: 50,
  modelToolCalls: 0,
  modelSynthesis: 1,
  concurrency: 4,
  runtimeMs: 90000,
  automaticCreditAllowance: 8,
  briefingRetention: 8,
  tradeMarketsPerVenue: 3,
  tradesPerMarket: 200,
  crossVenueMatches: 3,
});

export const PULSE_SCORE_WEIGHTS = Object.freeze({
  significance: 0.35,
  recency: 0.2,
  relevance: 0.25,
  dataQuality: 0.15,
  novelty: 0.05,
});

export const PULSE_SCORE_MINIMUMS = Object.freeze({
  significance: "A measured value, baseline or labeled snapshot window, and units.",
  recency: "An observation timestamp or as-of time inside the requested window, or a labeled snapshot.",
  relevance: "Hard preference filters already applied. Remaining score is lexical overlap with includes.",
  dataQuality: "Owned dataset rows, complete or explicitly incomplete coverage, and source ids.",
  novelty: "Not a duplicate of another candidate with the same event/market identity.",
});

export const PULSE_ACTIVITY_THRESHOLDS = Object.freeze({
  minBaselineSamples: 3,
  minAbsoluteUsd: 2500,
  minAbsoluteContracts: 2500,
  largeTradeUsd: 2500,
  largeTradeContracts: 500,
  priceMoveMin: 0.03,
  crossVenueMinGap: 0.04,
});
