import assert from "node:assert/strict";
import {
  acceptOverlayResponse,
  articleMatchesContract,
  centaurCoverage,
  centaurHistoryCacheKey,
  centaurRangeNarrowed,
  clusterMarkers,
  collectCentaurTrades,
  placeOverlayCard,
  contractNewsPlan,
  isProtocolOrBurnWallet,
  mapCentaurTradeEvent,
  mapWhaleBuy,
  overlayResultKey,
  plannedOverlayRequests,
  qualifyWhaleVolume,
  recordedUsdVolume,
  seedCentaurTrades,
  chartValueAtTime,
  selectContractNews,
  spreadWhaleMarkers,
  whaleOddsForChart,
  whaleProfileImage,
  whaleRequestAllowed,
  whaleTraderName,
} from "./chartOverlays.js";
import { livelineLineLayout } from "./livelineProjection.js";

const plan = contractNewsPlan(
  "Will Bitcoin hit $95,000 by December 31, 2026?",
  "What price will Bitcoin hit in 2026?",
  "$95,000",
);
assert.equal(plan.searchable, true);
assert.equal(plan.entity, "Bitcoin");
assert.deepEqual(plan.searchTerms, ["Bitcoin"]);
assert.equal(plan.subjects.includes("what"), false);
assert.equal(plan.strikes.includes("95000"), true);
assert.equal(plan.strikes.includes("2026"), false);
assert.equal(plan.searchTerms.includes("95,000"), false);

assert.equal(
  articleMatchesContract({ title: "Fed holds rates steady after policy meeting" }, plan),
  false,
  "unrelated headline is rejected",
);
assert.equal(articleMatchesContract({ title: "Bitcoin miners expand capacity in Texas" }, plan), true);
assert.equal(articleMatchesContract({ title: "Bitcoin could hit $95,000 before the end of 2026" }, plan), true);
assert.equal(articleMatchesContract({ title: "Bitcoin could hit $95 , 000 before the end of 2026" }, plan), true);
assert.equal(articleMatchesContract({ title: "Bitcoin rally in 2024 surprised traders" }, plan), false);
assert.equal(
  articleMatchesContract({ title: "Best Crypto Casinos in 2026 - Top Bitcoin Casinos Reviewed by Experts" }, plan),
  true,
  "a headline that names the event asset stays with the event",
);
assert.equal(
  articleMatchesContract({ title: "Bitcoin Approaches $60,000 as ETF Outflows Surpass $2.5 Billion in 2026" }, plan),
  true,
);

const hundred = contractNewsPlan(
  "Will Bitcoin reach $100,000 by December 31, 2026?",
  "What price will Bitcoin hit in 2026?",
  "↑ reach $100,000",
);
assert.equal(hundred.strikes.includes("100000"), true);
assert.equal(
  articleMatchesContract({ title: "Metaplanet Drops 2026 Goal to Hold 100,000 Bitcoin, Keeps Long-Term Strategy" }, hundred),
  true,
  "event news keeps a Bitcoin headline even when the selected strike differs",
);
assert.equal(
  articleMatchesContract({ title: "Forget GBTC. BlackRock Charges $1,250 Less a Year to Hold the Same Bitcoin on $100,000" }, hundred),
  true,
);
assert.equal(
  articleMatchesContract({ title: "Bitcoin price prediction 2026: Can Bitcoin hit $100,000 in the next 12 months?" }, hundred),
  true,
);
assert.equal(
  articleMatchesContract({ title: "Bitcoin path to $100,000 splits analysts as rate risks loom" }, hundred),
  true,
);

const kept = selectContractNews(
  [
    { title: "Bitcoin could hit $95,000 before the end of 2026", url: "https://a.example/1", t: 1_700_000_000_000, precision: "seen", provider: "gdelt" },
    { title: "Bitcoin could hit $95,000 before the end of 2026", url: "https://b.example/1", t: 1_700_000_100_000, precision: "seen", provider: "gdelt" },
    { title: "Fed holds rates steady after policy meeting", url: "https://c.example/1", t: 1_700_000_200_000, precision: "seen", provider: "gdelt" },
  ],
  plan,
);
assert.equal(kept.length, 1);

const tickerOnly = contractNewsPlan("Bitcoin", "", "BTC");
assert.equal(tickerOnly.searchable, true);
assert.equal(tickerOnly.entity, "Bitcoin");
assert.deepEqual(tickerOnly.searchTerms, ["Bitcoin"]);

