import assert from "node:assert/strict";
import {
  buildKalshiMatchKeywordQueriesFromPolymarket,
  buildKalshiMatchQueryAlternatesFromPolymarket,
  buildKalshiMatchQueryFromPolymarket,
  findKalshiLiveMatchesForPolymarket,
  matchTierLabel,
  parseWinElectionTitle,
  rankKalshiCandidatesForPolymarket,
  scorePolymarketKalshiMarketPair,
  tokenizeMatchText,
} from "./matchPolymarketToKalshiLive.js";
import {
  clipKalshiEmbeddingSearchQuery,
  KALSHI_EMBEDDING_SEARCH_QUERY_MAX,
  kalshiUpstreamErrorMessage,
} from "../kalshiLive/kalshiLiveEmbeddingSearch.js";

{
  const tokens = tokenizeMatchText("Will Benjamin Netanyahu be the next Prime Minister of Israel?");
  assert.ok(tokens.includes("netanyahu"));
  assert.ok(tokens.includes("israel"));
  assert.ok(!tokens.includes("will"));
}

{
  const q = buildKalshiMatchQueryFromPolymarket({
    title: "Will Benjamin Netanyahu be the next Prime Minister of Israel?",
    outcomes: ["Yes", "No"],
    tags: ["Politics"],
    endDateIso: "2026-12-01T00:00:00Z",
  });
  assert.match(q, /Netanyahu/i);
  // Generic Yes/No is omitted so the 128-char budget stays on the event.
  assert.doesNotMatch(q, /outcomes Yes \/ No/);
  assert.match(q, /Politics/);
}

{
  const parsed = parseWinElectionTitle(
    "Will David Lisnard win the 2027 French presidential election?",
  );
  assert.equal(parsed?.candidate, "David Lisnard");
  assert.match(String(parsed?.event), /French presidential election/i);
  const alts = buildKalshiMatchQueryAlternatesFromPolymarket({
    title: "Will David Lisnard win the 2027 French presidential election?",
  });
  assert.ok(alts.some((q) => /French presidential election/i.test(q)));
  assert.ok(alts.some((q) => /^Lisnard$/i.test(q)), "surname keyword query");
  const keywords = buildKalshiMatchKeywordQueriesFromPolymarket({
    title: "Will David Lisnard win the 2027 French presidential election?",
  });
  assert.ok(keywords.some((q) => /Lisnard/i.test(q)));
}

{
  // Keyword-only Kalshi hit: subtitle surname, weak title Jaccard vs full Poly question.
  const poly = {
    title: "Will David Lisnard win the 2027 French presidential election?",
    outcomes: ["Yes", "No"],
    endDate: "2027-04-30T00:00:00Z",
    active: true,
  };
  const scored = scorePolymarketKalshiMarketPair(poly, {
    marketTicker: "KXFRENCHPRES-27-DLIS",
    title: "Next French presidential election winner?",
    yesSubtitle: "David Lisnard",
    suggestionTitle: "Next French presidential election winner?",
    eventTitle: "Next French presidential election winner?",
    status: "open",
    closeTime: "2027-05-31T14:00:00Z",
    raw: {},
  });
  assert.ok(["exact", "close", "related"].includes(scored.tier), `expected related+, got ${scored.tier}`);
  assert.ok(scored.score >= 0.28);
}

{
  const poly = {
    title: "Will Benjamin Netanyahu be the next Prime Minister of Israel?",
    outcomes: ["Yes", "No"],
    tags: ["Politics"],
    endDateIso: "2026-12-01T00:00:00Z",
    active: true,
  };
  const scored = scorePolymarketKalshiMarketPair(poly, {
    marketTicker: "KXNETANYAHU-26",
    title: "Netanyahu next Prime Minister of Israel",
    status: "open",
    closeTime: "2026-12-05T00:00:00Z",
    suggestionTitle: "Israel PM",
    raw: {},
  });
  assert.ok(scored.score > 0.4);
  assert.ok(["exact", "close", "related"].includes(scored.tier));
  assert.equal(matchTierLabel("close"), "Close match");
}

{
  const ranked = rankKalshiCandidatesForPolymarket(
    {
      title: "Fed rate decision March",
      outcomes: ["Yes", "No"],
      endDateIso: "2026-03-20T00:00:00Z",
    },
    [
      {
        ticker: "FED",
        title: "Fed funds rate",
        eventTicker: "FED-26MAR",
        category: "Economics",
        raw: { event_title: "Will the Fed funds rate be above 5% in March?" },
        markets: [
          {
            ticker: "FED-26MAR-T5.00",
            yes_sub_title: "Fed rate above 5%",
            status: "open",
            close_time: "2026-03-19T00:00:00Z",
            last_price_dollars: 0.42,
          },
        ],
      },
    ],
  );
  assert.ok(ranked.length >= 1);
  assert.ok(ranked[0].market.marketTicker.includes("FED"));
  assert.equal(ranked[0].market.suggestionTitle, "Fed funds rate");
  assert.equal(
    ranked[0].market.eventTitle,
    "Will the Fed funds rate be above 5% in March?",
  );
}

