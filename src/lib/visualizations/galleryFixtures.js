/**
 * Representative sheets and holder rows for the visualization gallery.
 * Field names match the dataset registry so canonical components can draw them.
 */

const NOW = Date.UTC(2026, 11, 20, 18, 0, 0);
const HOUR = 3_600_000;
const DAY = 86_400_000;

function columns(ids) {
  return ids.map((id) => ({ id, title: id }));
}

function sheet({ id, title, table, integrationId, columns: ids, records, extra = {} }) {
  return {
    id,
    type: "sheet",
    title,
    table,
    integrationId,
    columns: columns(ids),
    records,
    ...extra,
  };
}

function seriesPoints(count, start, step, valueAt) {
  return Array.from({ length: count }, (_, index) => ({
    t: start + index * step,
    value: valueAt(index),
  }));
}

const CANDLE_POINTS = seriesPoints(18, NOW - 17 * HOUR, HOUR, (index) => 0.42 + Math.sin(index / 3) * 0.08);

export const GALLERY_SHEETS = {
  candles: sheet({
    id: "gallery-candles",
    title: "Candlesticks · KXPRES-26-DJT",
    table: "candlesticks",
    integrationId: "kalshi",
    columns: ["market_ticker", "end_period_ts", "price_open_dollars", "price_high_dollars", "price_low_dollars", "price_close_dollars", "volume_fp"],
    records: CANDLE_POINTS.map((point, index) => {
      const open = point.value;
      const close = point.value + (index % 2 === 0 ? 0.015 : -0.012);
      return {
        market_ticker: "KXPRES-26-DJT",
        end_period_ts: Math.floor(point.t / 1000),
        price_open_dollars: open,
        price_high_dollars: Math.max(open, close) + 0.01,
        price_low_dollars: Math.min(open, close) - 0.01,
        price_close_dollars: close,
        volume_fp: 1200 + index * 80,
      };
    }),
  }),
  "candles:event": sheet({
    id: "gallery-event-candles",
    title: "Event prices · 2028 election",
    table: "event_candlesticks",
    integrationId: "kalshi",
    columns: ["market_ticker", "end_period_ts", "price_open_dollars", "price_high_dollars", "price_low_dollars", "price_close_dollars", "volume_fp"],
    records: ["KXPRES-26-DJT", "KXPRES-26-HARRIS", "KXPRES-26-OTHER"].flatMap((ticker, marketIndex) =>
      CANDLE_POINTS.map((point) => ({
        market_ticker: ticker,
        end_period_ts: Math.floor(point.t / 1000),
        price_open_dollars: 0.2 + marketIndex * 0.18,
        price_high_dollars: 0.24 + marketIndex * 0.18,
        price_low_dollars: 0.18 + marketIndex * 0.18,
        price_close_dollars: 0.22 + marketIndex * 0.18 + Math.sin(point.t / HOUR) * 0.02,
        volume_fp: 800,
      })),
    ),
  }),
  "trades:one": sheet({
    id: "gallery-trades-one",
    title: "Trades · Will WTI hit $150?",
    table: "getTradesByMarket",
    integrationId: "polymarket",
    columns: ["condition_id", "outcome", "token_id", "timestamp", "price", "size", "side"],
    records: seriesPoints(24, NOW - 23 * HOUR, HOUR, (index) => 0.38 + index * 0.008).map((point, index) => ({
      condition_id: "0xwti",
      outcome: index % 3 === 0 ? "No" : "Yes",
      token_id: index % 3 === 0 ? "no-wti" : "yes-wti",
      timestamp: Math.floor(point.t / 1000),
      price: point.value,
      size: 40 + index * 3,
      side: index % 2 === 0 ? "BUY" : "SELL",
    })),
  }),
  "trades:many": sheet({
    id: "gallery-trades-many",
    title: "Trades · election markets",
    table: "getTradesByMarket",
    integrationId: "polymarket",
    columns: ["condition_id", "outcome", "token_id", "timestamp", "price", "size", "side"],
    records: [
      { condition_id: "0xpres", outcome: "Yes", token_id: "yes-pres", timestamp: Math.floor(NOW / 1000) - 3600, price: 0.55, size: 220, side: "BUY" },
      { condition_id: "0xpres", outcome: "Yes", token_id: "yes-pres", timestamp: Math.floor(NOW / 1000) - 1800, price: 0.56, size: 140, side: "SELL" },
      { condition_id: "0xsenate", outcome: "Yes", token_id: "yes-senate", timestamp: Math.floor(NOW / 1000) - 2400, price: 0.48, size: 310, side: "BUY" },
      { condition_id: "0xhouse", outcome: "No", token_id: "no-house", timestamp: Math.floor(NOW / 1000) - 900, price: 0.33, size: 90, side: "BUY" },
    ],
  }),
  price_history: sheet({
    id: "gallery-price-history",
    title: "Price · Will WTI hit $150?",
    table: "getBatchPricesHistory",
    integrationId: "polymarket",
    columns: ["token_id", "outcome", "t", "p"],
    records: seriesPoints(30, NOW - 29 * HOUR, HOUR, (index) => 0.41 + Math.sin(index / 4) * 0.06).flatMap((point) => [
      { token_id: "yes-wti", outcome: "Yes", t: Math.floor(point.t / 1000), p: point.value },
      { token_id: "no-wti", outcome: "No", t: Math.floor(point.t / 1000), p: 1 - point.value },
    ]),
  }),
  "price_history:token": sheet({
    id: "gallery-price-token",
    title: "Outcome price · Yes",
    table: "getTokenPriceHistory",
    integrationId: "polymarket",
    columns: ["token_id", "outcome", "timestamp", "price"],
    records: seriesPoints(24, NOW - 23 * HOUR, HOUR, (index) => 0.52 + Math.cos(index / 5) * 0.05).map((point) => ({
      token_id: "yes-wti",
      outcome: "Yes",
      timestamp: Math.floor(point.t / 1000),
      price: point.value,
    })),
  }),
  orderbook: sheet({
    id: "gallery-orderbook",
    title: "Orderbook(s) · Will WTI hit $150?",
    table: "getOrderbooks",
    integrationId: "polymarket",
    columns: ["token_id", "outcome", "price", "size", "side"],
    records: [
      { token_id: "yes-wti", outcome: "Yes", price: 0.54, size: 180, side: "bid" },
      { token_id: "yes-wti", outcome: "Yes", price: 0.53, size: 260, side: "bid" },
      { token_id: "yes-wti", outcome: "Yes", price: 0.52, size: 410, side: "bid" },
      { token_id: "yes-wti", outcome: "Yes", price: 0.51, size: 520, side: "bid" },
      { token_id: "yes-wti", outcome: "Yes", price: 0.55, size: 150, side: "ask" },
      { token_id: "yes-wti", outcome: "Yes", price: 0.56, size: 240, side: "ask" },
      { token_id: "yes-wti", outcome: "Yes", price: 0.57, size: 330, side: "ask" },
      { token_id: "yes-wti", outcome: "Yes", price: 0.58, size: 470, side: "ask" },
    ],
    extra: { pull: { marketTitle: "Will WTI hit $150?", side: "Yes" } },
  }),
  "quote:market": sheet({
    id: "gallery-quote-market",
    title: "Market price",
    table: "getMarketPrices",
    integrationId: "polymarket",
    columns: ["token_id", "market_title", "outcome", "buy_price", "sell_price"],
    records: [
      { token_id: "yes-wti", market_title: "Will WTI hit $150?", outcome: "Yes", buy_price: 0.54, sell_price: 0.56 },
      { token_id: "no-wti", market_title: "Will WTI hit $150?", outcome: "No", buy_price: 0.44, sell_price: 0.46 },
    ],
  }),
  "quote:midpoint": sheet({
    id: "gallery-quote-mid",
    title: "Midpoint",
    table: "getMidpointPrices",
    integrationId: "polymarket",
    columns: ["token_id", "market_title", "outcome", "midpoint_price"],
    records: [
      { token_id: "yes-wti", market_title: "Will WTI hit $150?", outcome: "Yes", midpoint_price: 0.55 },
      { token_id: "no-wti", market_title: "Will WTI hit $150?", outcome: "No", midpoint_price: 0.45 },
    ],
  }),
  "quote:trade": sheet({
    id: "gallery-quote-trade",
    title: "Last traded price",
    table: "getLastTradePrices",
    integrationId: "polymarket",
    columns: ["token_id", "market_title", "outcome", "last_trade_price", "last_trade_side"],
    records: [
      { token_id: "yes-wti", market_title: "Will WTI hit $150?", outcome: "Yes", last_trade_price: 0.55, last_trade_side: "BUY" },
      { token_id: "no-wti", market_title: "Will WTI hit $150?", outcome: "No", last_trade_price: 0.45, last_trade_side: "SELL" },
    ],
  }),
  quote: sheet({
    id: "gallery-quote",
    title: "Bid / ask",
    table: "gallery-quote",
    integrationId: "polymarket",
    columns: ["market_title", "bid", "ask"],
    records: [{ market_title: "Will WTI hit $150?", bid: 0.54, ask: 0.56 }],
    extra: {
      dataset: {
        datasetType: "quote",
        sourceTable: "gallery-quote",
        shape: "snapshot",
        fields: { label: "market_title", bid: "bid", ask: "ask", value: "bid" },
        seriesKeys: [],
        required: ["bid"],
      },
    },
  }),
  spread: sheet({
    id: "gallery-spread",
    title: "Spread",
    table: "getSpreads",
    integrationId: "polymarket",
    columns: ["token_id", "market_title", "outcome", "spread"],
    records: [
      { token_id: "yes-wti", market_title: "Will WTI hit $150?", outcome: "Yes", spread: 0.02 },
      { token_id: "yes-pres", market_title: "Will Trump win?", outcome: "Yes", spread: 0.01 },
    ],
  }),
  tick_size: sheet({
    id: "gallery-tick",
    title: "Tick size",
    table: "getTickSize",
    integrationId: "polymarket",
    columns: ["token_id", "market_title", "outcome", "minimum_tick_size"],
    records: [
      { token_id: "yes-wti", market_title: "Will WTI hit $150?", outcome: "Yes", minimum_tick_size: 0.01 },
      { token_id: "no-wti", market_title: "Will WTI hit $150?", outcome: "No", minimum_tick_size: 0.01 },
    ],
  }),
  open_interest: sheet({
    id: "gallery-oi",
    title: "Open interest",
    table: "getOpenInterestCompose",
    integrationId: "polymarket",
    columns: ["condition_id", "value"],
    records: [{ condition_id: "0xwti", value: 1842500 }],
  }),
  "markets:one": sheet({
    id: "gallery-market-one",
    title: "Market",
    table: "getMarkets",
    integrationId: "polymarket",
    columns: ["conditionId", "question", "volume24hr", "closed"],
    records: [{ conditionId: "0xwti", question: "Will WTI hit $150?", volume24hr: 420000, closed: false }],
  }),
  markets: sheet({
    id: "gallery-markets",
    title: "Markets",
    table: "getMarkets",
    integrationId: "polymarket",
    columns: ["conditionId", "question", "volume24hr", "volume", "closed"],
    records: [
      { conditionId: "0x1", question: "Will WTI hit $150?", volume24hr: 420000, volume: 1800000, closed: false },
      { conditionId: "0x2", question: "Fed cuts rates in March?", volume24hr: 310000, volume: 2400000, closed: false },
      { conditionId: "0x3", question: "Chiefs win Super Bowl?", volume24hr: 180000, volume: 960000, closed: false },
      { conditionId: "0x4", question: "BTC above $120k in 2026?", volume24hr: 95000, volume: 720000, closed: false },
    ],
  }),
  "events:one": sheet({
    id: "gallery-event-one",
    title: "Event",
    table: "getEvents",
    integrationId: "polymarket",
    columns: ["id", "title", "volume24hr", "closed"],
    records: [{ id: "evt-election", title: "2028 US presidential election", volume24hr: 2100000, closed: false }],
  }),
  events: sheet({
    id: "gallery-events",
    title: "Events",
    table: "getEvents",
    integrationId: "polymarket",
    columns: ["id", "title", "volume24hr", "closed"],
    records: [
      { id: "evt-election", title: "2028 US presidential election", volume24hr: 2100000, closed: false },
      { id: "evt-fed", title: "March FOMC", volume24hr: 640000, closed: false },
      { id: "evt-nfl", title: "Super Bowl winner", volume24hr: 510000, closed: false },
    ],
  }),
  "series:one": sheet({
    id: "gallery-series-one",
    title: "Series",
    table: "series",
    integrationId: "polymarket",
    columns: ["series:id", "series:title", "series:volume24hr", "series:closed"],
    records: [{ "series:id": "nfl", "series:title": "NFL", "series:volume24hr": 880000, "series:closed": false }],
  }),
  "series:list": sheet({
    id: "gallery-series-list",
    title: "Series list",
    table: "series",
    integrationId: "polymarket",
    columns: ["series:id", "series:title", "series:volume24hr", "series:volume", "series:closed"],
    records: [
      { "series:id": "nfl", "series:title": "NFL", "series:volume24hr": 880000, "series:volume": 4200000, "series:closed": false },
      { "series:id": "nba", "series:title": "NBA", "series:volume24hr": 410000, "series:volume": 2100000, "series:closed": false },
      { "series:id": "fed", "series:title": "FOMC", "series:volume24hr": 260000, "series:volume": 1500000, "series:closed": false },
    ],
  }),
  series: sheet({
    id: "gallery-series",
    title: "Series overview",
    table: "gallery-series",
    integrationId: "polymarket",
    columns: ["series:id", "series:title"],
    records: [{ "series:id": "nfl", "series:title": "NFL" }],
    extra: {
      dataset: {
        datasetType: "series",
        sourceTable: "gallery-series",
        shape: "records",
        fields: { market: "series:id", label: "series:title" },
        seriesKeys: ["series:id"],
        required: ["series:title"],
      },
    },
  }),
  holders: sheet({
    id: "gallery-holders",
    title: "Holders · Will WTI hit $150?",
    table: "getHoldersByMarkets",
    integrationId: "polymarket",
    columns: ["market_title", "name", "amount", "proxy_wallet", "outcome"],
    records: [
      { market_title: "Will WTI hit $150?", name: "ThetaWhale", amount: 182000, proxy_wallet: "0x1111111111111111111111111111111111111111", outcome: "Yes" },
      { market_title: "Will WTI hit $150?", name: "NorthDesk", amount: 94000, proxy_wallet: "0x2222222222222222222222222222222222222222", outcome: "Yes" },
      { market_title: "Will WTI hit $150?", name: "QuietBook", amount: 61000, proxy_wallet: "0x3333333333333333333333333333333333333333", outcome: "Yes" },
      { market_title: "Will WTI hit $150?", name: "Harbor", amount: 44000, proxy_wallet: "0x4444444444444444444444444444444444444444", outcome: "No" },
      { market_title: "Will WTI hit $150?", name: "LateBid", amount: 21000, proxy_wallet: "0x5555555555555555555555555555555555555555", outcome: "No" },
    ],
  }),
  leaderboard: sheet({
    id: "gallery-leaderboard",
    title: "Leaderboard",
    table: "getTraderLeaderboard",
    integrationId: "polymarket",
    columns: ["user_name", "user_id", "pnl", "rank", "volume", "x_username", "verified"],
    records: [
      { user_name: "Theo4", user_id: "0xaaa1", pnl: 420000, rank: 1, volume: 2100000, x_username: "theo4", verified: true },
      { user_name: "Fredi9999", user_id: "0xaaa2", pnl: 310000, rank: 2, volume: 1800000, x_username: "fredi9999", verified: false },
      { user_name: "zxgngl", user_id: "0xaaa3", pnl: 188000, rank: 3, volume: 940000, x_username: "zxgngl", verified: false },
    ],
  }),
  biggest_wins: sheet({
    id: "gallery-wins",
    title: "Biggest wins",
    table: "getBiggestWinners",
    integrationId: "polymarket",
    columns: ["user_name", "user_id", "pnl", "win_rank", "event_title", "kind", "initial_value"],
    records: [
      { user_name: "Theo4", user_id: "0xaaa1", pnl: 86000, win_rank: 1, event_title: "Election night", kind: "win", initial_value: 12000 },
      { user_name: "Harbor", user_id: "0xaaa4", pnl: 54000, win_rank: 2, event_title: "FOMC March", kind: "win", initial_value: 8000 },
      { user_name: "LateBid", user_id: "0xaaa5", pnl: 27000, win_rank: 3, event_title: "WTI $150", kind: "win", initial_value: 4500 },
    ],
  }),
  positions_open: sheet({
    id: "gallery-open",
    title: "Open positions",
    table: "getCurrentPositions",
    integrationId: "polymarket",
    columns: ["title", "outcome", "currentValue", "size", "avgPrice", "cashPnl"],
    records: [
      { title: "Will WTI hit $150?", outcome: "Yes", currentValue: 18400, size: 34000, avgPrice: 0.48, cashPnl: 2100 },
      { title: "Fed cuts rates in March?", outcome: "No", currentValue: 9200, size: 18000, avgPrice: 0.51, cashPnl: -400 },
      { title: "Chiefs win Super Bowl?", outcome: "Yes", currentValue: 4100, size: 9000, avgPrice: 0.39, cashPnl: 620 },
    ],
  }),
  positions_closed: sheet({
    id: "gallery-closed",
    title: "Closed positions",
    table: "getClosedPositions",
    integrationId: "polymarket",
    columns: ["title", "outcome", "realizedPnl"],
    records: [
      { title: "Election night", outcome: "Yes", realizedPnl: 12600 },
      { title: "CPI print", outcome: "No", realizedPnl: -3400 },
      { title: "NBA Finals", outcome: "Yes", realizedPnl: 2100 },
    ],
  }),
  trader_positions: sheet({
    id: "gallery-portfolio",
    title: "Portfolio",
    table: "getTraderPositions",
    integrationId: "polymarket",
    columns: ["title", "outcome", "status", "current_size", "current_value", "unrealized_pnl"],
    records: [
      { title: "Will WTI hit $150?", outcome: "Yes", status: "open", current_size: 34000, current_value: 18400, unrealized_pnl: 2100 },
      { title: "Fed cuts rates in March?", outcome: "No", status: "open", current_size: 18000, current_value: 9200, unrealized_pnl: -400 },
      { title: "BTC above $120k in 2026?", outcome: "Yes", status: "open", current_size: 7000, current_value: 3600, unrealized_pnl: 280 },
    ],
  }),
  trader_pnl: sheet({
    id: "gallery-pnl",
    title: "Trader PnL",
    table: "getTraderPnlSeries",
    integrationId: "polymarket",
    columns: ["timestamp", "economic_pnl", "realized_pnl"],
    records: seriesPoints(21, NOW - 20 * DAY, DAY, (index) => 12000 + index * 850 + Math.sin(index) * 600).map((point, index) => ({
      timestamp: Math.floor(point.t / 1000),
      economic_pnl: point.value,
      realized_pnl: 8000 + index * 420,
    })),
  }),
  trader_activity: sheet({
    id: "gallery-activity",
    title: "Trader activity",
    table: "getTraderActivity",
    integrationId: "polymarket",
    columns: ["timestamp", "type", "title", "outcome", "side", "size", "usdc_size", "price", "name"],
    records: Array.from({ length: 18 }, (_, index) => ({
      timestamp: Math.floor((NOW - (17 - index) * DAY) / 1000),
      type: index % 5 === 0 ? "REDEEM" : "TRADE",
      title: index % 2 === 0 ? "Will WTI hit $150?" : "Fed cuts rates in March?",
      outcome: index % 2 === 0 ? "Yes" : "No",
      side: index % 3 === 0 ? "SELL" : "BUY",
      size: 40 + index * 5,
      usdc_size: 80 + index * 12,
      price: 0.42 + (index % 7) * 0.03,
      name: "Theo4",
    })),
  }),
  holder_trades: sheet({
    id: "gallery-holder-trades",
    title: "Holder trades",
    table: "getHolderTrades",
    integrationId: "polymarket",
    columns: ["conditionId", "outcome", "timestamp", "price", "size", "side"],
    records: seriesPoints(12, NOW - 11 * HOUR, HOUR, (index) => 0.5 + (index % 4) * 0.02).map((point, index) => ({
      conditionId: "0xwti",
      outcome: "Yes",
      timestamp: Math.floor(point.t / 1000),
      price: point.value,
      size: 25 + index * 4,
      side: index % 2 === 0 ? "BUY" : "SELL",
    })),
  }),
};

