import assert from "node:assert/strict";
import { dedupeEventTickers, dedupeRelatedMarkets } from "./dedupe.js";
import { kalshiRelatedLabel, polymarketRelatedLabel } from "./labels.js";
import {
  collectKalshiOccurrenceEventTickers,
  pickKalshiOccurrenceMilestone,
  resolveKalshiBroaderSeriesTicker,
  normalizeKalshiRelatedMarket,
} from "./kalshiRelated.js";
import {
  capPolymarketRelatedAfterGrouping,
  collectLinkedPolymarketEventIds,
  isCredibleGammaSlug,
  isGammaEventId,
  isPolymarketTimeoutError,
  isSpecificPolymarketTag,
  mergePolymarketOccurrenceEvents,
  normalizePolymarketRelatedMarket,
  pickParentEventFromMarket,
  polymarketDisplayGroupKey,
  polymarketEventsLookSameOccurrence,
  unwrapSkipFlatten,
} from "./polymarketRelated.js";
import {
  buildOnDashboardAliasSet,
  collapseSeedsByIdentity,
  isRelatedMarketOnDashboard,
  mergeRelatedPanelRow,
  relatedIdentityAliases,
  relatedMarketSeedKey,
  relatedSeedSetKey,
  retainRelatedResultsForSeeds,
  findSharedRelatedGroup,
  relatedListedMarketKey,
  relatedRowHasReusableMarkets,
} from "./seedIdentity.js";
import {
  groupRelatedMarkets,
  groupKalshiRelatedMarkets,
  groupPolymarketSportsMarkets,
  mapPolymarketSportsFamily,
  sortKalshiByStrike,
  sortPolymarketByLine,
} from "./groupRelatedMarkets.js";
import {
  armRelatedExploreSeed,
  clearRelatedExploreSeed,
  peekRelatedExploreSeed,
  takeRelatedExploreSeed,
} from "./pendingRelatedExploreSeed.js";
import {
  armRelatedConnectSeed,
  clearRelatedConnectSeed,
  peekRelatedConnectSeed,
  takeRelatedConnectSeed,
} from "./pendingRelatedConnectSeed.js";
import { relatedMarketToConnectPick } from "./relatedMarketToConnectPick.js";

assert.equal(kalshiRelatedLabel({ seriesTicker: "KXNFLGAME", competitionScope: "Game" }), "KXNFLGAME · Game");
assert.equal(polymarketRelatedLabel({ sportsMarketType: "spreads", line: -3.5 }), "spreads · -3.5");
assert.equal(polymarketRelatedLabel({ sportsMarketType: "moneyline" }), "moneyline");

const milestone = {
  type: "football_game",
  primary_event_tickers: ["KXNFLGAME-26DEC10MINNE", "KXNFLSPREAD-26DEC10MINNE"],
  related_event_tickers: ["KXNFLTOTAL-26DEC10MINNE", "KXNFLGAME-26DEC10MINNE"],
};
assert.equal(pickKalshiOccurrenceMilestone([milestone], "KXNFLSPREAD-26DEC10MINNE")?.type, "football_game");
assert.deepEqual(collectKalshiOccurrenceEventTickers(milestone, "KXNFLSPREAD-26DEC10MINNE"), [
  "KXNFLSPREAD-26DEC10MINNE",
  "KXNFLGAME-26DEC10MINNE",
  "KXNFLTOTAL-26DEC10MINNE",
]);
assert.equal(resolveKalshiBroaderSeriesTicker(milestone, "KXNFLSPREAD"), "KXNFLGAME");
{
  const many = {
    type: "football_game",
    primary_event_tickers: ["KXNFLGAME-1"],
    related_event_tickers: Array.from({ length: 90 }, (_, i) => `KXNFLPROP-${i}`),
  };
  assert.equal(collectKalshiOccurrenceEventTickers(many, "KXNFLGAME-1").length, 91);
}
assert.deepEqual(dedupeEventTickers(["a", "A", "", "b"]), ["A", "B"]);

