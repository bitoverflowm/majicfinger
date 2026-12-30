import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { feedSessionTone, pageRealtimeChromeTone, showRealtimeMenu, tabHasLiveMarket } from "./realtimeMode.js";
import {
  attachJoinRegistry,
  cellsFromQueryRows,
  isLifetimeTradeReplay,
  polymarketReplayPick,
  repairSheetQuery,
  sheetReplayKind,
  sheetReplayRequest,
} from "./replayTabQueries.js";
import { recordsFromRows } from "./integrationRunSheets.js";
import { sheetRecords } from "@/lib/visualizations/datasetDescriptor.js";
import { sanitizeWorkspaceDashboard } from "@/lib/workspaceDashboardDocument.js";

assert.equal(showRealtimeMenu([{ current: true, on: true }, { current: false, on: false }]), false);
assert.equal(showRealtimeMenu([{ current: true, on: false }, { current: false, on: true }]), true);
assert.equal(showRealtimeMenu([{ current: true, on: true }, { current: false, on: true }]), true);
assert.equal(showRealtimeMenu([{ current: true, on: false }]), false);
assert.equal(
  tabHasLiveMarket([
    { type: "sheet", integrationId: "polymarket", table: "getBatchPricesHistory", pull: { closed: true, closeAt: 1 } },
  ]),
  false,
);
assert.equal(
  tabHasLiveMarket([
    { type: "sheet", integrationId: "polymarket", table: "getBatchPricesHistory", pull: { closed: false, closeAt: Date.parse("2027-11-01T00:00:00Z") } },
  ]),
  true,
);

assert.equal(feedSessionTone({ running: true, status: "Receiving data" }), "live");
assert.equal(feedSessionTone({ running: true, status: "Reconnecting" }), "paused");
assert.equal(feedSessionTone({ running: false, status: "The price stream closed." }), "error");
assert.equal(feedSessionTone({ closed: true, running: false, status: "Market closed" }), "paused");
assert.equal(pageRealtimeChromeTone({ modeOn: true, sessions: [{ running: true, status: "Receiving data" }] }), "live");
assert.equal(pageRealtimeChromeTone({ modeOn: false, canStart: true, sessions: [] }), "paused");
assert.equal(
  pageRealtimeChromeTone({
    modeOn: true,
    sessions: [
      { running: false, status: "The live pull failed" },
      { running: true, status: "Receiving data" },
    ],
  }),
  "error",
);
assert.equal(
  pageRealtimeChromeTone({ modeOn: true, sessions: [{ running: false, status: "Trade history load failed" }] }),
  "error",
);

const history = {
  type: "sheet",
  integrationId: "polymarket",
  table: "getBatchPricesHistory",
  pull: { table: "getBatchPricesHistory", tokens: ["1"] },
};
assert.equal(sheetReplayKind(history), "polymarket");
assert.equal(sheetReplayKind({ type: "sheet", enrichment: { operation: "function" }, integrationId: "polymarket", table: "getMarkets" }), "");
assert.equal(
  sheetReplayKind({ type: "sheet", provenance: { kind: "compose", lake: "kalshi", table: "trades" } }),
  "compose",
);

const placePolyTrades = {
  type: "sheet",
  integrationId: "polymarket",
  table: "getTradesByMarket",
  rowCount: 11,
  enrichment: {
    operation: "kalshiVsPolymarket",
    detail: { historyMode: "lifetime", tradeVenue: "polymarket" },
  },
  pull: {
    table: "getTradesByMarket",
    historyMode: "lifetime",
    conditionId: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    ticker: "fed-decision",
    chartView: "trade-line",
  },
};
assert.equal(isLifetimeTradeReplay(placePolyTrades), true);
assert.equal(sheetReplayKind(placePolyTrades), "polymarket");
assert.equal(sheetReplayRequest(placePolyTrades).rowLimit, 0);
assert.equal(sheetReplayRequest(placePolyTrades).historyMode, "lifetime");
assert.equal(
  polymarketReplayPick(placePolyTrades).conditionId,
  "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
);

const savedLifetime = {
  type: "sheet",
  integrationId: "polymarket",
  table: "getTradesByMarket",
  rowCount: 11,
  pull: {
    table: "getTradesByMarket",
    historyMode: "lifetime",
    conditionId: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  },
};
assert.equal(isLifetimeTradeReplay(savedLifetime), true);
assert.equal(sheetReplayRequest(savedLifetime).rowLimit, 0);

