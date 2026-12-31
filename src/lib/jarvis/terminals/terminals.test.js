import test from "node:test";
import assert from "node:assert/strict";
import {
  applyTerminalControls,
  createMemoryTerminalHost,
  executeTerminalCapability,
  getTerminalHost,
  readTerminalState,
  resetTerminalViewStore,
  resolveVisibleTerminalSurface,
  setActiveTerminalClient,
  toggleSupportedLayer,
} from "./index.js";
import { NYC_COORDINATES } from "../../warRoom/constants.js";

test.beforeEach(() => {
  resetTerminalViewStore();
});

test("War Room NYC weather workflow reads back real view state", () => {
  const memory = createMemoryTerminalHost("war-room");
  const opened = executeTerminalCapability("terminal.open", { surface: "war-room" });
  assert.equal(opened.status, "success");

  const projection = executeTerminalCapability("map.set_projection", { surface: "war-room", projection: "2d" });
  assert.equal(projection.status, "success");
  assert.equal(memory.read().projection, "mercator");

  const zoom = executeTerminalCapability("map.set_view", { surface: "war-room", place: "nyc" });
  assert.equal(zoom.status, "success");
  assert.deepEqual(memory.read().center, [...NYC_COORDINATES]);

  const category = executeTerminalCapability("map.set_filters", { surface: "war-room", categoryId: "weather" });
  assert.equal(category.status, "success");
  assert.equal(memory.read().categoryId, "weather");
  assert.equal(memory.read().venueToggles.kalshi, true);
  assert.equal(memory.read().venueToggles.polymarket, true);

  const venues = executeTerminalCapability("map.set_filters", { surface: "war-room", both: true });
  assert.equal(venues.status, "success");

  const tradable = applyTerminalControls({ surface: "war-room", control: "set_explore_feed", feed: "tradable" });
  assert.equal(tradable.status, "success");
  assert.equal(memory.read().exploreFeedId, "tradable");
  assert.equal(memory.read().categoryId, "");
  assert.equal(memory.read().projection, "mercator");
  assert.deepEqual(memory.read().center, [...NYC_COORDINATES]);

  const weatherAgain = executeTerminalCapability("map.set_filters", { surface: "war-room", categoryId: "weather" });
  assert.equal(weatherAgain.status, "success");

  const feed = applyTerminalControls({ surface: "war-room", control: "set_trade_feed", value: true });
  assert.equal(feed.status, "success");
  assert.equal(memory.read().tradeFeed, true);

  const rain = toggleSupportedLayer({ surface: "war-room", layerId: "rain" });
  assert.equal(rain.status, "unavailable");
  assert.equal(rain.explanation, "Rain radar isn't connected yet");
  assert.deepEqual(memory.read().overlays, {});
  assert.equal(memory.read().categoryId, "weather");
  assert.equal(memory.read().projection, "mercator");

  const read = readTerminalState({ surface: "war-room" });
  assert.equal(read.status, "success");
  assert.equal(read.data.categoryId, "weather");
  memory.unregister();
});

test("rain radar stays unavailable without a connected host claiming success", () => {
  const rain = toggleSupportedLayer({ surface: "war-room", layerId: "rain radar" });
  assert.equal(rain.status, "unavailable");
  assert.equal(rain.explanation, "Rain radar isn't connected yet");
});

test("queued view commands stay pending until a host connects", () => {
  const queued = executeTerminalCapability("terminal.open", { surface: "markets" });
  assert.equal(queued.status, "partial");
  assert.equal(queued.data.pending, true);
  const queuedFilter = applyTerminalControls({ surface: "markets", control: "set_category", categoryId: "economics" });
  assert.equal(queuedFilter.status, "partial");
  const memory = createMemoryTerminalHost("markets");
  const read = readTerminalState({ surface: "markets" });
  assert.equal(read.status, "success");
  assert.equal(read.data.categoryId, "economics");
  memory.unregister();
});