GALLERY_SHEETS["quote-table"] = sheet({
  id: "gallery-quote-table",
  title: "Quotes",
  table: "gallery-quote-table",
  integrationId: "polymarket",
  columns: ["market_title", "bid", "ask"],
  records: [
    { market_title: "Will WTI hit $150?", bid: 0.54, ask: 0.56 },
    { market_title: "Fed cuts rates in March?", bid: 0.61, ask: 0.63 },
    { market_title: "Chiefs win Super Bowl?", bid: 0.28, ask: 0.3 },
  ],
  extra: {
    dataset: {
      datasetType: "quote",
      sourceTable: "gallery-quote-table",
      shape: "snapshot",
      fields: { label: "market_title", bid: "bid", ask: "ask", value: "bid" },
      seriesKeys: ["market_title"],
      required: ["bid"],
    },
  },
});

export const GALLERY_LIVELINE_SHEET = {
  id: "gallery-liveline",
  type: "sheet",
  title: "BTC / USD",
  integrationId: "chainlink",
  pull: { mode: "stream", symbol: "btc/usd" },
  columns: columns(["time", "price", "symbol"]),
  records: seriesPoints(40, NOW - 39 * 60_000, 60_000, (index) => 97200 + Math.sin(index / 4) * 180).map((point) => ({
    time: point.t,
    price: point.value,
    symbol: "btc/usd",
  })),
};