// Replay-all must call the a53af769 lifetime recipe path, not truncated live quotes.
const replaySrc = readFileSync(fileURLToPath(new URL("./replayTabQueries.js", import.meta.url)), "utf8");
assert.match(replaySrc, /pullPolymarketTradeHistory/);
assert.match(replaySrc, /planPolymarketTradeSources/);
assert.match(replaySrc, /pullKalshiTradeHistory/);
assert.match(replaySrc, /replayPolymarketLifetimeTrades/);
assert.ok(replaySrc.includes('table === "getTradesByMarket" && isLifetimeTradeReplay(block)'));

const cells = cellsFromQueryRows(
  [
    { id: "t", type: "number", exact: true, title: "T" },
    { id: "p", type: "number", title: "P" },
  ],
  [
    { t: 1791447563, p: 0.0035 },
    { t: 1791447496, p: 0.0035 },
  ],
);
assert.equal(cells["0,0"], "1791447563");
assert.equal(cells["0,1"], "1791447496");
assert.notEqual(cells["0,0"], cells["0,1"]);

const fromGrid = polymarketReplayPick({
  title: "Price History",
  columns: [{ id: "market_title" }, { id: "token_id" }],
  cells: { "1,2175": "30206184746199268756" },
});
assert.deepEqual(fromGrid.tokenIds, ["30206184746199268756"]);
assert.equal(
  polymarketReplayPick({ title: "Price History", columns: [{ id: "token_id" }], cells: {} }),
  null,
);

const leaderboard = {
  type: "sheet",
  integrationId: "polymarket",
  table: "getTraderLeaderboard",
  rowCount: 2,
  columns: [
    { id: "user_name" },
    { id: "time_period" },
    { id: "category" },
    { id: "sort_by" },
  ],
  cells: { "1,0": "week", "2,0": "politics", "3,0": "VOLUME" },
};
assert.equal(sheetReplayRequest(leaderboard).rowLimit, 2);
assert.equal(sheetReplayRequest(leaderboard).filters.time_period.value, "week");
assert.equal(sheetReplayRequest(leaderboard).filters.category.value, "politics");
assert.equal(sheetReplayRequest(leaderboard).filters.sort_by.value, "VOLUME");
assert.equal(sheetReplayRequest(leaderboard).address, "");

const stored = sheetReplayRequest({
  type: "sheet",
  table: "getTraderLeaderboard",
  rowCount: 2,
  query: { rowLimit: 2, filters: { time_period: { value: "day" }, category: { value: "overall" }, sort_by: { value: "PNL" } } },
});
assert.equal(stored.rowLimit, 2);
assert.equal(stored.filters.time_period.value, "day");

const positions = sheetReplayRequest({
  type: "sheet",
  table: "getTraderPositions",
  rowCount: 2,
  columns: [{ id: "user" }, { id: "title" }],
  cells: { "0,0": "0xf0318c32136c2db7fec88b84869aee6a1106c80c" },
});
assert.equal(positions.rowLimit, 0);
assert.equal(positions.address, "0xf0318c32136c2db7fec88b84869aee6a1106c80c");

const fromId = repairSheetQuery({
  id: "run-live-getTraderPositions-0xf0318c32136c2db7fec88b84869aee6a1106c80c",
  type: "sheet",
  table: "getTraderPositions",
});
assert.equal(fromId.address, "0xf0318c32136c2db7fec88b84869aee6a1106c80c");
const replayedFromQuery = sheetReplayRequest({
  type: "sheet",
  table: "getTraderPositions",
  query: fromId,
});
assert.equal(replayedFromQuery.address, "0xf0318c32136c2db7fec88b84869aee6a1106c80c");

const pnl = sheetReplayRequest({
  type: "sheet",
  table: "getTraderPnlSeries",
  query: { address: "0x6ac5bb06a9eb05641fd5e82640268b92f3ab4b6e" },
});
assert.equal(pnl.address, "0x6ac5bb06a9eb05641fd5e82640268b92f3ab4b6e");
assert.equal(pnl.filters.interval.value, "max");
assert.equal(pnl.filters.fidelity.value, "1d");

const registered = attachJoinRegistry([
  { id: "run-getTraderLeaderboard", table: "getTraderLeaderboard", query: { rowLimit: 2, filters: { time_period: { value: "day" } } } },
  { id: "run-live-getTraderPositions-0xf0318c32136c2db7fec88b84869aee6a1106c80c", table: "getTraderPositions", pull: { address: "0xf0318c32136c2db7fec88b84869aee6a1106c80c" }, query: { rowLimit: 500000 } },
  { id: "run-live-getTraderPnlSeries-0xf0318c32136c2db7fec88b84869aee6a1106c80c", table: "getTraderPnlSeries", pull: { address: "0xf0318c32136c2db7fec88b84869aee6a1106c80c" }, query: {} },
], "getTraderLeaderboard");
assert.equal(registered[0].query.joins[0].table, "getTraderPositions");
assert.equal(registered[0].query.joins[1].table, "getTraderPnlSeries");
assert.equal(registered[0].query.joins[1].filters.interval.value, "max");
assert.equal(registered[1].query.parentSheetId, "run-getTraderLeaderboard");
assert.equal(registered[1].query.address, "0xf0318c32136c2db7fec88b84869aee6a1106c80c");