test("markets, holders, compare, and social signals apply in place", () => {
  const markets = createMemoryTerminalHost("markets");
  assert.equal(applyTerminalControls({ surface: "markets", control: "set_category", categoryId: "economics" }).status, "success");
  assert.equal(markets.read().categoryId, "economics");
  assert.equal(applyTerminalControls({ surface: "markets", control: "select_market", conditionId: "0xabc", outcome: "no" }).status, "success");
  assert.equal(markets.read().selectedOutcome, "no");
  assert.equal(applyTerminalControls({ surface: "markets", control: "set_outcome", outcome: "no" }).status, "success");
  assert.equal(markets.read().selectedOutcome, "no");
  assert.equal(applyTerminalControls({ surface: "markets", control: "set_timeframe", timeframe: "1w" }).status, "success");
  assert.equal(markets.read().chartTimeframe, "1W");
  assert.equal(applyTerminalControls({ surface: "markets", control: "set_trades_merged", merged: true }).status, "success");
  assert.equal(markets.read().tradesMerged, true);
  assert.equal(applyTerminalControls({ surface: "markets", control: "set_heatmap_mode", mode: "pnl" }).status, "success");
  assert.equal(applyTerminalControls({ surface: "markets", control: "set_entry_metric", metric: "cost" }).status, "success");
  assert.equal(applyTerminalControls({ surface: "markets", control: "set_chart_kind", value: "trades" }).status, "unavailable");
  assert.equal(applyTerminalControls({ surface: "markets", control: "keep_researching" }).status, "success");
  assert.equal(markets.read().keepResearching, true);
  markets.unregister();

  const holders = createMemoryTerminalHost("holders");
  assert.equal(applyTerminalControls({ surface: "holders", control: "set_feed", feed: "pnl" }).status, "success");
  assert.equal(applyTerminalControls({ surface: "holders", control: "set_period", period: "day" }).status, "success");
  assert.equal(applyTerminalControls({ surface: "holders", control: "set_category", categoryId: "weather" }).status, "success");
  const wallet = applyTerminalControls({
    surface: "holders",
    control: "select_wallet",
    walletId: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  });
  assert.equal(wallet.status, "success");
  const kalshiWallet = applyTerminalControls({ surface: "holders", control: "select_wallet", walletId: "kalshi-user" });
  assert.equal(kalshiWallet.status, "needs_clarification");
  assert.equal(applyTerminalControls({ surface: "holders", control: "select_market", conditionId: "0xabc" }).status, "success");
  assert.equal(applyTerminalControls({ surface: "holders", control: "set_outcome", outcome: "both" }).status, "success");
  assert.equal(holders.read().chartOutcome, "both");
  assert.equal(applyTerminalControls({ surface: "holders", control: "set_timeframe", timeframe: "1D" }).status, "success");
  assert.equal(holders.read().timeframe, "1D");
  assert.equal(
    applyTerminalControls({
      surface: "holders",
      control: "select_wallet",
      walletId: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    }).status,
    "success",
  );
  assert.equal(applyTerminalControls({ surface: "holders", control: "set_focus_range", range: "all" }).status, "success");
  assert.equal(holders.read().focusRange, "all");
  assert.equal(applyTerminalControls({ surface: "holders", control: "set_pnl_timeframe", timeframe: "6m" }).status, "success");
  assert.equal(holders.read().pnlTimeframe, "6M");
  assert.equal(applyTerminalControls({ surface: "holders", control: "pause_alerts", paused: true }).status, "success");
  assert.equal(holders.read().alertsPaused, true);
  holders.unregister();

  const war = createMemoryTerminalHost("war-room");
  const alert = applyTerminalControls({ surface: "war-room", control: "set_alert_threshold", usd: 100000 });
  assert.equal(alert.status, "unavailable");
  assert.match(alert.explanation, /tradesFeedModel\.ts/);
  war.unregister();

  assert.equal(applyTerminalControls({ surface: "markets", control: "set_alert_threshold", usd: 100000 }).status, "unavailable");

  const compare = createMemoryTerminalHost("kalshi-vs-polymarket");
  assert.equal(
    applyTerminalControls({
      surface: "kalshi-vs-polymarket",
      control: "select_seed",
      venue: "kalshi",
      ticker: "KXHIGHNY",
    }).status,
    "success",
  );
  assert.equal(compare.read().step, "match");
  assert.equal(applyTerminalControls({ surface: "kalshi-vs-polymarket", control: "set_step", step: "rules" }).status, "success");
  const third = applyTerminalControls({ surface: "kalshi-vs-polymarket", control: "add_venue", venue: "novig" });
  assert.equal(third.status, "unavailable");
  compare.unregister();

  const social = createMemoryTerminalHost("social-signals");
  assert.equal(applyTerminalControls({ surface: "social-signals", control: "set_classes", classes: ["crypto"] }).status, "success");
  assert.equal(applyTerminalControls({ surface: "social-signals", control: "select_signal", signalId: "sig-9" }).status, "success");
  assert.equal(social.read().popupOpen, true);
  assert.equal(applyTerminalControls({ surface: "social-signals", control: "news_only" }).status, "success");
  assert.deepEqual(social.read().overlays, { news: true, centaur: false, whales: false });
  const centaur = applyTerminalControls({
    surface: "social-signals",
    control: "toggle_overlay",
    layer: "centaur",
    enabled: true,
    centaurAvailable: false,
  });
  assert.equal(centaur.status, "unavailable");
  assert.equal(social.read().overlays.news, true);
  social.unregister();
});