const spx = contractNewsPlan(
  "Will S&P 500 (SPX) hit $10,000 (HIGH) in December?",
  "What will S&P 500 (SPX) hit by end of December?",
  "↑ hit $10,000",
);
assert.equal(spx.entity, "S&P 500");
assert.deepEqual(spx.searchTerms, ["S&P 500"]);
assert.equal(articleMatchesContract({ title: "S&P 500 heads for an average return year" }, spx), true);
assert.equal(articleMatchesContract({ title: "SPX climbs after the jobs report" }, spx), true);
assert.equal(articleMatchesContract({ title: "Wall Street futures rise before the open" }, spx), false);

const fed = contractNewsPlan(
  "Will the Fed decrease interest rates by 50+ bps after the January 2027 meeting?",
  "Fed Decision in January?",
  "50+ bps decrease",
);
assert.equal(fed.entity, "Fed");
assert.equal(articleMatchesContract({ title: "Federal Reserve ignores demands and raises interest rates" }, fed), true);
assert.equal(articleMatchesContract({ title: "Bitcoin miners expand capacity in Texas" }, fed), false);

const trade = mapCentaurTradeEvent(
  {
    id: 44,
    type: "open",
    direction: "long",
    price: 97250.5,
    priceStatus: "provisional",
    quoteSymbol: "USD",
    assetId: 1,
    traderId: 9,
    positionId: 3,
    timeOfEvent: "2026-12-01T12:00:00Z",
  },
  { writtenAt: "2026-12-01T12:05:00Z", trader: { id: 9, name: "Ada" }, source: { url: "https://t.example/p" } },
  1,
);
assert.equal(trade.rail, true);
assert.equal(trade.odds, null);
assert.equal(trade.underlyingPrice, 97250.5);
assert.equal(trade.detail.action, "Opened");
assert.equal(trade.detail.direction, "Long");
assert.equal(trade.detail.timeLabel, "Event time");
assert.equal(trade.detail.sourceUrl, "https://t.example/p");
assert.match(trade.detail.venueNote, /not a Kalshi or Polymarket fill/);

const postedOnly = mapCentaurTradeEvent(
  {
    id: 48,
    type: "open",
    assetId: 1,
    traderId: 9,
    timeOfEvent: "2026-12-01T12:05:00Z",
    price: 47735.68064805471,
    quoteSymbol: "USDT",
  },
  { writtenAt: "2026-12-01T12:05:00Z", trader: { id: 9, name: "Ada" }, source: { url: "cost" } },
  1,
);
assert.equal(postedOnly.detail.timeLabel, "Event time");
assert.equal(postedOnly.time, Date.parse("2026-12-01T12:05:00Z") / 1000);
assert.equal(postedOnly.detail.sourceUrl, "");

assert.equal(
  mapCentaurTradeEvent(
    { id: 45, type: "close", assetId: 1, traderId: 9 },
    { writtenAt: "2026-12-01T12:05:00Z", trader: { name: "Ada" } },
    1,
  ),
  null,
);
assert.equal(
  mapCentaurTradeEvent(
    { id: 49, type: "open", assetId: 1, autoGenerated: true, assumed: true, timeOfEvent: "2026-12-01T12:00:00Z" },
    null,
    1,
  ),
  null,
);
const inferred = mapCentaurTradeEvent(
  { id: 50, type: "open", assetId: 1, assumed: true, retrospective: true, timeOfEvent: "2026-11-01T12:00:00Z", messageId: "msg-1" },
  null,
  1,
);
assert.deepEqual(inferred.detail.reportLabels, ["Inferred", "Retrospective"]);
assert.equal(inferred.detail.messageId, "msg-1");
assert.equal(inferred.odds, null);

assert.equal(
  mapCentaurTradeEvent({ id: 46, type: "open", assetId: 2, price: 1 }, { writtenAt: "2026-12-01T12:05:00Z" }, 1),
  null,
);

const seeded = seedCentaurTrades(
  {
    writtenAt: "2026-12-01T12:05:00Z",
    trader: { id: 9, name: "Ada" },
    events: [
      { id: 44, type: "open", assetId: 1, direction: "long", price: 100, timeOfEvent: "2026-12-01T12:00:00Z" },
      { id: 47, type: "open", assetId: 8, direction: "short", price: 20, timeOfEvent: "2026-12-01T12:00:00Z" },
    ],
    views: [{ id: 1, assetId: 1, direction: "long" }],
  },
  1,
);
assert.deepEqual(
  seeded.map((row) => row.id),
  ["centaur:44"],
);