const fromRecords = sheetReplayRequest({
  type: "sheet",
  table: "getTraderLeaderboard",
  rowCount: 2,
  records: [{ time_period: "day", category: "overall", sort_by: "PNL", user_name: "theowalcott" }],
  columns: [{ id: "user_name" }],
});
assert.equal(fromRecords.filters.time_period.value, "day");
assert.equal(fromRecords.filters.sort_by.value, "PNL");

const saved = sanitizeWorkspaceDashboard({
  tabs: [{ id: "welcome", name: "Welcome" }],
  blocks: {
    welcome: [{
      id: "run-getTraderLeaderboard",
      type: "sheet",
      title: "Trader Leaderboard Rankings",
      integrationId: "polymarket",
      table: "getTraderLeaderboard",
      rowCount: 2,
      columns: [{ id: "user_name", title: "User Name" }],
      cells: { "0,0": "BreakTheBank" },
      query: {
        rowLimit: 2,
        filters: { time_period: { value: "day" }, category: { value: "overall" }, sort_by: { value: "PNL" } },
        sortKeys: [{ columnId: "pnl", direction: "desc" }],
        joins: [{ table: "getTraderPositions", anchor: "trader" }, { table: "getTraderPnlSeries", anchor: "trader", filters: { interval: { value: "max" }, fidelity: { value: "1d" } } }],
      },
    }],
  },
});
const kept = saved.blocks.welcome[0].query;
assert.equal(kept.rowLimit, 2);
assert.equal(kept.filters.sort_by.value, "PNL");
assert.equal(kept.sortKeys[0].columnId, "pnl");
assert.equal(kept.joins[0].table, "getTraderPositions");
assert.equal(kept.joins[1].filters.fidelity.value, "1d");

const raw = recordsFromRows(
  [{ id: "current_value" }, { id: "title" }],
  [{ current_value: 361500, title: "Arsenal" }],
);
assert.equal(raw[0].current_value, 361500);
const tradeRaw = recordsFromRows(
  [{ id: "created_time" }, { id: "yes_price_dollars" }],
  [{ created_time: 1798615471519, yes_price_dollars: 0.71, trade_id: "trade-1" }],
);
assert.equal(tradeRaw[0].trade_id, "trade-1");
assert.equal(tradeRaw[0].created_time, 1798615471519);
assert.equal(
  sheetRecords({
    columns: [{ id: "current_value" }],
    records: raw,
    cells: { "0,0": "361.5K" },
  })[0].current_value,
  361500,
);

const withRecords = sanitizeWorkspaceDashboard({
  tabs: [{ id: "welcome", name: "Welcome" }],
  blocks: {
    welcome: [{
      id: "run-positions",
      type: "sheet",
      title: "Positions",
      columns: [{ id: "current_value", title: "Value", type: "number" }],
      cells: { "0,0": "361.5K" },
      records: [{ current_value: 361500, title: "Arsenal" }],
      query: { rowLimit: 500000, address: "0xf0318c32136c2db7fec88b84869aee6a1106c80c" },
    }],
  },
});
const walletPull = sanitizeWorkspaceDashboard({
  tabs: [{ id: "welcome", name: "Welcome" }],
  blocks: {
    welcome: [{
      id: "run-live-getTraderPositions-0xf0318c32136c2db7fec88b84869aee6a1106c80c",
      type: "sheet",
      title: "Positions",
      table: "getTraderPositions",
      integrationId: "polymarket",
      pull: { table: "getTraderPositions", address: "0xf0318c32136c2db7fec88b84869aee6a1106c80c", kind: "profile" },
    }],
  },
});
assert.equal(walletPull.blocks.welcome[0].pull.address, "0xf0318c32136c2db7fec88b84869aee6a1106c80c");
assert.equal(walletPull.blocks.welcome[0].pull.kind, "profile");

assert.equal(withRecords.blocks.welcome[0].records[0].current_value, 361500);
assert.equal(withRecords.blocks.welcome[0].cells, undefined);
const liveSaved = sanitizeWorkspaceDashboard({
  tabs: [{ id: "welcome", name: "Welcome" }],
  blocks: {
    welcome: [{
      id: "run-live-trades",
      type: "sheet",
      title: "Trades",
      table: "trades",
      integrationId: "kalshiLive",
      realtimeLive: true,
      columns: [{ id: "created_time", title: "Created", type: "number" }],
      records: [{ created_time: 1, trade_id: "t1" }],
    }],
  },
});
assert.equal(liveSaved.blocks.welcome[0].realtimeLive, true);

