import { CATEGORIES, EXPLORE_FEEDS } from "../../markets/exploreCategories.js";
import { WAR_ROOM_OVERLAY_GROUPS } from "../../warRoom/overlayLayers.ts";
import { centaurAssetClasses } from "../../centaur/config.js";

const HOLDER_FEEDS = [{ id: "pnl" }, { id: "volume" }, { id: "winners" }];
const HOLDER_PERIODS = [{ id: "day" }, { id: "week" }, { id: "month" }, { id: "all" }];
const HOLDER_CATEGORIES = [
  { id: "politics" },
  { id: "sports" },
  { id: "crypto" },
  { id: "economics" },
  { id: "finance" },
  { id: "tech" },
  { id: "culture" },
  { id: "weather" },
  { id: "mentions" },
  { id: "esports" },
  { id: "combos" },
];
import { resolveMapPlace } from "./places.js";
import { WAR_ROOM_TABS } from "./surfaces.js";

const CATEGORY_IDS = new Set(CATEGORIES.map((item) => item.id));
const FEED_IDS = new Set(EXPLORE_FEEDS.map((item) => item.id));
const HOLDER_FEED_IDS = new Set(HOLDER_FEEDS.map((item) => item.id));
const HOLDER_PERIOD_IDS = new Set(HOLDER_PERIODS.map((item) => item.id));
const HOLDER_CATEGORY_IDS = new Set(HOLDER_CATEGORIES.map((item) => item.id));
const SOCIAL_CLASSES = new Set(centaurAssetClasses());
const OVERLAY_LAYER_IDS = new Set(
  WAR_ROOM_OVERLAY_GROUPS.flatMap((group) => group.layers.map((layer) => layer.id)),
);
const MARKET_VIEWS = new Set(["list", "cards", "calendar"]);
const MARKET_TIMEFRAMES = new Set(["1m", "5m", "15m", "1H", "6H", "1D", "1W", "1M", "3M", "1Y", "All"]);
const PNL_TIMEFRAMES = new Set(["1W", "1M", "3M", "6M", "1Y", "ALL"]);
const HEATMAP_MODES = new Set(["size", "pnl", "score"]);
const ENTRY_METRICS = new Set(["shares", "value", "cost"]);
const MARKET_SORTS = new Set(["newest", "closing", "volume", "liquidity", "movers", "competitive", "resolved"]);
const COMPARE_STEPS = new Set(["explore", "match", "rules", "pull"]);
const CHART_WINDOWS = new Set(["1h", "6h", "1d", "7d", "All"]);
const SOCIAL_OVERLAYS = new Set(["news", "centaur", "whales"]);
const RAIN_ALIASES = new Set(["rain", "rain radar", "rain-radar", "rain_radar", "radar", "weather.rain"]);

function normalizeMarketOutcome(value) {
  const raw = String(value || "").trim();
  const lower = raw.toLowerCase();
  if (lower === "both") return "both";
  if (lower === "yes") return "yes";
  if (lower === "no") return "no";
  return raw;
}

function normalizeMarketTimeframe(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (raw.toLowerCase() === "all") return "All";
  if (MARKET_TIMEFRAMES.has(raw)) return raw;
  const upper = raw.toUpperCase();
  if (MARKET_TIMEFRAMES.has(upper)) return upper;
  return "";
}

function normalizePnlTimeframe(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (raw.toLowerCase() === "all") return "ALL";
  const upper = raw.toUpperCase();
  return PNL_TIMEFRAMES.has(upper) ? upper : "";
}

function applyOpenMarketChart(next, control, args) {
  const chartControls = new Set(["set_outcome", "set_timeframe", "set_trades_merged", "set_heatmap_mode", "set_entry_metric"]);
  if (chartControls.has(control) && !next.selectedConditionId) {
    return fail("needs_clarification", "Open a market before changing its chart outcome, timeframe, or holder chart.");
  }
  if (control === "set_outcome") {
    const outcome = normalizeMarketOutcome(args.outcome || args.value);
    if (!outcome) return fail("needs_clarification", "Choose Yes, No, both, or the market's outcome label.");
    next.selectedOutcome = outcome;
    next.chartOutcome = outcome;
    return ok(next, `Market chart outcome is ${outcome}.`);
  }
  if (control === "set_timeframe") {
    const timeframe = normalizeMarketTimeframe(args.timeframe || args.value);
    if (!timeframe) {
      return fail("needs_clarification", "Chart timeframe must be 1m, 5m, 15m, 1H, 6H, 1D, 1W, 1M, 3M, 1Y, or All.");
    }
    next.timeframe = timeframe;
    next.chartTimeframe = timeframe;
    return ok(next, `Market chart timeframe is ${timeframe}.`);
  }
  if (control === "set_trades_merged") {
    next.tradesMerged = asBool(args.value ?? args.merged, true);
    return ok(next, next.tradesMerged ? "Merged both outcome trade lists." : "Split the outcome trade lists.");
  }
  if (control === "set_heatmap_mode") {
    const mode = String(args.mode || args.value || "");
    if (!HEATMAP_MODES.has(mode)) return fail("needs_clarification", "Heatmap colour must be size, pnl, or score.");
    next.heatmapMode = mode;
    return ok(next, `Holder heatmap colour is ${mode}.`);
  }
  if (control === "set_entry_metric") {
    const metric = String(args.metric || args.value || "");
    if (!ENTRY_METRICS.has(metric)) return fail("needs_clarification", "Entry chart measure must be shares, value, or cost.");
    next.entryMetric = metric;
    return ok(next, `Entry chart measure is ${metric}.`);
  }
  return null;
}