const collected = collectCentaurTrades(
  [
    {
      writtenAt: "2026-12-01T12:05:00Z",
      events: [
        { id: 44, type: "open", assetId: 1, timeOfEvent: "2026-12-01T12:00:00Z" },
        { id: 44, type: "open", assetId: 1, timeOfEvent: "2026-12-01T12:00:00Z" },
      ],
    },
  ],
  1,
);
assert.equal(collected.length, 1);

const yesBuy = mapWhaleBuy(
  {
    proxy_wallet: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    condition_id: "0xcond",
    asset: "yes-token",
    side: "BUY",
    outcome: "Yes",
    size: 120,
    price: 0.42,
    timestamp: 1_700_000_000,
    transaction_hash: "0xhash",
  },
  {
    wallet: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    conditionId: "0xcond",
    yesTokenId: "yes-token",
    noTokenId: "no-token",
  },
);
assert.equal(yesBuy.detail.outcome, "YES");
assert.equal(yesBuy.odds, 0.42);
assert.equal(yesBuy.rail, false);

const noBuy = mapWhaleBuy(
  {
    proxy_wallet: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    condition_id: "0xcond",
    asset: "no-token",
    side: "BUY",
    outcome: "No",
    size: 80,
    price: 0.61,
    timestamp: 1_700_000_100,
    transaction_hash: "0xhash",
  },
  {
    wallet: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    conditionId: "0xcond",
    yesTokenId: "yes-token",
    noTokenId: "no-token",
  },
);
assert.equal(noBuy.detail.outcome, "NO");
assert.equal(noBuy.detail.outcomeLabel, "NO bought");
assert.equal(noBuy.odds, 0.39);
assert.equal(noBuy.rail, false);

const picturedBuy = mapWhaleBuy(
  {
    proxy_wallet: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    condition_id: "0xcond",
    asset: "yes-token",
    side: "BUY",
    outcome: "Yes",
    size: 10,
    price: 0.2,
    timestamp: 1_700_000_200,
    transaction_hash: "0xhash2",
    name: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb-1",
    pseudonym: "Quiet-Harbor",
    profile_image: "https://example.com/trader.png",
  },
  {
    wallet: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    conditionId: "0xcond",
    yesTokenId: "yes-token",
    noTokenId: "no-token",
  },
);
assert.equal(picturedBuy.avatarUrl, "https://example.com/trader.png");
assert.equal(picturedBuy.label, "Quiet-Harbor");
assert.equal(picturedBuy.detail.traderName, "Quiet-Harbor");
assert.equal(whaleProfileImage({ profile_image: "https://example.com/a.png" }), "https://example.com/a.png");
assert.equal(whaleTraderName({ name: "0xabc123ffffff", pseudonym: "Soft-Pine" }), "Soft-Pine");
assert.equal(whaleOddsForChart(noBuy, "yes"), 0.39);
assert.equal(whaleOddsForChart(noBuy, "no"), 0.61);
assert.equal(whaleOddsForChart(yesBuy, "no"), 0.58);
assert.notEqual(noBuy.id, yesBuy.id);

const spread = spreadWhaleMarkers(
  [
    { id: "w1", x: 40, y: 80 },
    { id: "w2", x: 42, y: 81 },
    { id: "w3", x: 41, y: 79 },
  ],
  22,
);
assert.equal(spread.length, 3);
assert.equal(spread.every((cluster) => cluster.markers.length === 1), true);
assert.equal(new Set(spread.map((cluster) => cluster.x)).size, 3);

assert.equal(
  chartValueAtTime(
    [
      { time: 100, value: 0.2 },
      { time: 200, value: 0.6 },
    ],
    150,
    0.9,
  ),
  0.4,
);
assert.equal(chartValueAtTime([{ time: 100, value: 0.2 }], 40, 0.9), 0.2);
assert.equal(chartValueAtTime([], 150, 0.55), 0.55);
assert.notEqual(chartValueAtTime([{ time: 100, value: 0.33 }], 100, 0.9), trade.underlyingPrice);

assert.equal(whaleRequestAllowed("kalshi", "0xcond"), false);
assert.equal(whaleRequestAllowed("polymarket", "0xcond"), true);
assert.equal(whaleRequestAllowed("polymarket", ""), false);