const kalshiRow = normalizeKalshiRelatedMarket(
  {
    ticker: "KXNFLGAME-26DEC10MINNE-MIN",
    yes_sub_title: "Minnesota wins",
    status: "finalized",
    last_price_dollars: "0.42",
    yes_bid_dollars: "0.41",
  },
  {
    event_ticker: "KXNFLGAME-26DEC10MINNE",
    series_ticker: "KXNFLGAME",
    product_metadata: { competition_scope: "Game" },
  },
);
assert.equal(kalshiRow.label, "KXNFLGAME · Game");
assert.equal(kalshiRow.venue, "kalshi");
assert.equal(kalshiRow.yesSubtitle, "Minnesota wins");
assert.equal(kalshiRow.yesPrice, 0.42);
assert.ok(Math.abs(kalshiRow.noPrice - 0.58) < 1e-9);
assert.ok(kalshiRow.icon);

const polyRow = normalizePolymarketRelatedMarket(
  {
    id: "7364484",
    slug: "nfl-min-ne-2026-12-11",
    sportsMarketType: "moneyline",
    question: "Vikings vs. Patriots",
    conditionId: "0xabc",
    clobTokenIds: '["tok-yes","tok-no"]',
    outcomes: '["Yes","No"]',
    outcomePrices: '["0.55","0.45"]',
    icon: "https://example.com/vikings.png",
    volumeNum: 1200,
    volume24hr: 80,
    liquidityNum: 450,
    endDate: "2026-12-12T00:00:00Z",
  },
  { id: "1462125", slug: "nfl-min-ne-2026-12-11", title: "Vikings vs. Patriots", tags: [{ label: "NFL" }] },
);
assert.equal(polyRow.label, "moneyline");
assert.equal(polyRow.id, "7364484");
assert.equal(polyRow.conditionId, "0xabc");
assert.equal(polyRow.yesPrice, 0.55);
assert.equal(polyRow.noPrice, 0.45);
assert.equal(polyRow.icon, "https://example.com/vikings.png");
assert.deepEqual(polyRow.tokenIds, ["tok-yes", "tok-no"]);
assert.deepEqual(polyRow.outcomes, ["Yes", "No"]);
assert.equal(polyRow.eventTitle, "Vikings vs. Patriots");
assert.equal(polyRow.volume, 1200);
assert.equal(polyRow.volume24h, 80);
assert.equal(polyRow.liquidity, 450);
assert.equal(polyRow.closeAt, "2026-12-12T00:00:00Z");
assert.deepEqual(polyRow.tags, ["NFL"]);

const deduped = dedupeRelatedMarkets(
  [kalshiRow, { ...kalshiRow }, polyRow, { ...polyRow, title: "dup" }],
  { excludeKalshiTicker: kalshiRow.ticker, excludePolymarketId: "" },
);
assert.equal(deduped.length, 1);
assert.equal(deduped[0].venue, "polymarket");

assert.equal(
  polymarketEventsLookSameOccurrence({ gameId: 19648 }, { gameId: 19648, title: "Vikings vs. Patriots" }),
  true,
);
assert.equal(
  polymarketEventsLookSameOccurrence({ gameId: 19648 }, { gameId: 999, title: "Other" }),
  false,
);

assert.equal(
  relatedMarketSeedKey({ venue: "kalshi", kalshiTicker: "KXNFLGAME-26DEC10MINNE-MIN" }),
  "kalshi:KXNFLGAME-26DEC10MINNE-MIN",
);
assert.equal(
  relatedMarketSeedKey({ venue: "polymarket", slug: "heat-vs-pacers", conditionId: "0xabc" }),
  "polymarket:0xabc",
);