test("unrelated filters survive a later control", () => {
  const memory = createMemoryTerminalHost("war-room");
  applyTerminalControls({ surface: "war-room", control: "set_venues", venue: "kalshi" });
  applyTerminalControls({ surface: "war-room", control: "set_chart_window", window: "1d" });
  assert.equal(memory.read().venueToggles.kalshi, true);
  assert.equal(memory.read().venueToggles.polymarket, false);
  assert.equal(memory.read().chartWindow, "1d");
  memory.unregister();
});

test("a Jarvis client id reads the browser host for the open surface", () => {
  const memory = createMemoryTerminalHost("markets", {
    clientId: "browser",
    state: { surface: "markets", listedCount: 12, browseMode: "markets" },
  });
  const host = getTerminalHost("markets", "cli-signed-in");
  assert.equal(host?.clientId, "browser");
  assert.equal(host.read().listedCount, 12);
  memory.unregister();
});

test("the visible Markets host wins over a closed compare host and dashboard", () => {
  const dash = createMemoryTerminalHost("dashboard", { clientId: "browser" });
  const compare = createMemoryTerminalHost("kalshi-vs-polymarket", {
    clientId: "browser",
    state: { open: false, embedded: false },
  });
  const markets = createMemoryTerminalHost("markets", {
    clientId: "browser",
    state: { surface: "markets", browseMode: "markets", listedCount: 4 },
  });
  const holders = createMemoryTerminalHost("holders", {
    clientId: "browser",
    state: { surface: "holders", browseMode: "markets" },
  });
  assert.equal(resolveVisibleTerminalSurface(), "markets");
  dash.unregister();
  compare.unregister();
  markets.unregister();
  holders.unregister();
});

test("stale client and disconnected readback do not claim success", () => {
  createMemoryTerminalHost("war-room", { clientId: "tab-a" });
  setActiveTerminalClient({ clientId: "tab-a", route: "/war-room" });
  const stale = applyTerminalControls({
    surface: "war-room",
    control: "set_category",
    categoryId: "weather",
    clientId: "tab-b",
  });
  assert.equal(stale.status, "error");
  assert.equal(stale.errorCode, "stale_client");
});

test("other product views expose readback", () => {
  const projects = createMemoryTerminalHost("projects");
  assert.equal(applyTerminalControls({ surface: "projects", control: "set_kind", kind: "terminal" }).status, "success");
  assert.equal(readTerminalState({ surface: "projects" }).data.kind, "terminal");
  projects.unregister();

  const dash = createMemoryTerminalHost("dashboard");
  assert.equal(applyTerminalControls({ surface: "dashboard", control: "set_viewing", viewing: "integrations" }).status, "success");
  assert.equal(applyTerminalControls({ surface: "dashboard", control: "pause_trade_alerts", paused: true }).status, "success");
  assert.equal(dash.read().tradeAlertsPaused, true);
  assert.equal(applyTerminalControls({ surface: "dashboard", control: "set_alert_threshold", usd: 100000 }).status, "unavailable");
  dash.unregister();

  const integrations = createMemoryTerminalHost("integrations");
  assert.equal(
    applyTerminalControls({ surface: "integrations", control: "select_integration", integrationId: "kalshiLive" }).status,
    "success",
  );
  integrations.unregister();
});