assert.deepEqual(plannedOverlayRequests({ news: false, centaur: false, whales: false }), []);
assert.deepEqual(plannedOverlayRequests({ news: true, centaur: false, whales: true }), ["news", "whales"]);

const keyA = overlayResultKey({ contract: "polymarket:aaa", layer: "news", context: "btc", window: "1:2" });
const keyB = overlayResultKey({ contract: "polymarket:bbb", layer: "news", context: "btc", window: "1:2" });
assert.equal(acceptOverlayResponse(keyB, keyA), false);
assert.equal(acceptOverlayResponse(keyA, keyA), true);

assert.equal(recordedUsdVolume({ data: { volume: 5_000_000 } }), null);
assert.equal(recordedUsdVolume({ data: { volume_usdc: 1_250_000 } }), 1_250_000);
assert.deepEqual(qualifyWhaleVolume(null), { qualifies: false, status: "unknown" });
assert.equal(qualifyWhaleVolume(1_000_000).qualifies, true);
assert.equal(qualifyWhaleVolume(999_999).qualifies, false);

assert.equal(isProtocolOrBurnWallet("0x4bfb41d5b3570defd03c39a9a4d8de6bd8b8982e"), true);
assert.equal(isProtocolOrBurnWallet("0x000000000000000000000000000000000000dead"), true);
assert.equal(isProtocolOrBurnWallet("0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"), false);

const layout = livelineLineLayout({
  width: 400,
  height: 240,
  windowSecs: 3600,
  nowSec: 1_700_003_600,
  momentum: true,
  points: [
    { time: 1_700_000_000, value: 0.2 },
    { time: 1_700_003_500, value: 0.8 },
  ],
  currentValue: 0.8,
});
const mid = (layout.leftEdge + layout.rightEdge) / 2;
assert.ok(Math.abs(layout.toX(mid) - (layout.pad.left + layout.chartW / 2)) < 1e-6);
assert.equal(layout.inWindow(layout.leftEdge - 10), false);
assert.equal(layout.inWindow(layout.now), true);
const guessed = 10 + ((1_700_001_800 - 1_700_000_000) / (1_700_003_500 - 1_700_000_000)) * 340;
assert.notEqual(Math.round(layout.toX(1_700_001_800)), Math.round(guessed));

const nearBottom = placeOverlayCard({
  anchorX: 48,
  anchorY: 460,
  cardWidth: 256,
  cardHeight: 280,
  areaWidth: 420,
  areaHeight: 500,
});
assert.ok(nearBottom.top >= 8, "card stays below the chart top");
assert.ok(nearBottom.top + 280 <= 500 - 8, "tall card near the marker stays inside the chart");
assert.ok(nearBottom.left >= 8, "card stays inside the left edge");
assert.ok(nearBottom.left + 256 <= 420 - 8, "card stays inside the right edge");
assert.equal(nearBottom.maxHeight, 484);

const tallerThanChart = placeOverlayCard({
  anchorX: 200,
  anchorY: 240,
  cardWidth: 256,
  cardHeight: 900,
  areaWidth: 420,
  areaHeight: 360,
});
assert.equal(tallerThanChart.top, 8);
assert.equal(tallerThanChart.maxHeight, 344);
assert.ok(tallerThanChart.top + tallerThanChart.maxHeight <= 360 - 8, "overflowing card fills the chart and can scroll");

const clusters = clusterMarkers(
  [
    { id: "a", x: 40, y: 40 },
    { id: "b", x: 44, y: 42 },
    { id: "c", x: 120, y: 40 },
  ],
  16,
);
assert.equal(clusters.length, 2);
assert.equal(clusters[0].markers.length, 2);

const coverage = centaurCoverage({
  hasMore: true,
  pages: 5,
  pageCap: 5,
  rangeNarrowed: false,
});
assert.equal(coverage.partial, true);
assert.match(coverage.note, /Partial coverage/);
assert.equal(
  centaurRangeNarrowed(Date.parse("2026-09-01T00:00:00Z"), Date.parse("2026-11-01T00:00:00Z"), {
    startTime: "2026-10-01T00:00:00Z",
    endTime: "2026-11-01T00:00:00Z",
  }),
  true,
);
assert.equal(centaurHistoryCacheKey(7, 1_700_000_000_000, 1_700_100_000_000), centaurHistoryCacheKey(7, 1_700_000_000_000, 1_700_100_000_000));

console.log("chartOverlays.node.test.js ok");