assert.equal(
  relatedSeedSetKey([
    { venue: "kalshi", kalshiTicker: "KXNFLGAME-26DEC10MINNE-MIN" },
    { venue: "polymarket", conditionId: "0xabc" },
  ]),
  "kalshi:KXNFLGAME-26DEC10MINNE-MIN|polymarket:0xabc",
);

{
  const prior = {
    key: "kalshi:KX",
    seed: { venue: "kalshi", kalshiTicker: "KX" },
    sameOccurrence: [{ id: "a", venue: "kalshi" }],
    broader: [{ id: "b", venue: "kalshi" }],
    meta: { venue: "kalshi" },
    status: "ready",
  };
  const wiped = mergeRelatedPanelRow(prior, {
    key: "kalshi:KX",
    seed: prior.seed,
    sameOccurrence: [],
    broader: [],
    meta: { venue: "kalshi" },
    status: "loading",
  });
  assert.equal(wiped.status, "partial");
  assert.equal(wiped.sameOccurrence.length, 1);
  assert.equal(wiped.broader.length, 1);

  const richer = mergeRelatedPanelRow(prior, {
    key: "kalshi:KX",
    seed: prior.seed,
    sameOccurrence: [{ id: "a" }, { id: "c" }],
    broader: [],
    meta: { venue: "kalshi", sameOnly: true },
    status: "partial",
  });
  assert.equal(richer.sameOccurrence.length, 2);
  assert.equal(richer.status, "partial");

  const retained = retainRelatedResultsForSeeds(
    new Map([["kalshi:KX", prior], ["kalshi:GONE", { key: "kalshi:GONE", sameOccurrence: [{ id: "z" }] }]]),
    [{ venue: "kalshi", kalshiTicker: "KX" }, { venue: "kalshi", kalshiTicker: "NEW" }],
  );
  assert.equal(retained.has("kalshi:KX"), true);
  assert.equal(retained.get("kalshi:KX").sameOccurrence.length, 1);
  assert.equal(retained.get("kalshi:KX").status, "partial");
  assert.equal(retained.has("kalshi:GONE"), false);
  assert.equal(retained.get("kalshi:NEW").status, "pending");

  // Clicking a similar-list sibling reuses that group's set (no second search).
  const groupRow = {
    key: "kalshi:GAME",
    seed: { venue: "kalshi", kalshiTicker: "GAME" },
    sameOccurrence: [
      { venue: "kalshi", ticker: "GAME", id: "GAME" },
      { venue: "kalshi", ticker: "SPREAD", id: "SPREAD" },
      { venue: "kalshi", ticker: "SPREAD", id: "SPREAD" }, // dup
    ],
    broader: [{ venue: "kalshi", ticker: "OTHER", id: "OTHER" }],
    meta: { venue: "kalshi" },
    status: "ready",
  };
  assert.equal(relatedListedMarketKey({ venue: "kalshi", ticker: "SPREAD" }), "kalshi:SPREAD");
  assert.equal(relatedRowHasReusableMarkets(groupRow), true);
  const shared = findSharedRelatedGroup({ venue: "kalshi", kalshiTicker: "SPREAD" }, new Map([["kalshi:GAME", groupRow]]));
  assert.equal(shared?.key, "kalshi:GAME");
  assert.equal(dedupeRelatedMarkets(groupRow.sameOccurrence).length, 2);

  // Already-on-dashboard: Kalshi ticker + Polymarket conditionId↔Gamma id alias match.
  const onTab = buildOnDashboardAliasSet([
    { venue: "kalshi", kalshiTicker: "GAME" },
    { venue: "polymarket", conditionId: "0xabc", polymarketId: "555" },
  ]);
  assert.equal(isRelatedMarketOnDashboard({ venue: "kalshi", ticker: "GAME", id: "GAME" }, onTab), true);
  assert.equal(isRelatedMarketOnDashboard({ venue: "kalshi", ticker: "SPREAD", id: "SPREAD" }, onTab), false);
  assert.equal(
    isRelatedMarketOnDashboard({ venue: "polymarket", id: "555", conditionId: "0xabc", slug: "heat" }, onTab),
    true,
  );
  assert.equal(
    isRelatedMarketOnDashboard({ venue: "polymarket", id: "999", conditionId: "0xzzz", slug: "other" }, onTab),
    false,
  );
  // Seed keyed only on conditionId still matches a listed Gamma-id row that carries the same condition.
  const conditionOnly = buildOnDashboardAliasSet([{ venue: "polymarket", conditionId: "0xabc" }]);
  assert.equal(
    isRelatedMarketOnDashboard({ venue: "polymarket", id: "555", conditionId: "0xabc" }, conditionOnly),
    true,
  );
  // Event-only ids must not flag every sibling market on the occurrence.
  assert.equal(relatedIdentityAliases({ venue: "polymarket", eventId: "evt-1" }).size, 0);
  assert.equal(relatedIdentityAliases({ venue: "kalshi", eventTicker: "KXEVENT" }).size, 0);
}