function clone(state) {
  return JSON.parse(JSON.stringify(state));
}

function fail(status, explanation, extra = {}) {
  return { ok: false, status, explanation, ...extra };
}

function ok(state, explanation, extra = {}) {
  return { ok: true, status: "success", state, explanation, ...extra };
}

function asBool(value, fallback) {
  if (typeof value === "boolean") return value;
  if (value === "true" || value === 1 || value === "1") return true;
  if (value === "false" || value === 0 || value === "0") return false;
  return fallback;
}

function finiteNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function overlayUnavailable(layerId) {
  const id = String(layerId || "")
    .trim()
    .toLowerCase()
    .replace(/^weather\./, "");
  const raw = String(layerId || "")
    .trim()
    .toLowerCase();
  if (RAIN_ALIASES.has(id) || RAIN_ALIASES.has(raw) || /\brain\b/.test(raw)) {
    return {
      status: "unavailable",
      explanation: "Rain radar isn't connected yet",
      errorCode: "overlay_unavailable",
      layerId: "rain",
    };
  }
  if (OVERLAY_LAYER_IDS.has(id)) {
    return {
      status: "unavailable",
      explanation: `${id} overlay isn't connected yet`,
      errorCode: "overlay_unavailable",
      layerId: id,
    };
  }
  return null;
}