export const GALLERY_DATA_SHEET = {
  id: "gallery-data-sheet",
  type: "sheet",
  title: "Data sheet",
  columns: [
    { id: "market", title: "Market" },
    { id: "venue", title: "Venue" },
    { id: "price", title: "Price" },
    { id: "volume", title: "24h volume" },
  ],
  records: [
    { market: "Will WTI hit $150?", venue: "Polymarket", price: 0.55, volume: 420000 },
    { market: "Will Trump win?", venue: "Kalshi", price: 0.54, volume: 310000 },
    { market: "Fed cuts rates in March?", venue: "Polymarket", price: 0.62, volume: 180000 },
  ],
  rowCount: 8,
};

export const GALLERY_MARKET_SUMMARY = {
  venue: "kalshi",
  ticker: "KXPRES-26-DJT",
  title: "Will Trump win?",
  price: 0.55,
  bestBid: 0.54,
  bestAsk: 0.56,
  volume24h: 12000,
  volume: 90000,
  liquidity: 35000,
  status: "open",
  outcomes: ["Yes", "No"],
  prices: [0.55, 0.45],
  openMs: Date.UTC(2026, 10, 1, 8, 0, 0),
  closeMs: Date.UTC(2028, 10, 4, 0, 0, 0),
};

function holderRow(wallet, name, amount, avgPrice, price, extras = {}) {
  const value = amount * price;
  const unrealized = amount * (price - avgPrice);
  return {
    wallet,
    name,
    amount,
    avgPrice,
    cost: amount * avgPrice,
    price,
    value,
    realized: extras.realized ?? 0,
    unrealized,
    total: (extras.realized ?? 0) + unrealized,
    rank: extras.rank,
    supplyPct: extras.supplyPct,
    newWallet: Boolean(extras.newWallet),
    firstTrade: Boolean(extras.firstTrade),
    bothSides: Boolean(extras.bothSides),
  };
}