const collapsed = collapseSeedsByIdentity([
  {
    rank: 1,
    seed: { venue: "kalshi", kalshiTicker: "KX-A", title: "Trades sheet", blockId: "trades" },
  },
  {
    rank: 6,
    seed: { venue: "kalshi", kalshiTicker: "KX-A", title: "Summary card", blockId: "summary" },
  },
  {
    rank: 4,
    seed: { venue: "polymarket", slug: "heat-pacers", title: "Poly card", blockId: "poly" },
  },
]);
assert.equal(collapsed.length, 2);
assert.equal(collapsed[0].title, "Summary card");
assert.equal(collapsed[1].venue, "polymarket");

{
  // Poly conditionId vs Gamma id for the same contract → one seed (not 2).
  const aliasCollapsed = collapseSeedsByIdentity([
    {
      rank: 2,
      seed: {
        venue: "polymarket",
        conditionId: "0xabc",
        title: "Trades",
        blockId: "trades",
      },
    },
    {
      rank: 6,
      seed: {
        venue: "polymarket",
        conditionId: "0xabc",
        polymarketId: "555",
        slug: "heat-pacers",
        title: "Summary",
        blockId: "summary",
      },
    },
    {
      rank: 3,
      seed: { venue: "polymarket", polymarketId: "555", title: "Tape", blockId: "tape" },
    },
    {
      rank: 1,
      seed: { venue: "kalshi", kalshiTicker: "KX-A", title: "Kalshi A", blockId: "ka" },
    },
    {
      rank: 1,
      seed: { venue: "kalshi", kalshiTicker: "KX-B", title: "Kalshi B", blockId: "kb" },
    },
    // Event-only / series-only must not count as tab markets.
    { rank: 9, seed: { venue: "polymarket", eventId: "1472340", title: "Event only" } },
    { rank: 9, seed: { venue: "kalshi", eventTicker: "KXEVENT", title: "Event only" } },
    { rank: 9, seed: { venue: "kalshi", seriesTicker: "KXNFLGAME", title: "Series only" } },
  ]);
  assert.equal(aliasCollapsed.length, 3, "2 Kalshi + 1 Poly after alias collapse");
  const poly = aliasCollapsed.find((s) => s.venue === "polymarket");
  assert.equal(poly?.polymarketId, "555");
  assert.equal(poly?.conditionId, "0xabc");
  assert.equal(poly?.title, "Summary");
  assert.equal(relatedMarketSeedKey({ venue: "polymarket", eventId: "1472340" }), "");
  assert.equal(relatedMarketSeedKey({ venue: "kalshi", eventTicker: "KXEVENT" }), "");
}