function applyWarRoom(state, control, args) {
  const next = clone(state);
  if (control === "open") {
    next.tab = "war-room";
    next.route = "/war-room";
    return ok(next, "Opened War Room.");
  }
  if (control === "select_tab") {
    const tab = String(args.tab || args.value || "");
    if (!WAR_ROOM_TABS.includes(tab)) return fail("needs_clarification", "Choose a War Room research tab.");
    next.tab = tab;
    return ok(next, `Switched War Room to ${tab}.`);
  }
  if (control === "set_category") {
    const categoryId = String(args.categoryId || args.value || "");
    if (categoryId && !CATEGORY_IDS.has(categoryId)) {
      return fail("needs_clarification", "Unknown War Room category.");
    }
    next.categoryId = categoryId;
    next.exploreFeedId = categoryId ? "" : next.exploreFeedId || "tradable";
    next.selectedMarketId = "";
    next.activityId = null;
    next.detailOpen = false;
    next.detailKind = null;
    next.selectOnly = false;
    return ok(next, categoryId ? `Filtered War Room to ${categoryId}.` : "Cleared War Room category.");
  }
  if (control === "set_explore_feed") {
    const feed = String(args.feed || args.exploreFeedId || args.value || "tradable");
    if (!FEED_IDS.has(feed)) return fail("needs_clarification", "Unknown War Room market feed.");
    next.exploreFeedId = feed;
    next.categoryId = "";
    next.selectedMarketId = "";
    next.activityId = null;
    next.detailOpen = false;
    next.detailKind = null;
    next.selectOnly = false;
    return ok(next, `War Room feed is ${feed}.`);
  }
  if (control === "set_venues") {
    const kalshi = args.kalshi != null ? asBool(args.kalshi, next.venueToggles.kalshi) : next.venueToggles.kalshi;
    const polymarket =
      args.polymarket != null ? asBool(args.polymarket, next.venueToggles.polymarket) : next.venueToggles.polymarket;
    if (args.venue === "kalshi") {
      next.venueToggles = { kalshi: true, polymarket: false };
    } else if (args.venue === "polymarket") {
      next.venueToggles = { kalshi: false, polymarket: true };
    } else if (args.venue === "both" || args.both === true) {
      next.venueToggles = { kalshi: true, polymarket: true };
    } else {
      next.venueToggles = { kalshi, polymarket };
    }
    return ok(next, "Updated War Room venue filters.");
  }
  if (control === "select_market") {
    const marketId = String(args.marketId || args.id || "").trim();
    if (!marketId) return fail("needs_clarification", "Select a War Room market by id.");
    next.selectedMarketId = marketId;
    next.detailOpen = true;
    next.detailKind = "market";
    next.selectOnly = args.selectOnly !== false;
    return ok(next, `Selected War Room market ${marketId}.`);
  }
  if (control === "select_activity") {
    const activityId = String(args.activityId || args.id || "").trim();
    if (!activityId) return fail("needs_clarification", "Select a War Room activity row by id.");
    next.activityId = activityId;
    next.detailOpen = true;
    next.detailKind = args.kind === "news" ? "news" : "trade";
    if (args.marketId) next.selectedMarketId = String(args.marketId);
    return ok(next, `Selected War Room activity ${activityId}.`);
  }
  if (control === "news_pick") {
    const query = String(args.query || args.title || "").trim();
    if (!query) return fail("needs_clarification", "Provide a news headline to open.");
    next.newsQuery = query;
    next.detailOpen = true;
    next.detailKind = "news";
    next.selectOnly = false;
    return ok(next, `Opened War Room news for ${query}.`);
  }
  if (control === "close_detail") {
    next.detailOpen = false;
    next.detailKind = null;
    next.activityId = null;
    return ok(next, "Closed War Room detail.");
  }
  if (control === "set_projection") {
    const raw = String(args.projection || args.value || "").toLowerCase();
    if (raw === "2d" || raw === "mercator" || raw === "flat") {
      next.projection = "mercator";
      next.pitch = 0;
      return ok(next, "War Room map is in 2D.");
    }
    if (raw === "3d" || raw === "globe") {
      next.projection = "globe";
      return ok(next, "War Room map is in 3D globe.");
    }
    return fail("needs_clarification", "Projection must be 2D or 3D globe.");
  }
  if (control === "set_view") {
    if (args.place) {
      const place = resolveMapPlace(args.place);
      if (!place) return fail("needs_clarification", "Unknown map place. Use a verified city such as NYC.");
      next.center = [...place.center];
      next.zoom = args.zoom != null ? finiteNumber(args.zoom) ?? place.zoom : place.zoom;
      next.pitch = next.projection === "mercator" ? 0 : finiteNumber(args.pitch) ?? 48;
      return ok(next, `Zoomed War Room into ${place.label}.`);
    }
    const lon = finiteNumber(args.lon ?? args.lng ?? args.center?.[0]);
    const lat = finiteNumber(args.lat ?? args.center?.[1]);
    if (lon == null || lat == null) return fail("needs_clarification", "Map view needs a place or lon/lat.");
    if (lon < -180 || lon > 180 || lat < -90 || lat > 90) {
      return fail("error", "Map coordinates are out of range.");
    }
    next.center = [lon, lat];
    if (args.zoom != null) {
      const zoom = finiteNumber(args.zoom);
      if (zoom == null || zoom < 0 || zoom > 22) return fail("error", "Map zoom is out of range.");
      next.zoom = zoom;
    }
    if (args.pitch != null && next.projection !== "mercator") {
      const pitch = finiteNumber(args.pitch);
      if (pitch == null || pitch < 0 || pitch > 85) return fail("error", "Map pitch is out of range.");
      next.pitch = pitch;
    }
    return ok(next, "Updated War Room map view.");
  }
  if (control === "fit_bounds") {
    const west = finiteNumber(args.west);
    const south = finiteNumber(args.south);
    const east = finiteNumber(args.east);
    const north = finiteNumber(args.north);
    if ([west, south, east, north].some((n) => n == null)) {
      return fail("needs_clarification", "fit_bounds needs west, south, east, and north.");
    }
    next.center = [(west + east) / 2, (south + north) / 2];
    next.zoom = finiteNumber(args.zoom) ?? Math.max(next.zoom, 4);
    return ok(next, "Fit War Room map to the requested bounds.");
  }
  if (control === "reset_map") {
    const defaults = {
      center: [-40, 28],
      zoom: 1.35,
      pitch: 0,
    };
    next.center = defaults.center;
    next.zoom = defaults.zoom;
    next.pitch = defaults.pitch;
    next.mapResetNonce = (Number(next.mapResetNonce) || 0) + 1;
    return ok(next, "Reset War Room map view.");
  }
  if (control === "set_mobile_view") {
    const view = String(args.view || args.value || "");
    if (!["globe", "feed", "detail"].includes(view)) return fail("needs_clarification", "Mobile view must be globe, feed, or detail.");
    next.mobileView = view;
    return ok(next, `War Room mobile view is ${view}.`);
  }
  if (control === "set_chart_window") {
    const window = String(args.window || args.value || "");
    if (!CHART_WINDOWS.has(window)) return fail("needs_clarification", "Chart window must be 1h, 6h, 1d, 7d, or All.");
    next.chartWindow = window;
    return ok(next, `War Room chart window is ${window}.`);
  }
  if (control === "set_chart_fullscreen") {
    next.chartFullscreen = asBool(args.value ?? args.fullscreen, true);
    return ok(next, next.chartFullscreen ? "Opened War Room chart fullscreen." : "Closed War Room chart fullscreen.");
  }
  if (control === "set_trade_feed") {
    next.tradeFeed = asBool(args.value ?? args.enabled, true);
    return ok(next, next.tradeFeed ? "War Room trade feed is visible." : "War Room trade feed is hidden.");
  }
  if (control === "toggle_overlay") {
    const blocked = overlayUnavailable(args.layerId || args.layer || args.value);
    if (blocked) return { ok: false, ...blocked, state };
    return fail("unavailable", "That War Room overlay is not a connected data layer.");
  }
  if (control === "set_alert_threshold") {
    return fail(
      "unavailable",
      "War Room cannot set a trade-notional alert. src/components/warRoom/WarRoomMarketChart.tsx only displays the BIG mark. src/components/warRoom/tradesFeedModel.ts computes notional as fill price times size and marks BIG at the fixed $2,500 display threshold. The tape has no threshold input.",
      { errorCode: "alert_control_absent", displayThresholdUsd: 2500 },
    );
  }
  if (control === "research_holders" || control === "research_markets") {
    const marketId = String(args.marketId || next.selectedMarketId || "").trim();
    if (!marketId) return fail("needs_clarification", "Research handoff needs a selected market.");
    next.tab = control === "research_holders" ? "holders" : "markets";
    next.selectedMarketId = marketId;
    return ok(next, `Opened ${next.tab} research for ${marketId}.`);
  }
  return fail("error", `Unknown War Room control ${control}.`);
}