export const GALLERY_HOLDER_OUTCOMES = ["Yes", "No"];

export const GALLERY_HOLDER_SIDES = [
  {
    outcome: "Yes",
    count: 128,
    shares: 420000,
    capped: false,
    rows: [
      holderRow("0x1111111111111111111111111111111111111111", "ThetaWhale", 82000, 0.41, 0.55, { rank: 1, supplyPct: 19.5, bothSides: false }),
      holderRow("0x2222222222222222222222222222222222222222", "NorthDesk", 54000, 0.49, 0.55, { rank: 2, supplyPct: 12.8, newWallet: true }),
      holderRow("0x3333333333333333333333333333333333333333", "QuietBook", 31000, 0.58, 0.55, { rank: 3, supplyPct: 7.4, firstTrade: true }),
      holderRow("0x6666666666666666666666666666666666666666", "HarborYes", 18000, 0.52, 0.55, { rank: 4, supplyPct: 4.3 }),
    ],
  },
  {
    outcome: "No",
    count: 96,
    shares: 310000,
    capped: false,
    rows: [
      holderRow("0x4444444444444444444444444444444444444444", "Harbor", 64000, 0.48, 0.45, { rank: 1, supplyPct: 20.6 }),
      holderRow("0x5555555555555555555555555555555555555555", "LateBid", 28000, 0.39, 0.45, { rank: 2, supplyPct: 9.0, bothSides: true }),
      holderRow("0x7777777777777777777777777777777777777777", "NoDesk", 17000, 0.51, 0.45, { rank: 3, supplyPct: 5.5, newWallet: true }),
    ],
  },
];