assert.equal(isCredibleGammaSlug("nfl-min-ne-2026-12-11"), true);
assert.equal(isCredibleGammaSlug("run-xvenue-summary-polymarket-heat"), false);
assert.equal(isCredibleGammaSlug("sheet-trade-line-abc"), false);
assert.equal(isCredibleGammaSlug(""), false);
assert.equal(isGammaEventId("1472340"), true);
assert.equal(isGammaEventId("run-xvenue"), false);

assert.equal(unwrapSkipFlatten([{ id: "1462125", gameId: 19648, markets: [{ id: "1" }] }])?.id, "1462125");
assert.equal(unwrapSkipFlatten({ id: "1472340", markets: [] })?.id, "1472340");
assert.equal(unwrapSkipFlatten([]), null);

assert.equal(isSpecificPolymarketTag({ id: "1", slug: "sports" }), false);
assert.equal(isSpecificPolymarketTag({ id: "2", slug: "politics" }), false);
assert.equal(isSpecificPolymarketTag({ id: "450", slug: "nfl" }), true);

assert.equal(
  pickParentEventFromMarket({ events: [{ id: "1477109" }, { id: "1536423" }] }, "1536423")?.id,
  "1536423",
);
assert.equal(
  pickParentEventFromMarket({ events: [{ id: "1477109" }, { id: "1536423" }] }, ""),
  null,
  "do not guess among multiple Gamma events",
);
assert.equal(pickParentEventFromMarket({ events: [{ id: "1477109" }] }, "")?.id, "1477109");

assert.deepEqual(
  collectLinkedPolymarketEventIds({
    id: "1477109",
    parentEvent: { id: "1477000" },
    subEvents: [{ id: "1536423" }, { id: "1477109" }],
  }),
  ["1477000", "1536423"],
);

{
  // Group-then-cap: many spreads must not starve moneyline / totals / first TD.
  const giantMarkets = [];
  for (let i = 0; i < 150; i += 1) {
    giantMarkets.push({
      venue: "polymarket",
      id: `spread-${i}`,
      eventId: "1477109",
      sportsMarketType: "spreads",
      line: -3.5 + i * 0.5,
      title: `Spread ${i}`,
    });
  }
  giantMarkets.push(
    {
      venue: "polymarket",
      id: "ml-1",
      eventId: "1477109",
      sportsMarketType: "moneyline",
      title: "Moneyline",
    },
    {
      venue: "polymarket",
      id: "tot-1",
      eventId: "1477109",
      sportsMarketType: "totals",
      line: 44.5,
      title: "Total",
    },
    {
      venue: "polymarket",
      id: "td-1",
      eventId: "1536423",
      sportsMarketType: "first_td_scorer",
      groupItemTitle: "Player A",
      title: "First TD A",
    },
  );
  const capped = capPolymarketRelatedAfterGrouping(giantMarkets, {
    perGroupCap: 40,
    totalCap: 120,
    sports: true,
  });
  assert.equal(capped.total, 153);
  assert.equal(capped.truncated, true);
  const types = new Set(capped.markets.map((m) => m.sportsMarketType));
  assert.ok(types.has("moneyline"), "moneyline survives after group-then-cap");
  assert.ok(types.has("totals"), "totals survives after group-then-cap");
  assert.ok(types.has("spreads"), "spreads present");
  assert.ok(types.has("first_td_scorer"), "first TD survives after group-then-cap");
  assert.ok(capped.markets.filter((m) => m.sportsMarketType === "spreads").length <= 40);
  assert.equal(polymarketDisplayGroupKey(giantMarkets[0], { sports: true }), "type:spreads");
  assert.equal(
    polymarketDisplayGroupKey(
      { eventId: "200", groupItemTitle: "Candidate A", title: "Candidate A" },
      { sports: false },
    ),
    "event:200",
  );

  // Non-sports: candidates under parent event; another race stays a separate broader group.
  const election = capPolymarketRelatedAfterGrouping(
    [
      {
        venue: "polymarket",
        id: "c1",
        eventId: "500",
        eventTitle: "Dem nominee",
        groupItemTitle: "A",
        title: "A",
      },
      {
        venue: "polymarket",
        id: "c2",
        eventId: "500",
        eventTitle: "Dem nominee",
        groupItemTitle: "B",
        title: "B",
      },
      {
        venue: "polymarket",
        id: "c3",
        eventId: "600",
        eventTitle: "Other race",
        groupItemTitle: "X",
        title: "X",
      },
    ],
    { sports: false, perGroupCap: 10, totalCap: 40 },
  );
  assert.equal(election.groupCount, 2);
  const byEvent = groupRelatedMarkets(election.markets, { venue: "polymarket" });
  assert.equal(byEvent.length, 2);
  assert.ok(byEvent.some((g) => g.title === "Dem nominee" && g.count === 2));
  assert.ok(byEvent.some((g) => g.title === "Other race" && g.count === 1));
}