function applyMarkets(state, control, args) {
  const next = clone(state);
  if (control === "open") return ok({ ...next, surface: "markets" }, "Opened Markets.");
  if (control === "set_feed") {
    const feed = String(args.feed || args.value || "");
    if (feed.startsWith("cat:")) {
      const categoryId = feed.slice(4);
      if (!CATEGORY_IDS.has(categoryId)) return fail("needs_clarification", "Unknown market category.");
      next.feed = feed;
      next.categoryId = categoryId;
      return ok(next, `Markets category is ${categoryId}.`);
    }
    if (!FEED_IDS.has(feed)) return fail("needs_clarification", "Unknown Markets feed.");
    next.feed = feed;
    next.categoryId = "";
    return ok(next, `Markets feed is ${feed}.`);
  }
  if (control === "set_category") {
    const categoryId = String(args.categoryId || args.value || "");
    if (!categoryId) {
      next.categoryId = "";
      next.feed = "tradable";
      return ok(next, "Cleared Markets category.");
    }
    if (!CATEGORY_IDS.has(categoryId)) return fail("needs_clarification", "Unknown market category.");
    next.categoryId = categoryId;
    next.feed = `cat:${categoryId}`;
    return ok(next, `Markets category is ${categoryId}.`);
  }
  if (control === "set_view") {
    const view = String(args.view || args.value || "");
    if (!MARKET_VIEWS.has(view)) return fail("needs_clarification", "Markets view must be list, cards, or calendar.");
    next.view = view;
    return ok(next, `Markets view is ${view}.`);
  }
  if (control === "set_sort") {
    const sort = String(args.sort || args.value || "");
    if (!MARKET_SORTS.has(sort)) return fail("needs_clarification", "Unknown Markets sort.");
    next.sort = sort;
    return ok(next, `Markets sort is ${sort}.`);
  }
  if (control === "set_search") {
    next.searchQuery = String(args.query || args.value || "");
    return ok(next, next.searchQuery ? `Markets search is ${next.searchQuery}.` : "Cleared Markets search.");
  }
  if (control === "select_market") {
    const conditionId = String(args.conditionId || args.marketId || args.id || "").trim();
    if (!conditionId) return fail("needs_clarification", "Select a market by condition id or venue market id.");
    next.selectedConditionId = conditionId;
    if (args.outcome) next.selectedOutcome = String(args.outcome).toLowerCase() === "no" ? "no" : "yes";
    return ok(next, `Selected market ${conditionId}.`);
  }
  {
    const chart = applyOpenMarketChart(next, control, args);
    if (chart) return chart;
  }
  if (control === "set_chart_kind") {
    return fail(
      "unavailable",
      "Markets has no chart-kind switcher. src/components/terminals/holder/browse/holderMarketBrowser.jsx is list, cards, or calendar only. src/components/terminals/holder/holderPanels.jsx lays out last price, trades, price, price and news, and holders as simultaneous panels. src/components/terminals/holder/holderMarketView.jsx renders those charts with no kind control. src/components/dashboardComposer/sheetBlockChart.jsx accepts onViewChange and never calls it, and src/components/spectrumui/charts/market-chart.jsx draws candles or area from the sheet with no switcher.",
    );
  }
  if (control === "pause_live") {
    next.livePaused = asBool(args.value ?? args.paused, true);
    return ok(next, next.livePaused ? "Paused Markets live prices." : "Resumed Markets live prices.");
  }
  if (control === "pause_alerts") {
    next.alertsPaused = asBool(args.value ?? args.paused, true);
    return ok(next, next.alertsPaused ? "Paused new-market alerts." : "Resumed new-market alerts.");
  }
  if (control === "open_related") {
    next.relatedPickerOpen = asBool(args.value ?? args.open, true);
    return ok(next, next.relatedPickerOpen ? "Opened related markets." : "Closed related markets.");
  }
  if (control === "keep_researching") {
    next.keepResearching = true;
    return ok(next, "Keeping research on the ended contract. Next window is not auto-selected.");
  }
  if (control === "handoff_holders") {
    if (!next.selectedConditionId && !args.conditionId) {
      return fail("needs_clarification", "Holder handoff needs a selected market.");
    }
    if (args.conditionId) next.selectedConditionId = String(args.conditionId);
    return ok(next, `Holder research handoff for ${next.selectedConditionId}.`, {
      handoff: { surface: "holders", conditionId: next.selectedConditionId },
    });
  }
  if (control === "handoff_compare") {
    if (!next.selectedConditionId && !args.conditionId && !args.ticker) {
      return fail("needs_clarification", "Compare handoff needs a selected contract.");
    }
    return ok(next, "Opened compare handoff for the selected contract.", {
      handoff: {
        surface: "kalshi-vs-polymarket",
        conditionId: args.conditionId || next.selectedConditionId,
        ticker: args.ticker || "",
      },
    });
  }
  return fail("error", `Unknown Markets control ${control}.`);
}