function supplyFromHolders(side) {
  const profit = { value: 0, pnl: 0, users: 0 };
  const loss = { value: 0, pnl: 0, users: 0 };
  let walkedShares = 0;
  let entryCost = 0;
  for (const holder of side.rows) {
    walkedShares += holder.amount;
    entryCost += holder.amount * holder.avgPrice;
    const into = holder.unrealized > 0 ? profit : loss;
    into.value += holder.value;
    into.pnl += holder.unrealized;
    into.users += 1;
  }
  const top1 = side.rows[0]?.amount || 0;
  const top10 = side.rows.slice(1, 10).reduce((sum, holder) => sum + holder.amount, 0);
  const rest = Math.max(0, side.shares - top1 - top10);
  const share = (amount) => (side.shares > 0 ? (amount / side.shares) * 100 : 0);
  return {
    outcome: side.outcome,
    price: side.rows[0]?.price,
    rows: side.rows,
    holders: side.rows.length,
    count: side.count,
    countCapped: false,
    capped: false,
    avgEntry: walkedShares > 0 ? entryCost / walkedShares : null,
    profit,
    loss,
    distribution: [
      { key: "top1", label: "Top 1", shares: top1, pct: share(top1), holder: side.rows[0]?.name || "" },
      { key: "top10", label: "Top 10 (excluding top 1)", shares: top10, pct: share(top10) },
      { key: "rest", label: "Rest", shares: rest, pct: share(rest) },
    ],
  };
}

export const GALLERY_SUPPLY_SIDES = GALLERY_HOLDER_SIDES.map(supplyFromHolders);

export function galleryHolderDetails(wallet) {
  const scores = {
    "0x1111111111111111111111111111111111111111": 18.4,
    "0x2222222222222222222222222222222222222222": 6.2,
    "0x3333333333333333333333333333333333333333": -4.1,
    "0x4444444444444444444444444444444444444444": 11.8,
    "0x5555555555555555555555555555555555555555": 2.4,
    "0x6666666666666666666666666666666666666666": -8.6,
    "0x7777777777777777777777777777777777777777": 1.1,
  };
  const score = scores[wallet];
  if (score == null) return { score: null };
  return { score: { score, z: score / 10, effectiveBets: 24, positions: 40, edge: 0.04, winRate: 0.58, pnl: 12000 } };
}