const lifted = sanitizeWorkspaceDashboard({
  tabs: [{ id: "welcome", name: "Welcome" }],
  blocks: {
    welcome: [{
      id: "run-positions",
      type: "sheet",
      title: "Positions",
      columns: [{ id: "current_value", title: "Value", type: "number" }],
      cells: { "0,0": "361.5K" },
    }],
  },
  tables: [{
    id: "run-positions",
    title: "Positions",
    columns: [{ id: "current_value", title: "Value" }],
    rows: [{ current_value: 361500 }],
  }],
});
assert.equal(lifted.blocks.welcome[0].records[0].current_value, 361500);
assert.equal(lifted.blocks.welcome[0].cells, undefined);
assert.equal(lifted.tables[0].rows.length, 0);

const addressed = sheetReplayRequest({
  type: "sheet",
  table: "getTraderPositions",
  rowCount: 2,
  records: [{ user: "0xf0318c32136c2db7fec88b84869aee6a1106c80c", current_value: 361500 }],
  columns: [{ id: "user" }],
  cells: { "0,0": "not-an-address" },
});
assert.equal(addressed.address, "0xf0318c32136c2db7fec88b84869aee6a1106c80c");

const migrated = sanitizeWorkspaceDashboard({
  tabs: [{ id: "welcome", name: "Welcome" }],
  blocks: {
    welcome: [
      {
        id: "run-getTraderLeaderboard",
        type: "sheet",
        title: "Trader Leaderboard Rankings",
        integrationId: "polymarket",
        table: "getTraderLeaderboard",
        rowCount: 2,
        columns: [{ id: "user_id", title: "User" }],
        records: [{ user_id: "0x7ad71d79a3bb90d0a87a06500fa0fe11663842aa", time_period: "day", category: "overall", sort_by: "PNL" }],
      },
      {
        id: "run-live-getTraderPositions-0xf0318c32136c2db7fec88b84869aee6a1106c80c",
        type: "sheet",
        title: "BreakTheBank's positions",
        integrationId: "polymarket",
        table: "getTraderPositions",
        rowCount: 2,
        columns: [{ id: "title", title: "Market" }],
        cells: { "0,0": "Some market" },
      },
      {
        id: "run-live-getTraderPnlSeries-0xf0318c32136c2db7fec88b84869aee6a1106c80c",
        type: "sheet",
        title: "BreakTheBank's PnL",
        integrationId: "polymarket",
        table: "getTraderPnlSeries",
        rowCount: 265,
        columns: [{ id: "timestamp", title: "Time" }],
        cells: { "0,0": "1" },
      },
    ],
  },
});
const migratedParent = migrated.blocks.welcome[0].query;
const migratedPositions = migrated.blocks.welcome[1];
const migratedPnl = migrated.blocks.welcome[2];
assert.equal(migratedParent.filters.time_period.value, "day");
assert.equal(migratedParent.filters.sort_by.value, "PNL");
assert.equal(migratedParent.joins[0].table, "getTraderPositions");
assert.equal(migratedParent.joins[1].table, "getTraderPnlSeries");
assert.equal(migratedParent.joins[1].filters.interval.value, "max");
assert.equal(migratedPositions.query.address, "0xf0318c32136c2db7fec88b84869aee6a1106c80c");
assert.equal(migratedPositions.query.parentSheetId, "run-getTraderLeaderboard");
assert.equal(migratedPositions.pull.kind, "profile");
assert.equal(migratedPositions.query.rowLimit, undefined);
assert.equal(migratedPnl.query.address, "0xf0318c32136c2db7fec88b84869aee6a1106c80c");

const bookSheetId = "run-live-getOrderbooks-will-luiz-incio-lula-da-silva-win-the-2026-brazilian-presidential-election";
const bookCharts = sanitizeWorkspaceDashboard({
  tabs: [{ id: "welcome", name: "Welcome" }],
  blocks: {
    welcome: [
      { id: `chart-${bookSheetId}-order-book`, type: "chart", sourceSheetId: bookSheetId, chartView: "order-book", h: 1300 },
      { id: `chart-${bookSheetId}-depth`, type: "chart", sourceSheetId: bookSheetId, chartView: "depth", h: 360 },
    ],
  },
}).blocks.welcome;
assert.notEqual(bookCharts[0].id, bookCharts[1].id);
assert.equal(bookCharts[1].sourceSheetId, bookSheetId);
assert.equal(bookCharts[1].h, 360);

console.log("realtime mode ok");