function applyHolders(state, control, args) {
  const next = clone(state);
  if (control === "open") return ok({ ...next, surface: "holders" }, "Opened Holder Terminal.");
  if (control === "set_browse_mode") {
    const mode = String(args.mode || args.value || "");
    if (mode !== "markets" && mode !== "holders") return fail("needs_clarification", "Browse mode must be markets or holders.");
    next.browseMode = mode;
    return ok(next, `Holder browse mode is ${mode}.`);
  }
  if (control === "set_feed") {
    const feed = String(args.feed || args.value || "");
    if (!HOLDER_FEED_IDS.has(feed)) return fail("needs_clarification", "Unknown holder leaderboard feed.");
    next.feed = feed;
    return ok(next, `Holder feed is ${feed}.`);
  }
  if (control === "set_period") {
    const period = String(args.period || args.value || "");
    if (!HOLDER_PERIOD_IDS.has(period)) return fail("needs_clarification", "Unknown holder period.");
    next.period = period;
    return ok(next, `Holder period is ${period}.`);
  }
  if (control === "set_category") {
    const categoryId = String(args.categoryId || args.value || "");
    if (categoryId && !HOLDER_CATEGORY_IDS.has(categoryId)) {
      return fail("needs_clarification", "Unknown holder category.");
    }
    next.categoryId = categoryId;
    return ok(next, categoryId ? `Holder category is ${categoryId}.` : "Cleared holder category.");
  }
  if (control === "set_view") {
    const view = String(args.view || args.value || "");
    if (view !== "list" && view !== "cards") return fail("needs_clarification", "Holder view must be list or cards.");
    next.view = view;
    return ok(next, `Holder view is ${view}.`);
  }
  if (control === "set_search") {
    next.searchQuery = String(args.query || args.value || "");
    return ok(next, next.searchQuery ? `Holder search is ${next.searchQuery}.` : "Cleared holder search.");
  }
  if (control === "select_wallet") {
    const wallet = String(args.walletId || args.address || args.wallet || "").trim();
    if (!/^0x[a-fA-F0-9]{40}$/.test(wallet)) {
      return fail("needs_clarification", "Holder Terminal wallet selection needs a Polymarket address. Kalshi does not expose equivalent wallet identity.");
    }
    next.selectedWallet = wallet.toLowerCase();
    return ok(next, `Selected wallet ${next.selectedWallet}.`);
  }
  if (control === "select_market") {
    const conditionId = String(args.conditionId || args.marketId || "").trim();
    if (!conditionId) return fail("needs_clarification", "Select a holder market by condition id.");
    next.selectedConditionId = conditionId;
    if (args.outcome) next.selectedOutcome = String(args.outcome).toLowerCase() === "no" ? "no" : "yes";
    return ok(next, `Selected holder market ${conditionId}.`);
  }
  {
    const chart = applyOpenMarketChart(next, control, args);
    if (chart) return chart;
  }
  if (control === "set_pnl_timeframe") {
    if (!next.selectedWallet) return fail("needs_clarification", "Open a trader before changing the PnL chart timeframe.");
    const timeframe = normalizePnlTimeframe(args.timeframe || args.value);
    if (!timeframe) return fail("needs_clarification", "PnL chart timeframe must be 1W, 1M, 3M, 6M, 1Y, or ALL.");
    next.pnlTimeframe = timeframe;
    return ok(next, `Trader PnL chart timeframe is ${timeframe}.`);
  }
  if (control === "set_focus_range") {
    if (!next.selectedWallet) return fail("needs_clarification", "Open a trader before changing the market focus range.");
    const range = String(args.range || args.value || "");
    if (range !== "moves" && range !== "all") {
      return fail("needs_clarification", "Trader market focus range must be moves or all.");
    }
    next.focusRange = range;
    return ok(next, `Trader market focus range is ${range}.`);
  }
  if (control === "set_chart_kind") {
    return fail(
      "unavailable",
      "Holder Terminal has no chart-kind switcher. src/components/terminals/holder/holderPanels.jsx shows the market and trader charts as simultaneous panels. src/components/terminals/holder/holderTraderView.jsx renders the PnL chart with no kind control. src/components/dashboardComposer/sheetBlockChart.jsx accepts onViewChange and never calls it.",
    );
  }
  if (control === "set_trade_filter") {
    const filter = String(args.filter || args.value || "all").toUpperCase();
    if (!["ALL", "BUY", "SELL"].includes(filter)) return fail("needs_clarification", "Trade filter must be all, buy, or sell.");
    next.tradeFilter = filter === "ALL" ? "all" : filter;
    return ok(next, `Trader trade filter is ${next.tradeFilter}.`);
  }
  if (control === "set_finished_filter") {
    const filter = String(args.filter || args.value || "all");
    next.finishedFilter = filter;
    return ok(next, `Finished bets filter is ${filter}.`);
  }
  if (control === "pause_alerts") {
    next.alertsPaused = asBool(args.value ?? args.paused, true);
    return ok(next, next.alertsPaused ? "Paused trader trade alerts." : "Resumed trader trade alerts.");
  }
  if (control === "reveal_panel") {
    const panel = String(args.panel || args.value || "").trim();
    if (!panel) return fail("needs_clarification", "Provide a holder panel id.");
    next.panel = panel;
    return ok(next, `Revealed holder panel ${panel}.`);
  }
  if (control === "explore") {
    next.selectedWallet = "";
    next.selectedConditionId = "";
    next.panel = "";
    next.explore = true;
    return ok(next, "Returned Holder Terminal to explore.");
  }
  return fail("error", `Unknown Holder control ${control}.`);
}