{
  const ranked = rankKalshiCandidatesForPolymarket(
    {
      title: "Fed rate hike in 2026",
      outcomes: ["Yes", "No"],
      endDateIso: "2026-12-31T00:00:00Z",
    },
    [
      {
        ticker: "FEDHIKE",
        title: "Fed rate hike",
        markets: [
          {
            ticker: "FEDHIKE-26DEC31",
            yes_sub_title: "Before 2027",
            status: "finalized",
            close_time: "2026-12-31T00:00:00Z",
          },
          {
            ticker: "FEDHIKE-27DEC31",
            yes_sub_title: "Fed hike by 2027",
            status: "active",
            close_time: "2027-12-31T00:00:00Z",
          },
        ],
      },
    ],
  );
  assert.equal(
    ranked.some((c) => c.market.marketTicker === "FEDHIKE-26DEC31"),
    false,
  );
  assert.ok(ranked.some((c) => c.market.marketTicker === "FEDHIKE-27DEC31"));
}

{
  assert.equal(KALSHI_EMBEDDING_SEARCH_QUERY_MAX, 128);
  assert.equal(clipKalshiEmbeddingSearchQuery("a".repeat(128)).length, 128);
  assert.ok(clipKalshiEmbeddingSearchQuery("a".repeat(200)).length <= 128);
  const nested = kalshiUpstreamErrorMessage(
    {
      error: {
        code: "invalid_parameters",
        message: "Some of your input is not valid",
        details: "Key: 'SearchSeriesRequest.Query' Error:Field validation for 'Query' failed on the 'max' tag",
      },
    },
    "fallback",
  );
  assert.match(nested, /not valid/i);
  assert.equal(kalshiUpstreamErrorMessage({}, "Bad Request"), "Bad Request");
}

{
  const q = buildKalshiMatchQueryFromPolymarket({
    title: "Will there be no change in Fed interest rates after the September 2026 meeting?",
    outcomes: ["Yes", "No"],
    tags: ["Economics"],
    endDateIso: "2026-09-17T00:00:00Z",
  });
  assert.ok(q.length <= KALSHI_EMBEDDING_SEARCH_QUERY_MAX);
  assert.match(q, /Fed interest rates/i);
  assert.doesNotMatch(q, /prediction market/i);
}

{
  const q = buildKalshiMatchQueryFromPolymarket({
    title: "Will ".concat("really long polymarket question words ").repeat(8),
    outcomes: ["Yes", "No"],
    tags: ["Politics"],
  });
  assert.ok(q.length <= KALSHI_EMBEDDING_SEARCH_QUERY_MAX);
}

{
  const result = await findKalshiLiveMatchesForPolymarket(
    {
      title: "Will there be no change in Fed interest rates after the September 2026 meeting?",
      outcomes: ["Yes", "No"],
    },
    {
      fetchSuggestions: async () => {
        throw new Error("Bad Request");
      },
    },
  );
  assert.equal(result.candidates.length, 0);
  assert.match(String(result.emptyMessage), /Kalshi/i);
}

{
  // Live Kalshi payload shape for KXFRENCHPRES-27-DLIS: full title + yes_subtitle,
  // far close_ts, nearer expected_expiration_ts. Flatten used to prefer subtitle and
  // close_ts, dropping this to tier none.
  const poly = {
    title: "Will David Lisnard win the 2027 French presidential election?",
    outcomes: ["Yes", "No"],
    tags: ["Politics", "Elections"],
    endDate: "2027-04-30T00:00:00Z",
    active: true,
  };
  const ranked = rankKalshiCandidatesForPolymarket(poly, [
    {
      ticker: "KXFRENCHPRES",
      title: "Next French presidential election winner?",
      eventTicker: "KXFRENCHPRES-27",
      category: "Elections",
      raw: { event_title: "Next French presidential election winner?" },
      markets: [
        {
          ticker: "KXFRENCHPRES-27-DLIS",
          title: "Will David Lisnard win the 2027 French presidential election?",
          yes_sub_title: "David Lisnard",
          status: "open",
          close_ts: "2028-05-30T14:00:00Z",
          expected_expiration_ts: "2027-05-31T14:00:00Z",
        },
      ],
    },
  ]);
  assert.ok(ranked.length >= 1, "Lisnard French election should rank");
  assert.equal(ranked[0].market.marketTicker, "KXFRENCHPRES-27-DLIS");
  assert.match(ranked[0].market.title, /David Lisnard win/i);
  assert.ok(["exact", "close", "related"].includes(ranked[0].tier));
  assert.ok(ranked[0].score >= 0.35);
}

console.log("ok matchPolymarketToKalshiLive");