{
  const parent = { id: "1462125", gameId: 19648, markets: [{ id: "a" }] };
  const firstTd = {
    id: "1525947",
    gameId: 19648,
    title: "Vikings vs. Patriots - First Touchdown Scorer",
    markets: [{ id: "b" }],
  };
  const merged = mergePolymarketOccurrenceEvents(parent, [firstTd]);
  assert.deepEqual(
    merged.map((e) => e.id),
    ["1462125", "1525947"],
  );
  // Sibling failure path: empty siblings still keeps parent.
  assert.equal(mergePolymarketOccurrenceEvents(parent, []).length, 1);
  assert.equal(mergePolymarketOccurrenceEvents(parent, [])[0].id, "1462125");
}

assert.equal(isPolymarketTimeoutError(Object.assign(new Error("Aborted"), { name: "TimeoutError" })), true);
assert.equal(isPolymarketTimeoutError(new Error("Request timed out")), true);
assert.equal(isPolymarketTimeoutError(new Error("boom")), false);

{
  assert.deepEqual(mapPolymarketSportsFamily("first_half_spreads"), {
    familyId: "spreads",
    familyTitle: "Spreads",
    periodId: "1h",
    periodTitle: "1H",
  });
  assert.equal(mapPolymarketSportsFamily("q1_spreads").periodId, "q1");
  assert.equal(mapPolymarketSportsFamily("spreads").periodId, "full");
  assert.equal(mapPolymarketSportsFamily("moneyline").familyId, "moneylines");

  // Kalshi: group by event_ticker; family via series/scope — never series alone.
  const kalshiSpreadsA = [
    {
      venue: "kalshi",
      ticker: "KXNFLSPREAD-A-1",
      eventTicker: "KXNFLSPREAD-26DEC10MINNE",
      seriesTicker: "KXNFLSPREAD",
      competitionScope: "Spread",
      floorStrike: -3.5,
      title: "MIN -3.5",
    },
    {
      venue: "kalshi",
      ticker: "KXNFLSPREAD-A-2",
      eventTicker: "KXNFLSPREAD-26DEC10MINNE",
      seriesTicker: "KXNFLSPREAD",
      competitionScope: "Spread",
      floorStrike: -2.5,
      title: "MIN -2.5",
    },
  ];
  const kalshiSpreadsB = [
    {
      venue: "kalshi",
      ticker: "KXNFLSPREAD-B-1",
      eventTicker: "KXNFLSPREAD-26DEC10OTHER",
      seriesTicker: "KXNFLSPREAD",
      competitionScope: "Spread",
      floorStrike: -7,
      title: "OTHER -7",
    },
  ];
  const kalshiGrouped = groupKalshiRelatedMarkets([...kalshiSpreadsA, ...kalshiSpreadsB]);
  assert.equal(kalshiGrouped.length, 2, "two event_tickers → two groups (series alone would wrongly merge)");
  assert.equal(kalshiGrouped[0].count + kalshiGrouped[1].count, 3);
  const minne = kalshiGrouped.find((g) => g.id.includes("MINNE"));
  assert.ok(minne);
  assert.equal(minne.subtitle, "", "sports family subtitle skips raw event_ticker when no eventTitle");
  assert.deepEqual(
    minne.markets.map((m) => m.floorStrike),
    [-3.5, -2.5],
    "floor_strike ascending",
  );
  assert.deepEqual(
    sortKalshiByStrike([{ floorStrike: 5 }, { floorStrike: 1 }, { capStrike: 2 }]).map((m) => m.floorStrike ?? m.capStrike),
    [1, 5, 2],
  );

  // Polymarket: map spread-like types into one Spreads family with period subgroups.
  const polySports = [
    { venue: "polymarket", id: "1", eventId: "e1", sportsMarketType: "spreads", line: -3.5, title: "Full -3.5", groupItemThreshold: "1" },
    { venue: "polymarket", id: "2", eventId: "e1", sportsMarketType: "spreads", line: -2.5, title: "Full -2.5", groupItemThreshold: "1" },
    { venue: "polymarket", id: "3", eventId: "e1", sportsMarketType: "first_half_spreads", line: -3.5, title: "1H -3.5", groupItemThreshold: "1" },
    { venue: "polymarket", id: "4", eventId: "e1", sportsMarketType: "q1_spreads", line: -1.5, title: "Q1 -1.5", groupItemThreshold: "1" },
    { venue: "polymarket", id: "5", eventId: "e1", sportsMarketType: "moneyline", title: "ML" },
  ];
  const polyGrouped = groupPolymarketSportsMarkets(polySports);
  const spreadsFamily = polyGrouped.find((g) => g.title === "Spreads");
  assert.ok(spreadsFamily);
  assert.equal(spreadsFamily.count, 4);
  assert.ok(Array.isArray(spreadsFamily.subgroups));
  assert.equal(spreadsFamily.subgroups.length, 3);
  // Same groupItemThreshold across periods must not collapse into one ladder.
  const full = spreadsFamily.subgroups.find((s) => s.title === "Full game");
  assert.equal(full?.count, 2);
  assert.deepEqual(
    sortPolymarketByLine(full.markets).map((m) => m.line),
    [-3.5, -2.5],
  );

  // Props without participant id stay in one type family (no invented ladders).
  const propsNoId = groupPolymarketSportsMarkets([
    { venue: "polymarket", id: "p1", sportsMarketType: "first_td_scorer", title: "Player A", groupItemTitle: "Player A" },
    { venue: "polymarket", id: "p2", sportsMarketType: "first_td_scorer", title: "Player B", groupItemTitle: "Player B" },
  ]);
  assert.equal(propsNoId.length, 1);

  const propsWithId = groupPolymarketSportsMarkets([
    { venue: "polymarket", id: "p1", sportsMarketType: "player_points", athleteId: "a1", title: "A 20+", line: 20 },
    { venue: "polymarket", id: "p2", sportsMarketType: "player_points", athleteId: "a1", title: "A 25+", line: 25 },
    { venue: "polymarket", id: "p3", sportsMarketType: "player_points", athleteId: "a2", title: "B 20+", line: 20 },
  ]);
  assert.equal(propsWithId.length, 2, "verified participant id → separate ladders");

  // Non-sports default: parent event; do not merge distinct Poly events.
  const nonSports = groupRelatedMarkets(
    [
      { venue: "polymarket", id: "1", eventId: "100", eventTitle: "Election A", title: "Yes", groupItemTitle: "Yes" },
      { venue: "polymarket", id: "2", eventId: "100", eventTitle: "Election A", title: "No", groupItemTitle: "No" },
      { venue: "polymarket", id: "3", eventId: "200", eventTitle: "Election B", title: "Yes", groupItemTitle: "Yes" },
    ],
    { venue: "polymarket" },
  );
  assert.equal(nonSports.length, 2);

  // Broader sports series: many gameIds → stay event-scoped (do not mix fixtures).
  const broaderSports = groupRelatedMarkets(
    [
      {
        venue: "polymarket",
        id: "b1",
        eventId: "e1",
        eventTitle: "Game A",
        gameId: "1",
        sportsMarketType: "spreads",
        line: -3,
        title: "A -3",
      },
      {
        venue: "polymarket",
        id: "b2",
        eventId: "e2",
        eventTitle: "Game B",
        gameId: "2",
        sportsMarketType: "spreads",
        line: -7,
        title: "B -7",
      },
    ],
    { venue: "polymarket" },
  );
  assert.equal(broaderSports.length, 2, "broader series stays one group per event");
  assert.ok(broaderSports.every((g) => g.id.includes(":event:")));

  const kalshiTemp = groupRelatedMarkets(
    [
      { venue: "kalshi", ticker: "T1", eventTicker: "KXHIGHNY-26", floorStrike: 70, title: "70+" },
      { venue: "kalshi", ticker: "T2", eventTicker: "KXHIGHNY-26", floorStrike: 75, title: "75+" },
      { venue: "kalshi", ticker: "T3", eventTicker: "KXHIGHNY-27", floorStrike: 70, title: "70+" },
    ],
    { venue: "kalshi" },
  );
  assert.equal(kalshiTemp.length, 2, "temperature bins group by event_ticker");
}