function applyCompare(state, control, args) {
  const next = clone(state);
  if (control === "open") {
    next.open = true;
    return ok(next, "Opened Kalshi vs Polymarket compare.");
  }
  if (control === "set_step") {
    const step = String(args.step || args.value || "");
    if (!COMPARE_STEPS.has(step)) return fail("needs_clarification", "Compare step must be explore, match, rules, or pull.");
    next.step = step;
    next.rulesOpen = step === "rules";
    return ok(next, `Compare step is ${step}.`);
  }
  if (control === "select_seed") {
    const venue = String(args.venue || "").toLowerCase();
    if (venue !== "kalshi" && venue !== "polymarket") {
      return fail("needs_clarification", "Compare seed venue must be kalshi or polymarket.");
    }
    const seedId = String(args.ticker || args.conditionId || args.marketId || "").trim();
    if (!seedId) return fail("needs_clarification", "Compare seed needs a ticker or condition id.");
    next.sourceVenue = venue;
    next.seedVenue = venue;
    next.seedId = seedId;
    next.step = "match";
    if (args.outcome) next.polyOutcome = String(args.outcome);
    return ok(next, `Compare seed is ${venue} ${seedId}.`);
  }
  if (control === "select_match") {
    const matchId = String(args.matchId || args.ticker || args.conditionId || "").trim();
    if (!matchId) return fail("needs_clarification", "Select an exact compare match id.");
    next.selectedMatchId = matchId;
    return ok(next, `Selected compare match ${matchId}.`);
  }
  if (control === "set_poly_outcome") {
    const outcome = String(args.outcome || args.value || "").trim();
    if (!outcome) return fail("needs_clarification", "Provide the Polymarket outcome.");
    next.polyOutcome = outcome;
    return ok(next, `Compare Polymarket outcome is ${outcome}.`);
  }
  if (control === "set_join_ids") {
    const joinIds = Array.isArray(args.joinIds) ? args.joinIds.map(String) : [];
    if (!joinIds.length) return fail("needs_clarification", "Select at least one compare pull join.");
    next.joinIds = joinIds;
    return ok(next, "Updated compare pull joins.");
  }
  if (control === "close") {
    next.open = false;
    next.step = "explore";
    return ok(next, "Closed compare.");
  }
  if (control === "add_venue") {
    return fail("unavailable", "Compare supports Kalshi and Polymarket only. A third venue is not integrated.");
  }
  return fail("error", `Unknown Compare control ${control}.`);
}

