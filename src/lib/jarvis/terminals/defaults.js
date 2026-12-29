import { NYC_COORDINATES } from "../../warRoom/constants.js";

/** Matches WarRoomGlobe opening camera. Kept local so Node tests do not load MapLibre. */
const WAR_ROOM_HOME_CENTER = [-40, 28];
const WAR_ROOM_HOME_ZOOM = 1.35;

export function defaultWarRoomState() {
  return {
    surface: "war-room",
    route: "/war-room",
    tab: "war-room",
    categoryId: "",
    exploreFeedId: "tradable",
    venueToggles: { kalshi: true, polymarket: true },
    selectedMarketId: "",
    activityId: null,
    detailOpen: false,
    detailKind: null,
    projection: "globe",
    center: [...WAR_ROOM_HOME_CENTER],
    zoom: WAR_ROOM_HOME_ZOOM,
    pitch: 0,
    overlays: {},
    newsLayer: true,
    tradeFeed: true,
    mobileView: "globe",
    chartWindow: "All",
    chartFullscreen: false,
    selectOnly: false,
    newsQuery: "",
    mapResetNonce: 0,
  };
}

export function defaultMarketsState() {
  return {
    surface: "markets",
    route: "/dashboard?surface=markets",
    browseMode: "markets",
    feed: "tradable",
    categoryId: "",
    view: "list",
    sort: "closing",
    livePaused: false,
    alertsPaused: false,
    searchQuery: "",
    selectedConditionId: "",
    selectedOutcome: "both",
    chartOutcome: "both",
    timeframe: "All",
    chartTimeframe: "All",
    chartKind: "price",
    tradesMerged: false,
    heatmapMode: "size",
    entryMetric: "shares",
    relatedPickerOpen: false,
    keepResearching: false,
  };
}

export function defaultHoldersState() {
  return {
    surface: "holders",
    route: "/dashboard?surface=holders",
    browseMode: "holders",
    feed: "pnl",
    period: "week",
    categoryId: "",
    view: "list",
    searchQuery: "",
    selectedWallet: "",
    selectedConditionId: "",
    selectedOutcome: "both",
    chartOutcome: "both",
    timeframe: "All",
    chartTimeframe: "All",
    tradesMerged: false,
    heatmapMode: "size",
    entryMetric: "shares",
    focusRange: "moves",
    pnlTimeframe: "ALL",
    tradeFilter: "all",
    finishedFilter: "all",
    alertsPaused: false,
    panel: "",
  };
}

export function defaultCompareState() {
  return {
    surface: "kalshi-vs-polymarket",
    route: "/dashboard?surface=kalshi-vs-polymarket",
    open: true,
    step: "explore",
    sourceVenue: null,
    seedId: "",
    seedVenue: "",
    polyOutcome: "",
    selectedMatchId: "",
    joinIds: ["getTradesByMarket"],
    rulesOpen: false,
  };
}

export function defaultSocialSignalsState() {
  return {
    surface: "social-signals",
    route: "/war-room",
    selectedClasses: [],
    selectedAssetIds: [],
    feedCursor: null,
    selectedSignalId: "",
    popupOpen: false,
    venue: "polymarket",
    overlays: { news: false, centaur: false, whales: false },
    chartOutcome: "yes",
    railFilter: "all",
    relatedMarketId: "",
    keepResearching: false,
    centaurAvailable: null,
  };
}

export function defaultDashboardState() {
  return {
    surface: "dashboard",
    route: "/dashboard",
    viewing: "connectDataHome",
    landingDemoSurface: "",
    tradeAlertsPaused: false,
  };
}

export function defaultProjectsState() {
  return {
    surface: "projects",
    route: "/dashboard/projects",
    section: "recents",
    kind: "all",
    view: "grid",
    selectedProjectId: "",
  };
}

export function defaultIntegrationsState() {
  return {
    surface: "integrations",
    route: "/dashboard?surface=integrations",
    selectedTag: null,
    selectedIntegrationId: "",
  };
}

export function defaultConnectDataState() {
  return {
    surface: "connect-data",
    route: "/dashboard",
    viewing: "connectDataHome",
    curatedSurface: "",
    connectOpen: false,
  };
}

export function defaultHistoricalState() {
  return {
    surface: "historical",
    route: "/dashboard?surface=historical",
    curatedSurface: "historical",
    connectOpen: true,
  };
}

export function defaultPresentState() {
  return {
    surface: "present",
    route: "/dashboard?surface=present",
    curatedSurface: "present",
    connectOpen: true,
  };
}

export const SURFACE_DEFAULTS = Object.freeze({
  "war-room": defaultWarRoomState,
  markets: defaultMarketsState,
  holders: defaultHoldersState,
  "kalshi-vs-polymarket": defaultCompareState,
  "social-signals": defaultSocialSignalsState,
  historical: defaultHistoricalState,
  present: defaultPresentState,
  integrations: defaultIntegrationsState,
  dashboard: defaultDashboardState,
  projects: defaultProjectsState,
  "connect-data": defaultConnectDataState,
});

export function defaultStateForSurface(surface) {
  const factory = SURFACE_DEFAULTS[surface];
  return factory ? factory() : null;
}

export { NYC_COORDINATES };