{
  clearRelatedExploreSeed();
  armRelatedExploreSeed({ venue: "kalshi", ticker: "KXTEST" });
  assert.equal(peekRelatedExploreSeed()?.ticker, "KXTEST");
  assert.equal(takeRelatedExploreSeed()?.ticker, "KXTEST");
  assert.equal(takeRelatedExploreSeed(), null);
}

{
  clearRelatedConnectSeed();
  armRelatedConnectSeed({
    integrationId: "kalshiLive",
    pick: { id: "market:KXTEST", kind: "market", ticker: "KXTEST" },
  });
  assert.equal(peekRelatedConnectSeed()?.integrationId, "kalshiLive");
  assert.equal(peekRelatedConnectSeed()?.relatedFlow, true);
  assert.equal(peekRelatedConnectSeed()?.placeDashboard, false);
  assert.equal(takeRelatedConnectSeed()?.pick?.ticker, "KXTEST");
  // Active seed survives take so table-load Strict Mode re-runs can re-apply the pick.
  assert.equal(takeRelatedConnectSeed()?.pick?.ticker, "KXTEST");
  assert.equal(peekRelatedConnectSeed()?.pick?.ticker, "KXTEST");
  clearRelatedConnectSeed();
  assert.equal(takeRelatedConnectSeed(), null);
  assert.equal(peekRelatedConnectSeed(), null);
}

{
  clearRelatedConnectSeed();
  armRelatedConnectSeed({
    integrationId: "kalshiLive",
    pick: { id: "market:KXTEST", kind: "market", ticker: "KXTEST" },
    relatedFlow: false,
    placeDashboard: true,
  });
  assert.equal(peekRelatedConnectSeed()?.relatedFlow, false);
  assert.equal(peekRelatedConnectSeed()?.placeDashboard, true);
  clearRelatedConnectSeed();
}

{
  const kalshi = await relatedMarketToConnectPick({
    venue: "kalshi",
    ticker: "KXNFLGAME-26DEC10MINNE-MIN",
    title: "Minnesota wins",
  });
  assert.equal(kalshi?.integrationId, "kalshiLive");
  assert.equal(kalshi?.pick?.ticker, "KXNFLGAME-26DEC10MINNE-MIN");
  assert.equal(kalshi?.pick?.id, "market:KXNFLGAME-26DEC10MINNE-MIN");
  assert.equal(kalshi?.pick?.kind, "market");
}

console.log("relatedMarkets.node.test.js: ok");