function applySocial(state, control, args) {
  const next = clone(state);
  if (control === "open") return ok(next, "Opened Social Signals.");
  if (control === "set_classes") {
    const classes = Array.isArray(args.classes) ? args.classes.map(String) : args.value ? [String(args.value)] : [];
    if (classes.includes("all") || classes.length === 0) {
      next.selectedClasses = [];
      return ok(next, "Social Signals showing all classes.");
    }
    for (const item of classes) {
      if (!SOCIAL_CLASSES.has(item)) return fail("needs_clarification", `Unknown Social Signals class ${item}.`);
    }
    next.selectedClasses = classes;
    return ok(next, `Social Signals classes: ${classes.join(", ")}.`);
  }
  if (control === "set_assets") {
    const ids = Array.isArray(args.assetIds) ? args.assetIds.map(Number).filter((n) => Number.isSafeInteger(n) && n > 0) : [];
    next.selectedAssetIds = ids;
    return ok(next, ids.length ? `Filtered Social Signals to ${ids.length} assets.` : "Cleared Social Signals asset filter.");
  }
  if (control === "refresh") {
    next.reload = true;
    return ok(next, "Refreshed Social Signals feed.");
  }
  if (control === "load_more") {
    if (args.cursor) next.feedCursor = String(args.cursor);
    next.loadMore = true;
    return ok(next, "Requested the next Social Signals page.");
  }
  if (control === "select_signal") {
    const id = String(args.signalId || args.id || "").trim();
    if (!id) return fail("needs_clarification", "Select a Social Signals card by id.");
    next.selectedSignalId = id;
    next.popupOpen = true;
    return ok(next, `Opened Social Signal ${id}.`);
  }
  if (control === "close_signal") {
    next.popupOpen = false;
    return ok(next, "Closed Social Signal detail.");
  }
  if (control === "set_venue") {
    const venue = String(args.venue || args.value || "").toLowerCase();
    if (venue !== "kalshi" && venue !== "polymarket") {
      return fail("needs_clarification", "Social Signals venue must be kalshi or polymarket.");
    }
    next.venue = venue;
    return ok(next, `Social Signals related venue is ${venue}.`);
  }
  if (control === "toggle_overlay") {
    const layer = String(args.layer || args.layerId || args.value || "");
    if (!SOCIAL_OVERLAYS.has(layer)) return fail("needs_clarification", "Overlay must be news, centaur, or whales.");
    const enabled = args.enabled != null ? asBool(args.enabled, true) : !next.overlays[layer];
    if (layer === "centaur" && enabled && args.centaurAvailable === false) {
      return fail("unavailable", "Centaur overlay is not configured on this environment.", {
        errorCode: "centaur_unavailable",
        state: next,
      });
    }
    next.overlays = { ...next.overlays, [layer]: enabled };
    return ok(next, `${layer} overlay is ${enabled ? "on" : "off"}.`);
  }
  if (control === "news_only") {
    next.overlays = { news: true, centaur: false, whales: false };
    return ok(next, "Social Signals chart shows news only.");
  }
  if (control === "set_chart_outcome") {
    const outcome = String(args.outcome || args.value || "").toLowerCase();
    if (outcome !== "yes" && outcome !== "no") return fail("needs_clarification", "Chart outcome must be Yes or No.");
    next.chartOutcome = outcome;
    return ok(next, `Social Signals chart outcome is ${outcome}.`);
  }
  if (control === "set_rail_filter") {
    next.railFilter = String(args.filter || args.value || "all");
    return ok(next, `Pinned signals filter is ${next.railFilter}.`);
  }
  if (control === "select_related_market") {
    const id = String(args.marketId || args.conditionId || args.ticker || "").trim();
    if (!id) return fail("needs_clarification", "Select a related market id.");
    next.relatedMarketId = id;
    return ok(next, `Selected related market ${id}.`);
  }
  if (control === "keep_researching") {
    next.keepResearching = true;
    return ok(next, "Keeping research on the ended contract. Next window is not auto-selected.");
  }
  if (control === "centaur_feed") {
    if (args.available === false || next.centaurAvailable === false) {
      return fail("unavailable", "Centaur REST is not configured on this environment.", {
        errorCode: "centaur_unavailable",
        state: next,
      });
    }
    return ok(next, "Centaur feed is available.");
  }
  return fail("error", `Unknown Social Signals control ${control}.`);
}

function applyDashboard(state, control, args) {
  const next = clone(state);
  if (control === "open") return ok(next, "Opened dashboard.");
  if (control === "set_viewing") {
    const viewing = String(args.viewing || args.value || "").trim();
    if (!viewing) return fail("needs_clarification", "Provide a dashboard viewing id.");
    next.viewing = viewing;
    return ok(next, `Dashboard viewing is ${viewing}.`);
  }
  if (control === "pause_trade_alerts") {
    next.tradeAlertsPaused = asBool(args.value ?? args.paused, true);
    return ok(next, next.tradeAlertsPaused ? "Paused live trade alerts." : "Resumed live trade alerts.");
  }
  if (control === "set_alert_threshold") {
    return fail(
      "unavailable",
      "Dashboard trade alerts watch each new fill and only pause or resume. src/components/dashboardComposer/sheetTradeAlerts.jsx and src/components/dashboardComposer/sheetTradeAlertsLogic.js have no notional threshold. Quantity and price are shown on the alert line; they are not a user threshold.",
      { errorCode: "alert_control_absent" },
    );
  }
  return fail("error", `Unknown dashboard control ${control}.`);
}

function applyProjects(state, control, args) {
  const next = clone(state);
  if (control === "open") return ok(next, "Opened projects.");
  if (control === "set_section") {
    const section = String(args.section || args.value || "");
    if (section !== "recents" && section !== "starred") return fail("needs_clarification", "Projects section must be recents or starred.");
    next.section = section;
    return ok(next, `Projects section is ${section}.`);
  }
  if (control === "set_kind") {
    const kind = String(args.kind || args.value || "");
    if (!["all", "dashboard", "terminal"].includes(kind)) return fail("needs_clarification", "Projects kind must be all, dashboard, or terminal.");
    next.kind = kind;
    return ok(next, `Projects kind filter is ${kind}.`);
  }
  if (control === "set_view") {
    const view = String(args.view || args.value || "");
    if (view !== "grid" && view !== "list") return fail("needs_clarification", "Projects view must be grid or list.");
    next.view = view;
    return ok(next, `Projects view is ${view}.`);
  }
  if (control === "select_project") {
    const id = String(args.projectId || args.id || "").trim();
    if (!id) return fail("needs_clarification", "Select a project id.");
    next.selectedProjectId = id;
    return ok(next, `Selected project ${id}.`);
  }
  return fail("error", `Unknown projects control ${control}.`);
}

function applyIntegrations(state, control, args) {
  const next = clone(state);
  if (control === "open") return ok(next, "Opened integrations.");
  if (control === "set_tag") {
    next.selectedTag = args.tag == null || args.tag === "" ? null : String(args.tag);
    return ok(next, next.selectedTag ? `Integrations tag is ${next.selectedTag}.` : "Cleared integrations tag.");
  }
  if (control === "select_integration") {
    const id = String(args.integrationId || args.id || "").trim();
    if (!id) return fail("needs_clarification", "Select an integration id.");
    next.selectedIntegrationId = id;
    return ok(next, `Selected integration ${id}.`);
  }
  return fail("error", `Unknown integrations control ${control}.`);
}

function applyConnect(state, control, args, surface) {
  const next = clone(state);
  if (control === "open") {
    next.connectOpen = true;
    if (surface === "historical" || surface === "present") next.curatedSurface = surface;
    return ok(next, `Opened ${surface}.`);
  }
  if (control === "close") {
    next.connectOpen = false;
    return ok(next, `Closed ${surface} Connect.`);
  }
  return fail("error", `Unknown ${surface} control ${control}.`);
}

const APPLIERS = {
  "war-room": applyWarRoom,
  markets: applyMarkets,
  holders: applyHolders,
  "kalshi-vs-polymarket": applyCompare,
  "social-signals": applySocial,
  dashboard: applyDashboard,
  projects: applyProjects,
  integrations: applyIntegrations,
  historical: (state, control, args) => applyConnect(state, control, args, "historical"),
  present: (state, control, args) => applyConnect(state, control, args, "present"),
  "connect-data": (state, control, args) => applyConnect(state, control, args, "connect-data"),
};

export function applySurfaceControl(surface, state, control, args = {}) {
  const apply = APPLIERS[surface];
  if (!apply) return fail("error", `Unknown surface ${surface}.`);
  return apply(state, control, args || {});
}

export function controllerFunctionName(surface, control) {
  return `${surface}.${control}`;
}
