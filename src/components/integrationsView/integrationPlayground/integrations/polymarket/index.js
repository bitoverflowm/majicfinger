"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { format, startOfDay, isAfter, isSameDay, subDays } from "date-fns";
import moment from "moment-timezone";
import { ReplaceOrNewSheetDialog } from "@/components/dataView/replaceOrNewSheetDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Checkbox } from "@/components/ui/checkbox";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Loader2,
  ListFilter,
  Timer,
  CheckCircle2,
  AlertCircle,
  Play,
  X,
  LayoutList,
  Zap,
  Check,
  Square,
  Radio,
  SquareIcon,
  LineChart,
  Search,
  CalendarIcon,
} from "lucide-react";
import { useMyStateV2 } from "@/context/stateContextV2";
import { applySheetIntegrationDecision } from "@/lib/integrations/applyIntegrationDestination";
import {
  applyConnectHomePullData,
  resolveConnectHomeSheetDestination,
} from "@/lib/connectHomePullDestination";
import { cn } from "@/lib/utils";
import { ENDPOINTS, POLYMARKET_GROUPS, TRADES_RESPONSE_FIELDS } from "./config";
import { trackDataPullComplete, trackDataPullError, trackDataPullStart } from "@/lib/analytics/trackDataPull";
import {
  buildPolymarketEventsListQueryValues,
  emptyPolymarketEventsComposeState,
  normalizePolymarketEventsComposeState,
} from "@/lib/polymarketLive/eventsCompose";
import {
  buildPolymarketSeriesListQueryValues,
  emptyPolymarketSeriesComposeState,
  normalizePolymarketSeriesComposeState,
  POLYMARKET_SERIES_COMPOSE_ENDPOINT_ID,
} from "@/lib/polymarketLive/seriesCompose";
import {
  emptyPolymarketMarketsByEventsComposeState,
  normalizePolymarketMarketsByEventsComposeState,
  POLYMARKET_MARKETS_BY_EVENTS_ENDPOINT_ID,
} from "@/lib/polymarketLive/marketsByEventsCompose";
import {
  buildPolymarketMarketsListQueryValues,
  emptyPolymarketMarketsComposeState,
  normalizePolymarketMarketsComposeState,
  POLYMARKET_MARKETS_COMPOSE_ENDPOINT_ID,
} from "@/lib/polymarketLive/marketsCompose";
import {
  emptyPolymarketHoldersByMarketsComposeState,
  normalizePolymarketHoldersByMarketsComposeState,
  POLYMARKET_HOLDERS_BY_MARKETS_ENDPOINT_ID,
} from "@/lib/polymarketLive/holdersByMarketsCompose";
import {
  emptyPolymarketOpenInterestComposeState,
  normalizePolymarketOpenInterestComposeState,
  POLYMARKET_OPEN_INTEREST_COMPOSE_ENDPOINT_ID,
} from "@/lib/polymarketLive/openInterestCompose";
import {
  emptyPolymarketLiveEventVolumeComposeState,
  normalizePolymarketLiveEventVolumeComposeState,
  POLYMARKET_LIVE_EVENT_VOLUME_ENDPOINT_ID,
} from "@/lib/polymarketLive/liveEventVolumeCompose";
import { applyPolymarketMarketsByEventsFromEventsPayload } from "@/lib/polymarketLive/polymarketMarketsByEventsPull";
import {
  applyPolymarketSeriesListPayload,
  applyPolymarketSeriesLookupPayload,
} from "@/lib/polymarketLive/polymarketSeriesPull";
import {
  createPolymarketHoldersWaterfallWriter,
  fetchPolymarketHoldersByMarketsRows,
} from "@/lib/polymarketLive/polymarketHoldersByMarketsPull";
import {
  createPolymarketLiveEventVolumeWaterfallWriter,
  fetchPolymarketLiveEventVolumeRows,
} from "@/lib/polymarketLive/polymarketLiveEventVolumePull";
import {
  emptyPolymarketSamplingMarketsComposeState,
  normalizePolymarketSamplingMarketsComposeState,
  POLYMARKET_SAMPLING_MARKETS_ENDPOINT_ID,
} from "@/lib/polymarketLive/samplingMarketsCompose";
import {
  createPolymarketSamplingMarketsWaterfallWriter,
  fetchPolymarketSamplingMarketsRows,
} from "@/lib/polymarketLive/polymarketSamplingMarketsPull";
import {
  emptyPolymarketOrderbooksComposeState,
  normalizePolymarketOrderbooksComposeState,
  POLYMARKET_ORDERBOOKS_ENDPOINT_ID,
} from "@/lib/polymarketLive/orderbooksCompose";
import {
  createPolymarketOrderbooksWaterfallWriter,
  fetchPolymarketOrderbooksRows,
} from "@/lib/polymarketLive/polymarketOrderbooksPull";
import {
  emptyPolymarketMarketPricesComposeState,
  normalizePolymarketMarketPricesComposeState,
  POLYMARKET_MARKET_PRICES_ENDPOINT_ID,
} from "@/lib/polymarketLive/marketPricesCompose";
import {
  applyPolymarketMarketPricesRows,
  fetchPolymarketMarketPricesRows,
} from "@/lib/polymarketLive/polymarketMarketPricesPull";
import {
  emptyPolymarketMidpointPricesComposeState,
  normalizePolymarketMidpointPricesComposeState,
  POLYMARKET_MIDPOINT_PRICES_ENDPOINT_ID,
} from "@/lib/polymarketLive/midpointPricesCompose";
import {
  fetchPolymarketMidpointPricesRows,
} from "@/lib/polymarketLive/polymarketMidpointPricesPull";
import {
  emptyPolymarketSpreadsComposeState,
  normalizePolymarketSpreadsComposeState,
  POLYMARKET_SPREADS_ENDPOINT_ID,
} from "@/lib/polymarketLive/spreadsCompose";
import { fetchPolymarketSpreadsRows } from "@/lib/polymarketLive/polymarketSpreadsPull";
import {
  emptyPolymarketLastTradePricesComposeState,
  normalizePolymarketLastTradePricesComposeState,
  POLYMARKET_LAST_TRADE_PRICES_ENDPOINT_ID,
} from "@/lib/polymarketLive/lastTradePricesCompose";
import { fetchPolymarketLastTradePricesRows } from "@/lib/polymarketLive/polymarketLastTradePricesPull";
import {
  emptyPolymarketPricesHistoryComposeState,
  normalizePolymarketPricesHistoryComposeState,
  POLYMARKET_PRICES_HISTORY_ENDPOINT_ID,
} from "@/lib/polymarketLive/pricesHistoryCompose";
import {
  createPolymarketPricesHistoryWaterfallWriter,
  fetchPolymarketPricesHistoryRows,
} from "@/lib/polymarketLive/polymarketPricesHistoryPull";
import {
  emptyPolymarketPublicProfilesComposeState,
  normalizePolymarketPublicProfilesComposeState,
  POLYMARKET_PUBLIC_PROFILES_ENDPOINT_ID,
} from "@/lib/polymarketLive/publicProfilesCompose";
import {
  applyPolymarketPublicProfilesRows,
  fetchPolymarketPublicProfilesRows,
} from "@/lib/polymarketLive/polymarketPublicProfilesPull";
import {
  emptyPolymarketCurrentPositionsComposeState,
  normalizePolymarketCurrentPositionsComposeState,
  POLYMARKET_CURRENT_POSITIONS_ENDPOINT_ID,
} from "@/lib/polymarketLive/currentPositionsCompose";
import {
  applyPolymarketCurrentPositionsRows,
  fetchPolymarketCurrentPositionsRows,
} from "@/lib/polymarketLive/polymarketCurrentPositionsPull";
import {
  emptyPolymarketClosedPositionsComposeState,
  normalizePolymarketClosedPositionsComposeState,
  POLYMARKET_CLOSED_POSITIONS_ENDPOINT_ID,
} from "@/lib/polymarketLive/closedPositionsCompose";
import {
  applyPolymarketClosedPositionsRows,
  fetchPolymarketClosedPositionsRows,
} from "@/lib/polymarketLive/polymarketClosedPositionsPull";
import {
  emptyPolymarketUserActivityComposeState,
  normalizePolymarketUserActivityComposeState,
  POLYMARKET_USER_ACTIVITY_ENDPOINT_ID,
} from "@/lib/polymarketLive/userActivityCompose";
import {
  applyPolymarketUserActivityRows,
  fetchPolymarketUserActivityRows,
} from "@/lib/polymarketLive/polymarketUserActivityPull";
import {
  emptyPolymarketHolderPositionValueComposeState,
  normalizePolymarketHolderPositionValueComposeState,
  POLYMARKET_HOLDER_POSITION_VALUE_ENDPOINT_ID,
} from "@/lib/polymarketLive/holderPositionValueCompose";
import {
  applyPolymarketHolderPositionValueRows,
  fetchPolymarketHolderPositionValueRows,
} from "@/lib/polymarketLive/polymarketHolderPositionValuePull";
import {
  emptyPolymarketHolderTradesComposeState,
  normalizePolymarketHolderTradesComposeState,
  POLYMARKET_HOLDER_TRADES_ENDPOINT_ID,
} from "@/lib/polymarketLive/holderTradesCompose";
import {
  applyPolymarketHolderTradesRows,
  fetchPolymarketHolderTradesRows,
} from "@/lib/polymarketLive/polymarketHolderTradesPull";
import {
  emptyPolymarketHolderTradedMarketsComposeState,
  normalizePolymarketHolderTradedMarketsComposeState,
  POLYMARKET_HOLDER_TRADED_MARKETS_ENDPOINT_ID,
} from "@/lib/polymarketLive/holderTradedMarketsCompose";
import {
  applyPolymarketHolderTradedMarketsRows,
  fetchPolymarketHolderTradedMarketsRows,
} from "@/lib/polymarketLive/polymarketHolderTradedMarketsPull";
import {
  emptyPolymarketTraderLeaderboardComposeState,
  normalizePolymarketTraderLeaderboardComposeState,
  POLYMARKET_TRADER_LEADERBOARD_ENDPOINT_ID,
} from "@/lib/polymarketLive/traderLeaderboardCompose";
import {
  applyPolymarketTraderLeaderboardRows,
  fetchPolymarketTraderLeaderboardRows,
} from "@/lib/polymarketLive/polymarketTraderLeaderboardPull";
import { attachPolymarketLiveRequestMetadata } from "@/lib/polymarketLive/polymarketLiveRequestHistory";
import {
  applyPolymarketOpenInterestRows,
  fetchPolymarketOpenInterestRows,
} from "@/lib/polymarketLive/polymarketOpenInterestPull";

const COOLDOWN_MS = 1500;
// Fallback when no endpoint responseFields and no prior pull – use Trade schema (docs: get-trades-for-a-user-or-markets)
const DEFAULT_FIELD_OPTIONS = TRADES_RESPONSE_FIELDS;
const PROGRESS_STAGES = ["Sending request…", "Receiving data…", "Processing…", "Done"];

/** Parse clobTokenIds (token IDs) from market for CLOB websocket. Preserves full ERC1155 strings. */
function parseTokenIdsFromMarket(market) {
  let ids = market?.clobTokenIds ?? market?.clob_token_ids;
  if (typeof ids === "string") {
    try {
      ids = JSON.parse(ids);
    } catch {
      ids = ids.includes(",") ? ids.split(",").map((s) => s.trim()) : [ids];
    }
  }
  return Array.isArray(ids) ? ids.filter(Boolean).map((s) => String(s).trim()) : [];
}

/** Parse condition_id from market for display/selection. Preserves full string. */
function getConditionId(market) {
  const cid = market?.conditionId ?? market?.condition_id;
  return cid ? String(cid).trim() : "";
}

/** Parse comma-separated token/condition IDs from manual input. Preserves full strings. */
function parseManualIds(input) {
  if (!input || typeof input !== "string") return [];
  return input
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseOutcomes(market) {
  let outcomes = market?.outcomes;
  if (typeof outcomes === "string") {
    try {
      outcomes = JSON.parse(outcomes);
    } catch {
      outcomes = [];
    }
  }
  return Array.isArray(outcomes) ? outcomes.map((v) => String(v)) : [];
}

function parseTimeParts(timeString, fallbackHour = 0, fallbackMinute = 0, fallbackSecond = 0) {
  if (typeof timeString !== "string" || !timeString.trim()) {
    return [fallbackHour, fallbackMinute, fallbackSecond];
  }
  const [hRaw, mRaw, sRaw] = timeString.split(":");
  const h = Number.isFinite(Number(hRaw)) ? Number(hRaw) : fallbackHour;
  const m = Number.isFinite(Number(mRaw)) ? Number(mRaw) : fallbackMinute;
  const s = Number.isFinite(Number(sRaw)) ? Number(sRaw) : fallbackSecond;
  return [h, m, s];
}

/**
 * Polymarket CLOB docs: startTs/endTs are Unix seconds (UTC epoch). Those are not "in EST" — they are absolute
 * instants. We still build the *wall clock* the user means from calendar day + time in US Eastern (DST-aware)
 * so ranges align with how US markets are usually quoted.
 */
const POLYMARKET_HISTORY_TZ = "America/New_York";

/** Calendar Y-M-D from `date` + clock from `timeString`, interpreted in POLYMARKET_HISTORY_TZ → Unix seconds string. */
function calendarWallTimeToUnixSeconds(date, timeString, fallbackHour = 0, fallbackMinute = 0, fallbackSecond = 0) {
  if (!(date instanceof Date)) return "";
  const [hour, minute, second] = parseTimeParts(timeString, fallbackHour, fallbackMinute, fallbackSecond);
  const m = moment.tz(
    [date.getFullYear(), date.getMonth(), date.getDate(), hour, minute, second],
    POLYMARKET_HISTORY_TZ,
  );
  if (!m.isValid()) return "";
  return String(m.unix());
}

const Polymarket = ({ setConnectedData, requestSheetDestination, connectHomePullBridge = false }) => {
  const contextStateV2 = useMyStateV2();
  const setViewing = contextStateV2?.setViewing;
  const setPolymarketWsState = contextStateV2?.setPolymarketWsState;
  const liveStreamState = contextStateV2?.liveStreamState;
  const liveStreamActions = contextStateV2?.liveStreamActions;
  const activeSheetId = contextStateV2?.activeSheetId;
  const replaceCurrentSheetData = contextStateV2?.replaceCurrentSheetData;
  const addNewSheetAndActivate = contextStateV2?.addNewSheetAndActivate;
  const setSheetData = contextStateV2?.setSheetData;
  const setConnectDataLakePullState = contextStateV2?.setConnectDataLakePullState;
  const connectIntegrationPullTick = contextStateV2?.connectIntegrationPullTick ?? 0;
  const connectApiEndpointId = contextStateV2?.connectApiEndpointId ?? "";
  const connectApiColumnSelections = contextStateV2?.connectApiColumnSelections ?? {};
  const connectHomeActive =
    connectHomePullBridge &&
    contextStateV2?.viewing === "connectDataHome" &&
    contextStateV2?.connectWorkspace === "polymarket";

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [selectedAction, setSelectedAction] = useState(null);
  const [paramValues, setParamValues] = useState({});
  const [listOptions, setListOptions] = useState({}); // { paramKey: [{ value, label, marketData? }] }
  const [pullListLoading, setPullListLoading] = useState({});
  const [throttleRemaining, setThrottleRemaining] = useState(0);
  const [lastRequestAt, setLastRequestAt] = useState(0);
  const [progress, setProgress] = useState(0);
  const [stageIndex, setStageIndex] = useState(0);
  const [lastResultKeys, setLastResultKeys] = useState([]);
  const [wsConnecting, setWsConnecting] = useState(false);
  const [replaceOrNewSheetOpen, setReplaceOrNewSheetOpen] = useState(false);
  const [selectedPriceHistoryMarket, setSelectedPriceHistoryMarket] = useState("");
  const [selectedPriceHistoryAssetIds, setSelectedPriceHistoryAssetIds] = useState([]);
  const [priceHistoryDateRange, setPriceHistoryDateRange] = useState(undefined);
  const [priceHistoryStartTime, setPriceHistoryStartTime] = useState("00:00:00");
  const [priceHistoryEndTime, setPriceHistoryEndTime] = useState(() => format(new Date(), "HH:mm:ss"));

  const streamsBySheetId = liveStreamState?.streamsBySheetId || {};
  const wsConnected = activeSheetId && streamsBySheetId[activeSheetId]?.type === "polymarket" && streamsBySheetId[activeSheetId]?.isRunning;
  const hasDataOrStream = (contextStateV2?.connectedData?.length > 0) || Object.values(streamsBySheetId).some((s) => s?.isRunning);
  const hasLiveConnection = Object.values(streamsBySheetId).some((s) => s?.isRunning);
  const pendingWsConfigRef = useRef(null);
  const lastConnectPullTickRef = useRef(0);
  const contextRef = useRef(contextStateV2);
  contextRef.current = contextStateV2;

  // Market search (for wsPrice market_token_id)
  const [marketSearch, setMarketSearch] = useState("");

  // Countdown until next request allowed
  useEffect(() => {
    if (throttleRemaining <= 0) return;
    const t = setInterval(() => {
      setThrottleRemaining((r) => {
        const next = Math.max(0, r - 100);
        return next;
      });
    }, 100);
    return () => clearInterval(t);
  }, [throttleRemaining]);

  const buildQueryString = useCallback((query, values) => {
    const p = new URLSearchParams();
    p.set("query", query);
    const action = ENDPOINTS.find((e) => e.query === query);
    if (action?.params) {
      action.params.forEach((param) => {
        const v = values[param.key];
        if (v === undefined || v === "") {
          if (param.default !== undefined && param.default !== "") p.set(param.key, String(param.default));
          return;
        }
        p.set(param.key, String(v));
      });
    }
    const selected = values.selectedFields && typeof values.selectedFields === "object"
      ? Object.entries(values.selectedFields).filter(([, v]) => v).map(([k]) => k)
      : [];
    if (selected.length > 0) p.set("fields", selected.join(","));
    return p.toString();
  }, []);

  const fetchListForParam = useCallback(async (listQuery, listLabelKey, listValueKey, paramKey, listFilter) => {
    setPullListLoading((prev) => ({ ...prev, [paramKey]: true }));
    try {
      let url = `/api/integrations/polymarket?query=${listQuery}&limit=500`;
      if (listFilter && typeof listFilter === "object") {
        const sp = new URLSearchParams(listFilter);
        url += "&" + sp.toString();
      }
      const res = await fetch(url, {
        method: "GET",
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.message || "Failed to fetch list");
      let arr = Array.isArray(data) ? data : [data];
      if (paramKey === "market_token_id") {
        arr = arr.filter((m) => {
          if (m.closed === true || m.closed === "true") return false;
          const vol = m.volumeNum ?? m.volume ?? 0;
          const volNum = typeof vol === "number" ? vol : parseFloat(vol);
          if (volNum === 0 || Number.isNaN(volNum)) return false;
          return true;
        });
      }
      const options = arr.map((item) => {
        const condId = (item.conditionId ?? item.condition_id ?? "").toString().trim();
        const tokenIds = parseTokenIdsFromMarket(item);
        const requestedValue = listValueKey ? item?.[listValueKey] : undefined;
        const value = String(requestedValue ?? (condId || tokenIds[0] || item.id || "")).trim();
        const question = item[listLabelKey] ?? item.title ?? item.question ?? "";
        const slug = item.slug ? ` | slug: ${item.slug}` : "";
        const label = question + slug + (value ? ` (${value})` : "");
        const opt = { value, label };
        if (paramKey === "market_token_id" || paramKey === "market") opt.marketData = item;
        return opt;
      });
      setListOptions((prev) => ({ ...prev, [paramKey]: options }));
    } catch (e) {
      setError(e?.message || "Failed to load list");
    } finally {
      setPullListLoading((prev) => ({ ...prev, [paramKey]: false }));
    }
  }, []);

  const runRequest = useCallback(
    async (query, values) => {
      const ctx = contextRef.current;
      let destination;
      const pullStartMs =
        typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now();
      const endpointMeta = ENDPOINTS.find((e) => e.query === query);

      trackDataPullStart({
        integration: "polymarket",
        endpoint: query,
        sampleLabel: endpointMeta?.name || query,
      });

      if (connectHomeActive) {
        destination = resolveConnectHomeSheetDestination(ctx);
        if (!destination) return;
        setConnectDataLakePullState?.((prev) => ({
          ...prev,
          loading: true,
          error: null,
          label: "Pulling Polymarket data…",
          progress: Math.max(Number(prev.progress) || 0, 8),
        }));
      } else {
        destination = await requestSheetDestination?.();
        if (!destination) return;
      }
      if (throttleRemaining > 0) return;
      setError(null);
      setLoading(true);
      setProgress(0);
      setStageIndex(0);

      const qs = buildQueryString(query, values);

      setStageIndex(1);
      setProgress(25);
      let res;
      try {
        res = await fetch(`/api/integrations/polymarket?${qs}`, {
          method: "GET",
          headers: { "Content-Type": "application/json" },
        });
      } catch (e) {
        const msg = e?.message || "Request failed";
        trackDataPullError({
          message: msg,
          integration: "polymarket",
          source: "polymarket.runRequest",
          meta: { endpoint: query },
        });
        setError(msg);
        setLoading(false);
        setProgress(0);
        setStageIndex(0);
        return;
      }

      setStageIndex(2);
      setProgress(60);
      let data;
      try {
        data = await res.json();
      } catch (e) {
        setError("Invalid response");
        setLoading(false);
        setProgress(0);
        setStageIndex(0);
        return;
      }

      setStageIndex(3);
      setProgress(100);
      if (!res.ok) {
        const msg = data?.message || "Request failed";
        trackDataPullError({
          message: msg,
          integration: "polymarket",
          source: "polymarket.runRequest",
          meta: { endpoint: query },
        });
        setError(msg);
        setLoading(false);
        setStageIndex(0);
        return;
      }

      const arr = Array.isArray(data) ? data : [data];
      if (connectHomeActive) {
        applyConnectHomePullData(
          {
            ...ctx,
            setConnectedData,
            addNewSheetAndActivate,
            setSheetData,
          },
          arr,
        );
      } else {
        applySheetIntegrationDecision(destination, {
          incomingRows: arr,
          setConnectedData,
          addNewSheetAndActivate,
          setSheetData,
        });
      }
      if (!qs.includes("fields=") && arr.length > 0 && arr[0] && typeof arr[0] === "object") {
        setLastResultKeys(Object.keys(arr[0]));
      }
      setLastRequestAt(Date.now());
      setThrottleRemaining(COOLDOWN_MS);
      setLoading(false);
      setStageIndex(0);
      if (!connectHomeActive) {
        setSelectedAction(null);
        setParamValues({});
      }
      setConnectDataLakePullState?.((prev) => ({
        ...prev,
        loading: false,
        label: "",
        progress: 100,
        error: null,
      }));

      const elapsedMs =
        (typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now()) -
        pullStartMs;
      trackDataPullComplete({
        integration: "polymarket",
        endpoint: query,
        sampleLabel: endpointMeta?.name || query,
        rowCount: arr.length,
        elapsedMs,
      });
    },
    [
      addNewSheetAndActivate,
      buildQueryString,
      connectHomeActive,
      requestSheetDestination,
      setConnectedData,
      setConnectDataLakePullState,
      setSheetData,
      throttleRemaining,
    ]
  );

  useEffect(() => {
    if (!connectHomeActive || !connectIntegrationPullTick) return;
    if (lastConnectPullTickRef.current === connectIntegrationPullTick) return;
    lastConnectPullTickRef.current = connectIntegrationPullTick;

    const endpointId = String(connectApiEndpointId || "").trim();
    const isEventsCompose = endpointId === "getEvents";
    const isSeriesCompose = endpointId === POLYMARKET_SERIES_COMPOSE_ENDPOINT_ID;
    const isMarketsByEventsCompose = endpointId === POLYMARKET_MARKETS_BY_EVENTS_ENDPOINT_ID;
    const isMarketsCompose = endpointId === POLYMARKET_MARKETS_COMPOSE_ENDPOINT_ID;
    const isHoldersByMarketsCompose = endpointId === POLYMARKET_HOLDERS_BY_MARKETS_ENDPOINT_ID;
    const isOpenInterestCompose = endpointId === POLYMARKET_OPEN_INTEREST_COMPOSE_ENDPOINT_ID;
    const isLiveEventVolumeCompose = endpointId === POLYMARKET_LIVE_EVENT_VOLUME_ENDPOINT_ID;
    const isSamplingMarketsCompose = endpointId === POLYMARKET_SAMPLING_MARKETS_ENDPOINT_ID;
    const isOrderbooksCompose = endpointId === POLYMARKET_ORDERBOOKS_ENDPOINT_ID;
    const isMarketPricesCompose = endpointId === POLYMARKET_MARKET_PRICES_ENDPOINT_ID;
    const isMidpointPricesCompose = endpointId === POLYMARKET_MIDPOINT_PRICES_ENDPOINT_ID;
    const isSpreadsCompose = endpointId === POLYMARKET_SPREADS_ENDPOINT_ID;
    const isLastTradePricesCompose = endpointId === POLYMARKET_LAST_TRADE_PRICES_ENDPOINT_ID;
    const isPricesHistoryCompose = endpointId === POLYMARKET_PRICES_HISTORY_ENDPOINT_ID;
    const isPublicProfilesCompose = endpointId === POLYMARKET_PUBLIC_PROFILES_ENDPOINT_ID;
    const isCurrentPositionsCompose = endpointId === POLYMARKET_CURRENT_POSITIONS_ENDPOINT_ID;
    const isClosedPositionsCompose = endpointId === POLYMARKET_CLOSED_POSITIONS_ENDPOINT_ID;
    const isUserActivityCompose = endpointId === POLYMARKET_USER_ACTIVITY_ENDPOINT_ID;
    const isHolderPositionValueCompose =
      endpointId === POLYMARKET_HOLDER_POSITION_VALUE_ENDPOINT_ID;
    const isHolderTradesCompose = endpointId === POLYMARKET_HOLDER_TRADES_ENDPOINT_ID;
    const isHolderTradedMarketsCompose =
      endpointId === POLYMARKET_HOLDER_TRADED_MARKETS_ENDPOINT_ID;
    const isTraderLeaderboardCompose =
      endpointId === POLYMARKET_TRADER_LEADERBOARD_ENDPOINT_ID;
    const isEventsStyleCompose = isEventsCompose || isMarketsByEventsCompose;
    const isComposeEndpoint =
      isEventsStyleCompose ||
      isSeriesCompose ||
      isMarketsCompose ||
      isHoldersByMarketsCompose ||
      isOpenInterestCompose ||
      isLiveEventVolumeCompose ||
      isSamplingMarketsCompose ||
      isOrderbooksCompose ||
      isMarketPricesCompose ||
      isMidpointPricesCompose ||
      isSpreadsCompose ||
      isLastTradePricesCompose ||
      isPricesHistoryCompose ||
      isPublicProfilesCompose ||
      isCurrentPositionsCompose ||
      isClosedPositionsCompose ||
      isUserActivityCompose ||
      isHolderPositionValueCompose ||
      isHolderTradesCompose ||
      isHolderTradedMarketsCompose ||
      isTraderLeaderboardCompose;
    const endpoint = isEventsStyleCompose
      ? ENDPOINTS.find((e) => e.query === "listEvents")
      : isMarketsCompose
        ? ENDPOINTS.find((e) => e.query === "listMarkets")
        : isHoldersByMarketsCompose
          ? ENDPOINTS.find((e) => e.query === "getTopHolders")
          : isOpenInterestCompose
            ? ENDPOINTS.find((e) => e.query === "getOpenInterest")
            : isLiveEventVolumeCompose
              ? ENDPOINTS.find((e) => e.query === "getLiveVolume")
                : isSeriesCompose
                  ? {
                      query: POLYMARKET_SERIES_COMPOSE_ENDPOINT_ID,
                      name: "Series",
                      params: [],
                    }
              : isSamplingMarketsCompose
                ? { query: POLYMARKET_SAMPLING_MARKETS_ENDPOINT_ID, name: "Get all current tradable markets", params: [] }
                : isOrderbooksCompose
                  ? { query: POLYMARKET_ORDERBOOKS_ENDPOINT_ID, name: "Orderbook(s)", params: [] }
                  : isMarketPricesCompose
                    ? { query: POLYMARKET_MARKET_PRICES_ENDPOINT_ID, name: "Market Price", params: [] }
                    : isMidpointPricesCompose
                      ? { query: POLYMARKET_MIDPOINT_PRICES_ENDPOINT_ID, name: "Midpoint Prices", params: [] }
                      : isSpreadsCompose
                        ? { query: POLYMARKET_SPREADS_ENDPOINT_ID, name: "Spreads", params: [] }
                        : isLastTradePricesCompose
                          ? { query: POLYMARKET_LAST_TRADE_PRICES_ENDPOINT_ID, name: "Last Trade Prices", params: [] }
                          : isPricesHistoryCompose
                            ? {
                                query: POLYMARKET_PRICES_HISTORY_ENDPOINT_ID,
                                name: "Trade History",
                                params: [],
                              }
                            : isPublicProfilesCompose
                              ? {
                                  query: POLYMARKET_PUBLIC_PROFILES_ENDPOINT_ID,
                                  name: "Get public profile(s)",
                                  params: [],
                                }
                              : isCurrentPositionsCompose
                                ? {
                                    query: POLYMARKET_CURRENT_POSITIONS_ENDPOINT_ID,
                                    name: "Current Holder Positions",
                                    params: [],
                                  }
                                : isClosedPositionsCompose
                                  ? {
                                      query: POLYMARKET_CLOSED_POSITIONS_ENDPOINT_ID,
                                      name: "Holder's Closed Positions",
                                      params: [],
                                    }
                                  : isUserActivityCompose
                                    ? {
                                        query: POLYMARKET_USER_ACTIVITY_ENDPOINT_ID,
                                        name: "User Activity",
                                        params: [],
                                      }
                                    : isHolderPositionValueCompose
                                      ? {
                                          query: POLYMARKET_HOLDER_POSITION_VALUE_ENDPOINT_ID,
                                          name: "Total Value of Holder's Positions",
                                          params: [],
                                        }
                                      : isHolderTradesCompose
                                        ? {
                                            query: POLYMARKET_HOLDER_TRADES_ENDPOINT_ID,
                                            name: "Holder Trades",
                                            params: [],
                                          }
                                        : isHolderTradedMarketsCompose
                                          ? {
                                              query: POLYMARKET_HOLDER_TRADED_MARKETS_ENDPOINT_ID,
                                              name: "Total Markets Traded",
                                              params: [],
                                            }
                                          : isTraderLeaderboardCompose
                                            ? {
                                                query: POLYMARKET_TRADER_LEADERBOARD_ENDPOINT_ID,
                                                name: "Trader Leaderboard Rankings",
                                                params: [],
                                              }
        : ENDPOINTS.find((e) => e.query === endpointId);
    if (!endpoint && !isComposeEndpoint) {
      setConnectDataLakePullState?.((prev) => ({
        ...prev,
        loading: false,
        error: "Select an API endpoint first.",
      }));
      return;
    }
    const cols =
      connectApiColumnSelections[endpointId] ||
      (isEventsCompose ? connectApiColumnSelections.listEvents : null) ||
      (isMarketsCompose ? connectApiColumnSelections.listMarkets : null) ||
      (isHoldersByMarketsCompose ? connectApiColumnSelections.getTopHolders : null) ||
      (isOpenInterestCompose ? connectApiColumnSelections.getOpenInterest : null) ||
      (isLiveEventVolumeCompose ? connectApiColumnSelections.getLiveVolume : null) ||
      [];
    if (!cols.length) {
      setConnectDataLakePullState?.((prev) => ({
        ...prev,
        loading: false,
        error: "Select at least one column.",
      }));
      return;
    }
    if (!isComposeEndpoint) {
      for (const p of endpoint.params || []) {
        if (!p.required) continue;
        setConnectDataLakePullState?.((prev) => ({
          ...prev,
          loading: false,
          error: `"${endpoint.name}" needs ${p.label}. Use the integrations panel for required parameters, or pick a list endpoint.`,
        }));
        return;
      }
    }

    if (isHolderTradesCompose) {
      const compose = normalizePolymarketHolderTradesComposeState(
        contextStateV2?.providerValue?.connectPolymarketLiveHolderTradesCompose ||
          emptyPolymarketHolderTradesComposeState(),
      );
      setConnectDataLakePullState?.((prev) => ({
        ...prev,
        loading: true,
        error: null,
        label: "Pulling holder trades…",
        progress: Math.max(Number(prev.progress) || 0, 10),
      }));

      void (async () => {
        const pullStartMs =
          typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now();
        trackDataPullStart({
          integration: "polymarket",
          endpoint: POLYMARKET_HOLDER_TRADES_ENDPOINT_ID,
          sampleLabel: "Holder Trades",
        });
        try {
          const fetched = await fetchPolymarketHolderTradesRows(compose, {
            selectedColumns: cols,
          });
          const elapsedMs =
            (typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now()) -
            pullStartMs;
          const ctx = {
            ...contextStateV2,
            setConnectedData,
            addNewSheetAndActivate,
            setSheetData,
            setDataSheets: contextStateV2?.setDataSheets,
          };
          applyPolymarketHolderTradesRows(ctx, fetched.rows, {
            addresses: fetched.addresses,
            selectedColumns: cols,
            requestParams: fetched.requestParams,
            elapsedMs,
          });
          setLastRequestAt(Date.now());
          setThrottleRemaining(COOLDOWN_MS);
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            label: "",
            progress: 100,
            error: fetched.failures.length
              ? `${fetched.failures.length} holder request(s) failed; ${fetched.rows.length} trades loaded.`
              : null,
          }));
          trackDataPullComplete({
            integration: "polymarket",
            endpoint: POLYMARKET_HOLDER_TRADES_ENDPOINT_ID,
            sampleLabel: "Holder Trades",
            rowCount: fetched.rows.length,
            elapsedMs,
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Request failed";
          trackDataPullError({
            message,
            integration: "polymarket",
            source: "polymarket.getHolderTrades",
            meta: { endpoint: POLYMARKET_HOLDER_TRADES_ENDPOINT_ID },
          });
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            error: message,
            label: "",
            progress: 0,
          }));
        }
      })();
      return;
    }

    if (isHolderTradedMarketsCompose) {
      const compose = normalizePolymarketHolderTradedMarketsComposeState(
        contextStateV2?.providerValue?.connectPolymarketLiveHolderTradedMarketsCompose ||
          emptyPolymarketHolderTradedMarketsComposeState(),
      );
      setConnectDataLakePullState?.((prev) => ({
        ...prev,
        loading: true,
        error: null,
        label: "Pulling traded market totals…",
        progress: Math.max(Number(prev.progress) || 0, 10),
      }));

      void (async () => {
        const pullStartMs =
          typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now();
        trackDataPullStart({
          integration: "polymarket",
          endpoint: POLYMARKET_HOLDER_TRADED_MARKETS_ENDPOINT_ID,
          sampleLabel: "Total Markets Traded",
        });
        try {
          const fetched = await fetchPolymarketHolderTradedMarketsRows(compose, {
            selectedColumns: cols,
          });
          const elapsedMs =
            (typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now()) -
            pullStartMs;
          const ctx = {
            ...contextStateV2,
            setConnectedData,
            addNewSheetAndActivate,
            setSheetData,
            setDataSheets: contextStateV2?.setDataSheets,
          };
          applyPolymarketHolderTradedMarketsRows(ctx, fetched.rows, {
            addresses: fetched.addresses,
            selectedColumns: cols,
            requestParams: fetched.requestParams,
            elapsedMs,
          });
          setLastRequestAt(Date.now());
          setThrottleRemaining(COOLDOWN_MS);
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            label: "",
            progress: 100,
            error: fetched.failures.length
              ? `${fetched.failures.length} holder request(s) failed; ${fetched.rows.length} row(s) loaded.`
              : null,
          }));
          trackDataPullComplete({
            integration: "polymarket",
            endpoint: POLYMARKET_HOLDER_TRADED_MARKETS_ENDPOINT_ID,
            sampleLabel: "Total Markets Traded",
            rowCount: fetched.rows.length,
            elapsedMs,
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Request failed";
          trackDataPullError({
            message,
            integration: "polymarket",
            source: "polymarket.getHolderTradedMarkets",
            meta: { endpoint: POLYMARKET_HOLDER_TRADED_MARKETS_ENDPOINT_ID },
          });
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            error: message,
            label: "",
            progress: 0,
          }));
        }
      })();
      return;
    }

    if (isTraderLeaderboardCompose) {
      const compose = normalizePolymarketTraderLeaderboardComposeState(
        contextStateV2?.providerValue?.connectPolymarketLiveTraderLeaderboardCompose ||
          emptyPolymarketTraderLeaderboardComposeState(),
      );
      setConnectDataLakePullState?.((prev) => ({
        ...prev,
        loading: true,
        error: null,
        label: "Pulling trader leaderboard…",
        progress: Math.max(Number(prev.progress) || 0, 10),
      }));

      void (async () => {
        const pullStartMs =
          typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now();
        trackDataPullStart({
          integration: "polymarket",
          endpoint: POLYMARKET_TRADER_LEADERBOARD_ENDPOINT_ID,
          sampleLabel: "Trader Leaderboard Rankings",
        });
        try {
          const fetched = await fetchPolymarketTraderLeaderboardRows(compose, {
            selectedColumns: cols,
          });
          const elapsedMs =
            (typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now()) -
            pullStartMs;
          const ctx = {
            ...contextStateV2,
            setConnectedData,
            addNewSheetAndActivate,
            setSheetData,
            setDataSheets: contextStateV2?.setDataSheets,
          };
          applyPolymarketTraderLeaderboardRows(ctx, fetched.rows, {
            selectedColumns: cols,
            requestParams: fetched.requestParams,
            elapsedMs,
          });
          setLastRequestAt(Date.now());
          setThrottleRemaining(COOLDOWN_MS);
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            label: "",
            progress: 100,
            error: null,
          }));
          trackDataPullComplete({
            integration: "polymarket",
            endpoint: POLYMARKET_TRADER_LEADERBOARD_ENDPOINT_ID,
            sampleLabel: "Trader Leaderboard Rankings",
            rowCount: fetched.rows.length,
            elapsedMs,
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Request failed";
          trackDataPullError({
            message,
            integration: "polymarket",
            source: "polymarket.getTraderLeaderboard",
            meta: { endpoint: POLYMARKET_TRADER_LEADERBOARD_ENDPOINT_ID },
          });
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            error: message,
            label: "",
            progress: 0,
          }));
        }
      })();
      return;
    }

    if (isHolderPositionValueCompose) {
      const compose = normalizePolymarketHolderPositionValueComposeState(
        contextStateV2?.providerValue?.connectPolymarketLiveHolderPositionValueCompose ||
          emptyPolymarketHolderPositionValueComposeState(),
      );
      setConnectDataLakePullState?.((prev) => ({
        ...prev,
        loading: true,
        error: null,
        label: "Pulling holder position values…",
        progress: Math.max(Number(prev.progress) || 0, 10),
      }));

      void (async () => {
        const pullStartMs =
          typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now();
        trackDataPullStart({
          integration: "polymarket",
          endpoint: POLYMARKET_HOLDER_POSITION_VALUE_ENDPOINT_ID,
          sampleLabel: "Total Value of Holder's Positions",
        });
        try {
          const fetched = await fetchPolymarketHolderPositionValueRows(compose, {
            selectedColumns: cols,
          });
          const elapsedMs =
            (typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now()) -
            pullStartMs;
          const ctx = {
            ...contextStateV2,
            setConnectedData,
            addNewSheetAndActivate,
            setSheetData,
            setDataSheets: contextStateV2?.setDataSheets,
          };
          applyPolymarketHolderPositionValueRows(ctx, fetched.rows, {
            addresses: fetched.addresses,
            selectedColumns: cols,
            requestParams: fetched.requestParams,
            elapsedMs,
          });
          setLastRequestAt(Date.now());
          setThrottleRemaining(COOLDOWN_MS);
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            label: "",
            progress: 100,
            error: fetched.failures.length
              ? `${fetched.failures.length} holder request(s) failed; ${fetched.rows.length} values loaded.`
              : null,
          }));
          trackDataPullComplete({
            integration: "polymarket",
            endpoint: POLYMARKET_HOLDER_POSITION_VALUE_ENDPOINT_ID,
            sampleLabel: "Total Value of Holder's Positions",
            rowCount: fetched.rows.length,
            elapsedMs,
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Request failed";
          trackDataPullError({
            message,
            integration: "polymarket",
            source: "polymarket.getHolderPositionValue",
            meta: { endpoint: POLYMARKET_HOLDER_POSITION_VALUE_ENDPOINT_ID },
          });
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            error: message,
            label: "",
            progress: 0,
          }));
        }
      })();
      return;
    }

    if (isUserActivityCompose) {
      const compose = normalizePolymarketUserActivityComposeState(
        contextStateV2?.providerValue?.connectPolymarketLiveUserActivityCompose ||
          emptyPolymarketUserActivityComposeState(),
      );
      setConnectDataLakePullState?.((prev) => ({
        ...prev,
        loading: true,
        error: null,
        label: "Pulling user activity…",
        progress: Math.max(Number(prev.progress) || 0, 10),
      }));

      void (async () => {
        const pullStartMs =
          typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now();
        trackDataPullStart({
          integration: "polymarket",
          endpoint: POLYMARKET_USER_ACTIVITY_ENDPOINT_ID,
          sampleLabel: "User Activity",
        });
        try {
          const fetched = await fetchPolymarketUserActivityRows(compose, {
            selectedColumns: cols,
          });
          const elapsedMs =
            (typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now()) -
            pullStartMs;
          const ctx = {
            ...contextStateV2,
            setConnectedData,
            addNewSheetAndActivate,
            setSheetData,
            setDataSheets: contextStateV2?.setDataSheets,
          };
          applyPolymarketUserActivityRows(ctx, fetched.rows, {
            addresses: fetched.addresses,
            selectedColumns: cols,
            requestParams: fetched.requestParams,
            elapsedMs,
          });
          setLastRequestAt(Date.now());
          setThrottleRemaining(COOLDOWN_MS);
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            label: "",
            progress: 100,
            error: fetched.failures.length
              ? `${fetched.failures.length} user request(s) failed; ${fetched.rows.length} activities loaded.`
              : null,
          }));
          trackDataPullComplete({
            integration: "polymarket",
            endpoint: POLYMARKET_USER_ACTIVITY_ENDPOINT_ID,
            sampleLabel: "User Activity",
            rowCount: fetched.rows.length,
            elapsedMs,
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Request failed";
          trackDataPullError({
            message,
            integration: "polymarket",
            source: "polymarket.getUserActivity",
            meta: { endpoint: POLYMARKET_USER_ACTIVITY_ENDPOINT_ID },
          });
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            error: message,
            label: "",
            progress: 0,
          }));
        }
      })();
      return;
    }

    if (isClosedPositionsCompose) {
      const compose = normalizePolymarketClosedPositionsComposeState(
        contextStateV2?.providerValue?.connectPolymarketLiveClosedPositionsCompose ||
          emptyPolymarketClosedPositionsComposeState(),
      );
      setConnectDataLakePullState?.((prev) => ({
        ...prev,
        loading: true,
        error: null,
        label: "Pulling closed holder positions…",
        progress: Math.max(Number(prev.progress) || 0, 10),
      }));

      void (async () => {
        const pullStartMs =
          typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now();
        trackDataPullStart({
          integration: "polymarket",
          endpoint: POLYMARKET_CLOSED_POSITIONS_ENDPOINT_ID,
          sampleLabel: "Holder's Closed Positions",
        });
        try {
          const fetched = await fetchPolymarketClosedPositionsRows(compose, {
            selectedColumns: cols,
          });
          const elapsedMs =
            (typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now()) -
            pullStartMs;
          const ctx = {
            ...contextStateV2,
            setConnectedData,
            addNewSheetAndActivate,
            setSheetData,
            setDataSheets: contextStateV2?.setDataSheets,
          };
          applyPolymarketClosedPositionsRows(ctx, fetched.rows, {
            addresses: fetched.addresses,
            selectedColumns: cols,
            requestParams: fetched.requestParams,
            elapsedMs,
          });
          setLastRequestAt(Date.now());
          setThrottleRemaining(COOLDOWN_MS);
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            label: "",
            progress: 100,
            error: fetched.failures.length
              ? `${fetched.failures.length} holder request(s) failed; ${fetched.rows.length} closed positions loaded.`
              : null,
          }));
          trackDataPullComplete({
            integration: "polymarket",
            endpoint: POLYMARKET_CLOSED_POSITIONS_ENDPOINT_ID,
            sampleLabel: "Holder's Closed Positions",
            rowCount: fetched.rows.length,
            elapsedMs,
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Request failed";
          trackDataPullError({
            message,
            integration: "polymarket",
            source: "polymarket.getClosedPositions",
            meta: { endpoint: POLYMARKET_CLOSED_POSITIONS_ENDPOINT_ID },
          });
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            error: message,
            label: "",
            progress: 0,
          }));
        }
      })();
      return;
    }

    if (isCurrentPositionsCompose) {
      const compose = normalizePolymarketCurrentPositionsComposeState(
        contextStateV2?.providerValue?.connectPolymarketLiveCurrentPositionsCompose ||
          emptyPolymarketCurrentPositionsComposeState(),
      );
      setConnectDataLakePullState?.((prev) => ({
        ...prev,
        loading: true,
        error: null,
        label: "Pulling current holder positions…",
        progress: Math.max(Number(prev.progress) || 0, 10),
      }));

      void (async () => {
        const pullStartMs =
          typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now();
        trackDataPullStart({
          integration: "polymarket",
          endpoint: POLYMARKET_CURRENT_POSITIONS_ENDPOINT_ID,
          sampleLabel: "Current Holder Positions",
        });
        try {
          const fetched = await fetchPolymarketCurrentPositionsRows(compose, {
            selectedColumns: cols,
          });
          const elapsedMs =
            (typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now()) -
            pullStartMs;
          const ctx = {
            ...contextStateV2,
            setConnectedData,
            addNewSheetAndActivate,
            setSheetData,
            setDataSheets: contextStateV2?.setDataSheets,
          };
          applyPolymarketCurrentPositionsRows(ctx, fetched.rows, {
            addresses: fetched.addresses,
            selectedColumns: cols,
            requestParams: fetched.requestParams,
            elapsedMs,
          });
          setLastRequestAt(Date.now());
          setThrottleRemaining(COOLDOWN_MS);
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            label: "",
            progress: 100,
            error: fetched.failures.length
              ? `${fetched.failures.length} holder request(s) failed; ${fetched.rows.length} positions loaded.`
              : null,
          }));
          trackDataPullComplete({
            integration: "polymarket",
            endpoint: POLYMARKET_CURRENT_POSITIONS_ENDPOINT_ID,
            sampleLabel: "Current Holder Positions",
            rowCount: fetched.rows.length,
            elapsedMs,
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Request failed";
          trackDataPullError({
            message,
            integration: "polymarket",
            source: "polymarket.getCurrentPositions",
            meta: { endpoint: POLYMARKET_CURRENT_POSITIONS_ENDPOINT_ID },
          });
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            error: message,
            label: "",
            progress: 0,
          }));
        }
      })();
      return;
    }

    if (isPublicProfilesCompose) {
      const compose = normalizePolymarketPublicProfilesComposeState(
        contextStateV2?.connectPolymarketLivePublicProfilesCompose ||
          emptyPolymarketPublicProfilesComposeState(),
      );
      setConnectDataLakePullState?.((prev) => ({
        ...prev,
        loading: true,
        error: null,
        label: "Pulling public profiles…",
        progress: Math.max(Number(prev.progress) || 0, 10),
      }));

      void (async () => {
        const pullStartMs =
          typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now();
        trackDataPullStart({
          integration: "polymarket",
          endpoint: POLYMARKET_PUBLIC_PROFILES_ENDPOINT_ID,
          sampleLabel: "Get public profile(s)",
        });
        try {
          const fetched = await fetchPolymarketPublicProfilesRows(compose.addresses, {
            selectedColumns: cols,
          });
          const elapsedMs =
            (typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now()) -
            pullStartMs;
          const ctx = {
            ...contextStateV2,
            setConnectedData,
            addNewSheetAndActivate,
            setSheetData,
            setDataSheets: contextStateV2?.setDataSheets,
          };
          applyPolymarketPublicProfilesRows(ctx, fetched.rows, {
            endpointId: POLYMARKET_PUBLIC_PROFILES_ENDPOINT_ID,
            addresses: fetched.addresses,
            selectedColumns: cols,
            elapsedMs,
          });
          setLastRequestAt(Date.now());
          setThrottleRemaining(COOLDOWN_MS);
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            label: "",
            progress: 100,
            error: fetched.failures.length
              ? `${fetched.failures.length} profile request(s) failed; ${fetched.rows.length} loaded.`
              : null,
          }));
          trackDataPullComplete({
            integration: "polymarket",
            endpoint: POLYMARKET_PUBLIC_PROFILES_ENDPOINT_ID,
            sampleLabel: "Get public profile(s)",
            rowCount: fetched.rows.length,
            elapsedMs,
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Request failed";
          trackDataPullError({
            message,
            integration: "polymarket",
            source: "polymarket.getPublicProfiles",
            meta: { endpoint: POLYMARKET_PUBLIC_PROFILES_ENDPOINT_ID },
          });
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            error: message,
            label: "",
            progress: 0,
          }));
        }
      })();
      return;
    }

    if (isSamplingMarketsCompose) {
      const compose = normalizePolymarketSamplingMarketsComposeState(
        contextStateV2?.connectPolymarketLiveSamplingMarketsCompose ||
          emptyPolymarketSamplingMarketsComposeState(),
      );
      setConnectDataLakePullState?.((prev) => ({
        ...prev,
        loading: true,
        error: null,
        label: "Pulling currently tradable markets…",
        progress: Math.max(Number(prev.progress) || 0, 5),
      }));

      void (async () => {
        const pullStartMs =
          typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now();
        trackDataPullStart({
          integration: "polymarket",
          endpoint: POLYMARKET_SAMPLING_MARKETS_ENDPOINT_ID,
          sampleLabel: "Get all current tradable markets",
        });
        try {
          const ctx = {
            ...contextStateV2,
            setConnectedData,
            addNewSheetAndActivate,
            setSheetData,
            setDataSheets: contextStateV2?.setDataSheets,
            setActiveSheetId: contextStateV2?.setActiveSheetId,
          };
          const waterfall = createPolymarketSamplingMarketsWaterfallWriter(ctx);
          const fetched = await fetchPolymarketSamplingMarketsRows(compose, {
            selectedColumns: cols,
            onPageRows: (batch) => {
              waterfall.write(batch.rows);
              setConnectDataLakePullState?.((prev) => ({
                ...prev,
                loading: true,
                error: null,
                label: `Pulled ${batch.pulled.toLocaleString()} of ${batch.limit.toLocaleString()} tradable markets…`,
                progress: Math.max(
                  Number(prev.progress) || 0,
                  Math.min(95, Math.round(5 + (batch.pulled / Math.max(batch.limit, 1)) * 90)),
                ),
              }));
            },
          });
          if (!fetched.rows.length) {
            setConnectDataLakePullState?.((prev) => ({
              ...prev,
              loading: false,
              error: "No currently tradable markets were returned.",
              label: "",
              progress: 0,
            }));
            return;
          }
          setLastRequestAt(Date.now());
          setThrottleRemaining(COOLDOWN_MS);
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            label: "",
            progress: 100,
            error: null,
          }));
          const elapsedMs =
            (typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now()) -
            pullStartMs;
          trackDataPullComplete({
            integration: "polymarket",
            endpoint: POLYMARKET_SAMPLING_MARKETS_ENDPOINT_ID,
            sampleLabel: "Get all current tradable markets",
            rowCount: fetched.rows.length,
            elapsedMs,
          });
        } catch (e) {
          const msg = e instanceof Error ? e.message : "Request failed";
          trackDataPullError({
            message: msg,
            integration: "polymarket",
            source: "polymarket.getSamplingMarkets",
            meta: { endpoint: POLYMARKET_SAMPLING_MARKETS_ENDPOINT_ID },
          });
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            error: msg,
            label: "",
            progress: 0,
          }));
        }
      })();
      return;
    }

    if (isOrderbooksCompose) {
      const compose = normalizePolymarketOrderbooksComposeState(
        contextStateV2?.connectPolymarketLiveOrderbooksCompose ||
          emptyPolymarketOrderbooksComposeState(),
      );
      if (compose.mode !== "advanced") {
        setConnectDataLakePullState?.((prev) => ({
          ...prev,
          loading: false,
          error:
            "Switch to Advanced search to run an orderbooks pull, or select markets and press Go.",
        }));
        return;
      }
      setConnectDataLakePullState?.((prev) => ({
        ...prev,
        loading: true,
        error: null,
        label: "Discovering markets, then pulling orderbooks…",
        progress: Math.max(Number(prev.progress) || 0, 5),
      }));

      void (async () => {
        const pullStartMs =
          typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now();
        trackDataPullStart({
          integration: "polymarket",
          endpoint: POLYMARKET_ORDERBOOKS_ENDPOINT_ID,
          sampleLabel: "Orderbook(s)",
        });
        try {
          const ctx = {
            ...contextStateV2,
            setConnectedData,
            addNewSheetAndActivate,
            setSheetData,
            setDataSheets: contextStateV2?.setDataSheets,
            setActiveSheetId: contextStateV2?.setActiveSheetId,
          };
          const waterfall = createPolymarketOrderbooksWaterfallWriter(ctx, {
            sheetLayout: compose.sheetLayout,
          });
          const fetched = await fetchPolymarketOrderbooksRows(compose, {
            selectedColumns: cols,
            onMarketRows: (batch) => {
              waterfall.write(batch);
              const completed = batch.index + 1;
              setConnectDataLakePullState?.((prev) => ({
                ...prev,
                loading: true,
                error: null,
                label: `Pulled orderbooks for ${completed} of ${batch.total} markets…`,
                progress: Math.max(
                  Number(prev.progress) || 0,
                  Math.round(10 + (completed / Math.max(batch.total, 1)) * 85),
                ),
              }));
            },
          });
          if (!fetched.rows.length && !fetched.metadataRows.length) {
            setConnectDataLakePullState?.((prev) => ({
              ...prev,
              loading: false,
              error: "No orderbooks found for the selected markets.",
              progress: 0,
              label: "",
            }));
            return;
          }
          setLastRequestAt(Date.now());
          setThrottleRemaining(COOLDOWN_MS);
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            label: "",
            progress: 100,
            error: null,
          }));
          const elapsedMs =
            (typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now()) -
            pullStartMs;
          trackDataPullComplete({
            integration: "polymarket",
            endpoint: POLYMARKET_ORDERBOOKS_ENDPOINT_ID,
            sampleLabel: "Orderbook(s)",
            rowCount: fetched.rows.length,
            elapsedMs,
          });
        } catch (e) {
          const msg = e instanceof Error ? e.message : "Request failed";
          trackDataPullError({
            message: msg,
            integration: "polymarket",
            source: "polymarket.getOrderbooks",
            meta: { endpoint: POLYMARKET_ORDERBOOKS_ENDPOINT_ID },
          });
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            error: msg,
            label: "",
            progress: 0,
          }));
        }
      })();
      return;
    }

    if (isMarketPricesCompose) {
      const compose = normalizePolymarketMarketPricesComposeState(
        contextStateV2?.connectPolymarketLiveMarketPricesCompose ||
          emptyPolymarketMarketPricesComposeState(),
      );
      if (compose.mode !== "advanced") {
        setConnectDataLakePullState?.((prev) => ({
          ...prev,
          loading: false,
          error:
            "Switch to Advanced search to run a market price pull, or select markets and press Go.",
        }));
        return;
      }
      setConnectDataLakePullState?.((prev) => ({
        ...prev,
        loading: true,
        error: null,
        label: "Discovering markets, then pulling prices…",
        progress: Math.max(Number(prev.progress) || 0, 5),
      }));

      void (async () => {
        const pullStartMs =
          typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now();
        trackDataPullStart({
          integration: "polymarket",
          endpoint: POLYMARKET_MARKET_PRICES_ENDPOINT_ID,
          sampleLabel: "Market Price",
        });
        try {
          const fetched = await fetchPolymarketMarketPricesRows(compose, {
            selectedColumns: cols,
          });
          if (!fetched.rows.length) {
            throw new Error("No market prices found for the selected markets.");
          }
          const ctx = {
            ...contextStateV2,
            setConnectedData,
            addNewSheetAndActivate,
            setSheetData,
            setDataSheets: contextStateV2?.setDataSheets,
          };
          const elapsedMs =
            (typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now()) -
            pullStartMs;
          applyPolymarketMarketPricesRows(ctx, fetched.rows, {
            endpointId: POLYMARKET_MARKET_PRICES_ENDPOINT_ID,
            compose,
            marketRefs: fetched.refs || compose.marketRefs,
            selectedColumns: cols,
            tokenIds: fetched.tokenIds,
            elapsedMs,
          });
          setLastRequestAt(Date.now());
          setThrottleRemaining(COOLDOWN_MS);
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            label: "",
            progress: 100,
            error: null,
          }));
          trackDataPullComplete({
            integration: "polymarket",
            endpoint: POLYMARKET_MARKET_PRICES_ENDPOINT_ID,
            sampleLabel: "Market Price",
            rowCount: fetched.rows.length,
            elapsedMs,
          });
        } catch (e) {
          const msg = e instanceof Error ? e.message : "Request failed";
          trackDataPullError({
            message: msg,
            integration: "polymarket",
            source: "polymarket.getMarketPrices",
            meta: { endpoint: POLYMARKET_MARKET_PRICES_ENDPOINT_ID },
          });
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            error: msg,
            label: "",
            progress: 0,
          }));
        }
      })();
      return;
    }

    if (isMidpointPricesCompose) {
      const compose = normalizePolymarketMidpointPricesComposeState(
        contextStateV2?.connectPolymarketLiveMidpointPricesCompose ||
          emptyPolymarketMidpointPricesComposeState(),
      );
      if (compose.mode !== "advanced") {
        setConnectDataLakePullState?.((prev) => ({
          ...prev,
          loading: false,
          error:
            "Switch to Advanced search to run a midpoint prices pull, or select markets and press Go.",
        }));
        return;
      }
      setConnectDataLakePullState?.((prev) => ({
        ...prev,
        loading: true,
        error: null,
        label: "Discovering markets, then pulling midpoint prices…",
        progress: Math.max(Number(prev.progress) || 0, 5),
      }));

      void (async () => {
        const pullStartMs =
          typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now();
        trackDataPullStart({
          integration: "polymarket",
          endpoint: POLYMARKET_MIDPOINT_PRICES_ENDPOINT_ID,
          sampleLabel: "Midpoint Prices",
        });
        try {
          const fetched = await fetchPolymarketMidpointPricesRows(compose, {
            selectedColumns: cols,
          });
          if (!fetched.rows.length) {
            throw new Error("No midpoint prices found for the selected markets.");
          }
          const ctx = {
            ...contextStateV2,
            setConnectedData,
            addNewSheetAndActivate,
            setSheetData,
            setDataSheets: contextStateV2?.setDataSheets,
          };
          const elapsedMs =
            (typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now()) -
            pullStartMs;
          applyPolymarketMarketPricesRows(ctx, fetched.rows, {
            endpointId: POLYMARKET_MIDPOINT_PRICES_ENDPOINT_ID,
            compose,
            marketRefs: fetched.refs || compose.marketRefs,
            selectedColumns: cols,
            tokenIds: fetched.tokenIds,
            elapsedMs,
          });
          setLastRequestAt(Date.now());
          setThrottleRemaining(COOLDOWN_MS);
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            label: "",
            progress: 100,
            error: null,
          }));
          trackDataPullComplete({
            integration: "polymarket",
            endpoint: POLYMARKET_MIDPOINT_PRICES_ENDPOINT_ID,
            sampleLabel: "Midpoint Prices",
            rowCount: fetched.rows.length,
            elapsedMs,
          });
        } catch (e) {
          const msg = e instanceof Error ? e.message : "Request failed";
          trackDataPullError({
            message: msg,
            integration: "polymarket",
            source: "polymarket.getMidpointPrices",
            meta: { endpoint: POLYMARKET_MIDPOINT_PRICES_ENDPOINT_ID },
          });
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            error: msg,
            label: "",
            progress: 0,
          }));
        }
      })();
      return;
    }

    if (isSpreadsCompose) {
      const compose = normalizePolymarketSpreadsComposeState(
        contextStateV2?.connectPolymarketLiveSpreadsCompose ||
          emptyPolymarketSpreadsComposeState(),
      );
      if (compose.mode !== "advanced") {
        setConnectDataLakePullState?.((prev) => ({
          ...prev,
          loading: false,
          error:
            "Switch to Advanced search to run a spreads pull, or select markets and press Go.",
        }));
        return;
      }
      setConnectDataLakePullState?.((prev) => ({
        ...prev,
        loading: true,
        error: null,
        label: "Discovering markets, then pulling spreads…",
        progress: Math.max(Number(prev.progress) || 0, 5),
      }));

      void (async () => {
        const pullStartMs =
          typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now();
        trackDataPullStart({
          integration: "polymarket",
          endpoint: POLYMARKET_SPREADS_ENDPOINT_ID,
          sampleLabel: "Spreads",
        });
        try {
          const fetched = await fetchPolymarketSpreadsRows(compose, {
            selectedColumns: cols,
          });
          if (!fetched.rows.length) {
            throw new Error("No spreads found for the selected markets.");
          }
          const ctx = {
            ...contextStateV2,
            setConnectedData,
            addNewSheetAndActivate,
            setSheetData,
            setDataSheets: contextStateV2?.setDataSheets,
          };
          const elapsedMs =
            (typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now()) -
            pullStartMs;
          applyPolymarketMarketPricesRows(ctx, fetched.rows, {
            endpointId: POLYMARKET_SPREADS_ENDPOINT_ID,
            compose,
            marketRefs: fetched.refs || compose.marketRefs,
            selectedColumns: cols,
            tokenIds: fetched.tokenIds,
            elapsedMs,
          });
          setLastRequestAt(Date.now());
          setThrottleRemaining(COOLDOWN_MS);
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            label: "",
            progress: 100,
            error: null,
          }));
          trackDataPullComplete({
            integration: "polymarket",
            endpoint: POLYMARKET_SPREADS_ENDPOINT_ID,
            sampleLabel: "Spreads",
            rowCount: fetched.rows.length,
            elapsedMs,
          });
        } catch (e) {
          const msg = e instanceof Error ? e.message : "Request failed";
          trackDataPullError({
            message: msg,
            integration: "polymarket",
            source: "polymarket.getSpreads",
            meta: { endpoint: POLYMARKET_SPREADS_ENDPOINT_ID },
          });
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            error: msg,
            label: "",
            progress: 0,
          }));
        }
      })();
      return;
    }

    if (isLastTradePricesCompose) {
      const compose = normalizePolymarketLastTradePricesComposeState(
        contextStateV2?.connectPolymarketLiveLastTradePricesCompose ||
          emptyPolymarketLastTradePricesComposeState(),
      );
      if (compose.mode !== "advanced") {
        setConnectDataLakePullState?.((prev) => ({
          ...prev,
          loading: false,
          error:
            "Switch to Advanced search to run a last trade prices pull, or select markets and press Go.",
        }));
        return;
      }
      setConnectDataLakePullState?.((prev) => ({
        ...prev,
        loading: true,
        error: null,
        label: "Discovering markets, then pulling last trade prices…",
        progress: Math.max(Number(prev.progress) || 0, 5),
      }));

      void (async () => {
        const pullStartMs =
          typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now();
        trackDataPullStart({
          integration: "polymarket",
          endpoint: POLYMARKET_LAST_TRADE_PRICES_ENDPOINT_ID,
          sampleLabel: "Last Trade Prices",
        });
        try {
          const fetched = await fetchPolymarketLastTradePricesRows(compose, {
            selectedColumns: cols,
          });
          if (!fetched.rows.length) {
            throw new Error("No last trade prices found for the selected markets.");
          }
          const ctx = {
            ...contextStateV2,
            setConnectedData,
            addNewSheetAndActivate,
            setSheetData,
            setDataSheets: contextStateV2?.setDataSheets,
          };
          const elapsedMs =
            (typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now()) -
            pullStartMs;
          applyPolymarketMarketPricesRows(ctx, fetched.rows, {
            endpointId: POLYMARKET_LAST_TRADE_PRICES_ENDPOINT_ID,
            compose,
            marketRefs: fetched.refs || compose.marketRefs,
            selectedColumns: cols,
            tokenIds: fetched.tokenIds,
            elapsedMs,
          });
          setLastRequestAt(Date.now());
          setThrottleRemaining(COOLDOWN_MS);
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            label: "",
            progress: 100,
            error: null,
          }));
          trackDataPullComplete({
            integration: "polymarket",
            endpoint: POLYMARKET_LAST_TRADE_PRICES_ENDPOINT_ID,
            sampleLabel: "Last Trade Prices",
            rowCount: fetched.rows.length,
            elapsedMs,
          });
        } catch (e) {
          const msg = e instanceof Error ? e.message : "Request failed";
          trackDataPullError({
            message: msg,
            integration: "polymarket",
            source: "polymarket.getLastTradePrices",
            meta: { endpoint: POLYMARKET_LAST_TRADE_PRICES_ENDPOINT_ID },
          });
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            error: msg,
            label: "",
            progress: 0,
          }));
        }
      })();
      return;
    }

    if (isPricesHistoryCompose) {
      const compose = normalizePolymarketPricesHistoryComposeState(
        contextStateV2?.connectPolymarketLivePricesHistoryCompose ||
          emptyPolymarketPricesHistoryComposeState(),
      );
      if (compose.mode !== "advanced") {
        setConnectDataLakePullState?.((prev) => ({
          ...prev,
          loading: false,
          error:
            "Switch to Advanced search to run a price history pull, or select markets and press Go.",
        }));
        return;
      }
      setConnectDataLakePullState?.((prev) => ({
        ...prev,
        loading: true,
        error: null,
        label: "Discovering markets, then pulling price history…",
        progress: Math.max(Number(prev.progress) || 0, 5),
      }));

      void (async () => {
        const pullStartMs =
          typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now();
        trackDataPullStart({
          integration: "polymarket",
          endpoint: POLYMARKET_PRICES_HISTORY_ENDPOINT_ID,
          sampleLabel: "Trade History",
        });
        try {
          const ctx = {
            ...contextStateV2,
            setConnectedData,
            addNewSheetAndActivate,
            setSheetData,
            setDataSheets: contextStateV2?.setDataSheets,
            setActiveSheetId: contextStateV2?.setActiveSheetId,
          };
          const requestMeta = {
            endpointId: POLYMARKET_PRICES_HISTORY_ENDPOINT_ID,
            mode: "advanced",
            marketsFilters: compose.marketsFilters,
            selectedColumns: cols,
            outcomeSelection: compose.outcomeSelection,
            separateSheetPerOutcome: compose.separateSheetPerOutcome,
            startTs: compose.windowMode === "date_range" ? compose.startTs : "",
            endTs: compose.windowMode === "date_range" ? compose.endTs : "",
            interval: compose.windowMode === "interval" ? compose.interval : "",
            fidelity: compose.fidelity,
          };
          const waterfall = createPolymarketPricesHistoryWaterfallWriter(ctx, {
            sheetLayout: compose.sheetLayout,
            requestMeta,
          });
          const fetched = await fetchPolymarketPricesHistoryRows(compose, {
            selectedColumns: cols,
            onMarketRows: (batch) => {
              waterfall.write(batch);
              const completed = batch.index + 1;
              setConnectDataLakePullState?.((prev) => ({
                ...prev,
                loading: true,
                error: null,
                label: `Pulled price history for ${completed} of ${batch.total} markets…`,
                progress: Math.max(
                  Number(prev.progress) || 0,
                  Math.round(10 + (completed / Math.max(batch.total, 1)) * 85),
                ),
              }));
            },
          });
          if (!fetched.byMarket.length) {
            setConnectDataLakePullState?.((prev) => ({
              ...prev,
              loading: false,
              error: "No price history found for the selected markets.",
              progress: 0,
              label: "",
            }));
            return;
          }
          const elapsedMs =
            (typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now()) -
            pullStartMs;
          for (const sheetId of waterfall.getCreatedSheetIds()) {
            attachPolymarketLiveRequestMetadata(ctx, {
              ...requestMeta,
              sheetId,
              tokenIds: fetched.tokenIds,
              marketRefs: fetched.refs,
              elapsedMs,
            });
          }
          setLastRequestAt(Date.now());
          setThrottleRemaining(COOLDOWN_MS);
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            label: "",
            progress: 100,
            error: null,
          }));
          trackDataPullComplete({
            integration: "polymarket",
            endpoint: POLYMARKET_PRICES_HISTORY_ENDPOINT_ID,
            sampleLabel: "Trade History",
            rowCount: fetched.rows.length,
            elapsedMs,
          });
        } catch (e) {
          const msg = e instanceof Error ? e.message : "Request failed";
          trackDataPullError({
            message: msg,
            integration: "polymarket",
            source: "polymarket.getBatchPricesHistory",
            meta: { endpoint: POLYMARKET_PRICES_HISTORY_ENDPOINT_ID },
          });
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            error: msg,
            label: "",
            progress: 0,
          }));
        }
      })();
      return;
    }

    if (isSeriesCompose) {
      const compose = normalizePolymarketSeriesComposeState(
        contextStateV2?.connectPolymarketLiveSeriesCompose ||
          emptyPolymarketSeriesComposeState(),
      );
      if (compose.mode === "lookup" && !compose.seriesId) {
        setConnectDataLakePullState?.((prev) => ({
          ...prev,
          loading: false,
          error: "Enter a series ID to run a series lookup.",
        }));
        return;
      }
      setConnectDataLakePullState?.((prev) => ({
        ...prev,
        loading: true,
        error: null,
        label: compose.mode === "lookup" ? "Pulling series…" : "Finding series…",
        progress: Math.max(Number(prev.progress) || 0, 5),
      }));
      void (async () => {
        const pullStartMs =
          typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now();
        trackDataPullStart({
          integration: "polymarket",
          endpoint: POLYMARKET_SERIES_COMPOSE_ENDPOINT_ID,
          sampleLabel: "Series",
        });
        try {
          const params = new URLSearchParams({
            query: compose.mode === "lookup" ? "getSeries" : "listSeries",
          });
          if (compose.mode === "lookup") {
            params.set("id", compose.seriesId);
            if (compose.includeChat === true) params.set("include_chat", "true");
            else if (compose.includeChat === false) params.set("include_chat", "false");
          } else {
            const values = buildPolymarketSeriesListQueryValues(compose);
            for (const [key, value] of Object.entries(values)) {
              if (value === undefined || value === null || value === "") continue;
              params.set(key, String(value));
            }
          }
          const res = await fetch(`/api/integrations/polymarket?${params.toString()}`, {
            method: "GET",
            headers: { Accept: "application/json", "Content-Type": "application/json" },
            credentials: "same-origin",
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            throw new Error(typeof data?.message === "string" ? data.message : "Request failed");
          }
          const ctx = {
            ...contextStateV2,
            setConnectedData,
            addNewSheetAndActivate,
            setSheetData,
            setDataSheets: contextStateV2?.setDataSheets,
            setActiveSheetId: contextStateV2?.setActiveSheetId,
          };
          const rowCount =
            compose.mode === "lookup"
              ? applyPolymarketSeriesLookupPayload(ctx, data, {
                  sheetLayout: compose.sheetLayout,
                  selectedColumns: cols,
                })
              : applyPolymarketSeriesListPayload(ctx, data, {
                  selectedColumns: cols,
                });
          if (!rowCount) {
            setConnectDataLakePullState?.((prev) => ({
              ...prev,
              loading: false,
              error: compose.mode === "lookup" ? "Series not found." : "No series matched your filters.",
              progress: 0,
              label: "",
            }));
            return;
          }
          setLastRequestAt(Date.now());
          setThrottleRemaining(COOLDOWN_MS);
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            label: "",
            progress: 100,
            error: null,
          }));
          const elapsedMs =
            (typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now()) -
            pullStartMs;
          trackDataPullComplete({
            integration: "polymarket",
            endpoint: POLYMARKET_SERIES_COMPOSE_ENDPOINT_ID,
            sampleLabel: "Series",
            rowCount,
            elapsedMs,
          });
        } catch (e) {
          const msg = e instanceof Error ? e.message : "Request failed";
          trackDataPullError({
            message: msg,
            integration: "polymarket",
            source: "polymarket.seriesCompose",
            meta: { endpoint: POLYMARKET_SERIES_COMPOSE_ENDPOINT_ID },
          });
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            error: msg,
            label: "",
            progress: 0,
          }));
        }
      })();
      return;
    }

    if (isMarketsByEventsCompose) {
      const compose = normalizePolymarketMarketsByEventsComposeState(
        contextStateV2?.connectPolymarketLiveMarketsByEventsCompose ||
          emptyPolymarketMarketsByEventsComposeState(),
      );
      if (compose.mode !== "advanced") {
        setConnectDataLakePullState?.((prev) => ({
          ...prev,
          loading: false,
          error: "Switch to Advanced search to run a markets-by-event pull, or select a search result.",
        }));
        return;
      }
      const values = buildPolymarketEventsListQueryValues(compose);
      setConnectDataLakePullState?.((prev) => ({
        ...prev,
        loading: true,
        error: null,
        label: "Pulling markets from events…",
        progress: Math.max(Number(prev.progress) || 0, 5),
      }));

      void (async () => {
        const pullStartMs =
          typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now();
        trackDataPullStart({
          integration: "polymarket",
          endpoint: POLYMARKET_MARKETS_BY_EVENTS_ENDPOINT_ID,
          sampleLabel: "Get markets by event(s)",
        });
        try {
          const params = new URLSearchParams({ query: "listEvents", skipFlatten: "1" });
          for (const [k, v] of Object.entries(values)) {
            if (v === undefined || v === null || v === "") continue;
            params.set(k, String(v));
          }
          // Need nested markets intact — skipFlatten keeps the Gamma event.markets array.
          const res = await fetch(`/api/integrations/polymarket?${params.toString()}`, {
            method: "GET",
            headers: { Accept: "application/json", "Content-Type": "application/json" },
            credentials: "same-origin",
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            throw new Error(typeof data?.message === "string" ? data.message : "Request failed");
          }
          const events = Array.isArray(data) ? data : data != null ? [data] : [];
          const ctx = {
            ...contextStateV2,
            setConnectedData,
            addNewSheetAndActivate,
            setSheetData,
            setDataSheets: contextStateV2?.setDataSheets,
            setActiveSheetId: contextStateV2?.setActiveSheetId,
          };
          const rowCount = applyPolymarketMarketsByEventsFromEventsPayload(ctx, events, {
            sheetLayout: compose.sheetLayout,
            selectedColumns: cols,
          });
          if (!rowCount) {
            setConnectDataLakePullState?.((prev) => ({
              ...prev,
              loading: false,
              error: "No markets found on the matched events.",
              progress: 0,
              label: "",
            }));
            return;
          }
          setLastRequestAt(Date.now());
          setThrottleRemaining(COOLDOWN_MS);
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            label: "",
            progress: 100,
            error: null,
          }));
          const elapsedMs =
            (typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now()) -
            pullStartMs;
          trackDataPullComplete({
            integration: "polymarket",
            endpoint: POLYMARKET_MARKETS_BY_EVENTS_ENDPOINT_ID,
            sampleLabel: "Get markets by event(s)",
            rowCount,
            elapsedMs,
          });
        } catch (e) {
          const msg = e instanceof Error ? e.message : "Request failed";
          trackDataPullError({
            message: msg,
            integration: "polymarket",
            source: "polymarket.getMarketsByEvents",
            meta: { endpoint: POLYMARKET_MARKETS_BY_EVENTS_ENDPOINT_ID },
          });
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            error: msg,
            label: "",
            progress: 0,
          }));
        }
      })();
      return;
    }

    if (isHoldersByMarketsCompose) {
      const compose = normalizePolymarketHoldersByMarketsComposeState(
        contextStateV2?.connectPolymarketLiveHoldersByMarketsCompose ||
          emptyPolymarketHoldersByMarketsComposeState(),
      );
      if (compose.mode !== "advanced") {
        setConnectDataLakePullState?.((prev) => ({
          ...prev,
          loading: false,
          error: "Switch to Advanced search to run a holders pull, or select markets and press Go.",
        }));
        return;
      }
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: true,
            error: null,
            label: "Discovering markets, then pulling holders…",
            progress: Math.max(Number(prev.progress) || 0, 5),
          }));

      void (async () => {
        const pullStartMs =
          typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now();
        trackDataPullStart({
          integration: "polymarket",
          endpoint: POLYMARKET_HOLDERS_BY_MARKETS_ENDPOINT_ID,
          sampleLabel: "Get holders by market(s)",
        });
        try {
          const ctx = {
            ...contextStateV2,
            setConnectedData,
            addNewSheetAndActivate,
            setSheetData,
            setDataSheets: contextStateV2?.setDataSheets,
            setActiveSheetId: contextStateV2?.setActiveSheetId,
          };
          const waterfall = createPolymarketHoldersWaterfallWriter(ctx, {
            sheetLayout: compose.sheetLayout,
          });
          const fetched = await fetchPolymarketHoldersByMarketsRows(compose, {
            selectedColumns: cols,
            onMarketRows: (batch) => {
              waterfall.write(batch);
              const completed = batch.index + 1;
              setConnectDataLakePullState?.((prev) => ({
                ...prev,
                loading: true,
                error: null,
                label: `Pulled holders for ${completed} of ${batch.total} markets…`,
                progress: Math.max(
                  Number(prev.progress) || 0,
                  Math.round(10 + (completed / Math.max(batch.total, 1)) * 85),
                ),
              }));
            },
          });
          if (!fetched.rows.length) {
            setConnectDataLakePullState?.((prev) => ({
              ...prev,
              loading: false,
              error: "No holders found for the selected markets.",
              progress: 0,
              label: "",
            }));
            return;
          }
          setLastRequestAt(Date.now());
          setThrottleRemaining(COOLDOWN_MS);
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            label: "",
            progress: 100,
            error: null,
          }));
          const elapsedMs =
            (typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now()) -
            pullStartMs;
          trackDataPullComplete({
            integration: "polymarket",
            endpoint: POLYMARKET_HOLDERS_BY_MARKETS_ENDPOINT_ID,
            sampleLabel: "Get holders by market(s)",
            rowCount: fetched.rows.length,
            elapsedMs,
          });
        } catch (e) {
          const msg = e instanceof Error ? e.message : "Request failed";
          trackDataPullError({
            message: msg,
            integration: "polymarket",
            source: "polymarket.getHoldersByMarkets",
            meta: { endpoint: POLYMARKET_HOLDERS_BY_MARKETS_ENDPOINT_ID },
          });
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            error: msg,
            label: "",
            progress: 0,
          }));
        }
      })();
      return;
    }

    if (isLiveEventVolumeCompose) {
      const compose = normalizePolymarketLiveEventVolumeComposeState(
        contextStateV2?.connectPolymarketLiveEventVolumeCompose ||
          emptyPolymarketLiveEventVolumeComposeState(),
      );
      if (compose.mode !== "advanced") {
        setConnectDataLakePullState?.((prev) => ({
          ...prev,
          loading: false,
          error:
            "Switch to Advanced search to run a live-volume pull, or select events and press Go.",
        }));
        return;
      }
      setConnectDataLakePullState?.((prev) => ({
        ...prev,
        loading: true,
        error: null,
        label: "Discovering events, then pulling live volume…",
        progress: Math.max(Number(prev.progress) || 0, 5),
      }));

      void (async () => {
        const pullStartMs =
          typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now();
        trackDataPullStart({
          integration: "polymarket",
          endpoint: POLYMARKET_LIVE_EVENT_VOLUME_ENDPOINT_ID,
          sampleLabel: "Get live volume for event",
        });
        try {
          const ctx = {
            ...contextStateV2,
            setConnectedData,
            addNewSheetAndActivate,
            setSheetData,
            setDataSheets: contextStateV2?.setDataSheets,
            setActiveSheetId: contextStateV2?.setActiveSheetId,
          };
          const waterfall = createPolymarketLiveEventVolumeWaterfallWriter(ctx, {
            sheetLayout: compose.sheetLayout,
          });
          const fetched = await fetchPolymarketLiveEventVolumeRows(compose, {
            selectedColumns: cols,
            onEventRows: (batch) => {
              waterfall.write(batch);
              const completed = batch.index + 1;
              setConnectDataLakePullState?.((prev) => ({
                ...prev,
                loading: true,
                error: null,
                label: `Pulled live volume for ${completed} of ${batch.total} events…`,
                progress: Math.max(
                  Number(prev.progress) || 0,
                  Math.round(10 + (completed / Math.max(batch.total, 1)) * 85),
                ),
              }));
            },
          });
          if (!fetched.rows.length && !fetched.metadataRows.length) {
            setConnectDataLakePullState?.((prev) => ({
              ...prev,
              loading: false,
              error: "No live volume found for the selected events.",
              progress: 0,
              label: "",
            }));
            return;
          }
          setLastRequestAt(Date.now());
          setThrottleRemaining(COOLDOWN_MS);
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            label: "",
            progress: 100,
            error: null,
          }));
          const elapsedMs =
            (typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now()) -
            pullStartMs;
          trackDataPullComplete({
            integration: "polymarket",
            endpoint: POLYMARKET_LIVE_EVENT_VOLUME_ENDPOINT_ID,
            sampleLabel: "Get live volume for event",
            rowCount: fetched.rows.length,
            elapsedMs,
          });
        } catch (e) {
          const msg = e instanceof Error ? e.message : "Request failed";
          trackDataPullError({
            message: msg,
            integration: "polymarket",
            source: "polymarket.getLiveVolumeForEvent",
            meta: { endpoint: POLYMARKET_LIVE_EVENT_VOLUME_ENDPOINT_ID },
          });
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            error: msg,
            label: "",
            progress: 0,
          }));
        }
      })();
      return;
    }

    if (isOpenInterestCompose) {
      const compose = normalizePolymarketOpenInterestComposeState(
        contextStateV2?.connectPolymarketLiveOpenInterestCompose ||
          emptyPolymarketOpenInterestComposeState(),
      );
      if (compose.mode !== "advanced") {
        setConnectDataLakePullState?.((prev) => ({
          ...prev,
          loading: false,
          error:
            "Switch to Advanced search to run an open-interest pull, or select markets and press Go.",
        }));
        return;
      }
      setConnectDataLakePullState?.((prev) => ({
        ...prev,
        loading: true,
        error: null,
        label: "Pulling open interest…",
        progress: Math.max(Number(prev.progress) || 0, 5),
      }));

      void (async () => {
        const pullStartMs =
          typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now();
        trackDataPullStart({
          integration: "polymarket",
          endpoint: POLYMARKET_OPEN_INTEREST_COMPOSE_ENDPOINT_ID,
          sampleLabel: "Get Open Interest",
        });
        try {
          const { rows } = await fetchPolymarketOpenInterestRows(compose, {
            selectedColumns: cols,
            allowEmptyMarkets: true,
          });
          if (!rows.length) {
            setConnectDataLakePullState?.((prev) => ({
              ...prev,
              loading: false,
              error: "No open interest rows returned.",
              progress: 0,
              label: "",
            }));
            return;
          }
          const ctx = {
            ...contextStateV2,
            setConnectedData,
            addNewSheetAndActivate,
            setSheetData,
            setDataSheets: contextStateV2?.setDataSheets,
            setActiveSheetId: contextStateV2?.setActiveSheetId,
          };
          applyPolymarketOpenInterestRows(ctx, rows);
          setLastRequestAt(Date.now());
          setThrottleRemaining(COOLDOWN_MS);
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            label: "",
            progress: 100,
            error: null,
          }));
          const elapsedMs =
            (typeof performance !== "undefined" && performance?.now ? performance.now() : Date.now()) -
            pullStartMs;
          trackDataPullComplete({
            integration: "polymarket",
            endpoint: POLYMARKET_OPEN_INTEREST_COMPOSE_ENDPOINT_ID,
            sampleLabel: "Get Open Interest",
            rowCount: rows.length,
            elapsedMs,
          });
        } catch (e) {
          const msg = e instanceof Error ? e.message : "Request failed";
          trackDataPullError({
            message: msg,
            integration: "polymarket",
            source: "polymarket.getOpenInterestCompose",
            meta: { endpoint: POLYMARKET_OPEN_INTEREST_COMPOSE_ENDPOINT_ID },
          });
          setConnectDataLakePullState?.((prev) => ({
            ...prev,
            loading: false,
            error: msg,
            label: "",
            progress: 0,
          }));
        }
      })();
      return;
    }

    const selectedFields = Object.fromEntries(cols.map((c) => [c, true]));
    /** @type {Record<string, unknown>} */
    let values = { selectedFields };
    if (isEventsCompose) {
      const compose = normalizePolymarketEventsComposeState(
        contextStateV2?.connectPolymarketLiveEventsCompose || emptyPolymarketEventsComposeState(),
      );
      if (compose.mode !== "advanced") {
        setConnectDataLakePullState?.((prev) => ({
          ...prev,
          loading: false,
          error: "Switch to Advanced search to run a list-events pull, or select a search result.",
        }));
        return;
      }
      values = { ...values, ...buildPolymarketEventsListQueryValues(compose) };
    } else if (isMarketsCompose) {
      const compose = normalizePolymarketMarketsComposeState(
        contextStateV2?.connectPolymarketLiveMarketsCompose || emptyPolymarketMarketsComposeState(),
      );
      if (compose.mode !== "advanced") {
        setConnectDataLakePullState?.((prev) => ({
          ...prev,
          loading: false,
          error: "Switch to Advanced search to run a list-markets pull, or select a search result.",
        }));
        return;
      }
      values = { ...values, ...buildPolymarketMarketsListQueryValues(compose) };
    } else {
      endpoint.params?.forEach((p) => {
        if (p.default !== undefined && p.default !== "") values[p.key] = String(p.default);
        else if (p.key === "limit") values[p.key] = "20";
      });
    }
    setConnectDataLakePullState?.((prev) => ({
      ...prev,
      loading: true,
      error: null,
      label: "Pulling Polymarket data…",
      progress: Math.max(Number(prev.progress) || 0, 5),
    }));
    const query =
      isEventsCompose ? "listEvents" : isMarketsCompose ? "listMarkets" : endpoint.query;
    runRequest(query, values);
  }, [
    connectHomeActive,
    connectIntegrationPullTick,
    connectApiEndpointId,
    connectApiColumnSelections,
    runRequest,
    setConnectDataLakePullState,
    contextStateV2,
    setConnectedData,
    addNewSheetAndActivate,
    setSheetData,
  ]);

  useEffect(() => {
    if (wsConnected) setWsConnecting(false);
  }, [wsConnected]);

  useEffect(() => {
    if (selectedAction?.query !== "getPricesHistory") return;
    const startTs = priceHistoryDateRange?.from
      ? calendarWallTimeToUnixSeconds(priceHistoryDateRange.from, priceHistoryStartTime, 0, 0, 0)
      : "";
    let endTs = priceHistoryDateRange?.to
      ? calendarWallTimeToUnixSeconds(priceHistoryDateRange.to, priceHistoryEndTime, 23, 59, 59)
      : "";
    if (endTs) {
      const endSec = Number(endTs);
      const nowSec = Math.floor(Date.now() / 1000);
      if (Number.isFinite(endSec) && endSec > nowSec) endTs = String(nowSec);
    }
    setParamValues((prev) => ({
      ...prev,
      startTs,
      endTs,
    }));
  }, [selectedAction?.query, priceHistoryDateRange, priceHistoryStartTime, priceHistoryEndTime]);

  /** End-of-range calendar day cannot be after today; if end is today, end time cannot be after now. */
  useEffect(() => {
    if (selectedAction?.query !== "getPricesHistory") return;
    if (!priceHistoryDateRange?.to || !isSameDay(priceHistoryDateRange.to, new Date())) return;
    const now = new Date();
    const endLocal = new Date(priceHistoryDateRange.to);
    const [h, m, s] = parseTimeParts(priceHistoryEndTime, 23, 59, 59);
    endLocal.setHours(h, m, s, 0);
    if (endLocal.getTime() > now.getTime()) {
      setPriceHistoryEndTime(format(now, "HH:mm:ss"));
    }
  }, [selectedAction?.query, priceHistoryDateRange?.to, priceHistoryEndTime]);

  const openForm = (action) => {
    setSelectedAction(action);
    setMarketSearch("");
    const initial = { selectedFields: {} };
    action.params?.forEach((p) => {
      initial[p.key] = p.default !== undefined ? String(p.default) : "";
    });
    setParamValues(initial);
    setSelectedPriceHistoryMarket("");
    setSelectedPriceHistoryAssetIds([]);
    if (action.query === "getPricesHistory") {
      const now = new Date();
      const todayStart = startOfDay(now);
      setPriceHistoryDateRange({
        from: subDays(todayStart, 7),
        to: todayStart,
      });
      setPriceHistoryStartTime("00:00:00");
      setPriceHistoryEndTime(format(now, "HH:mm:ss"));
    } else {
      setPriceHistoryDateRange(undefined);
      setPriceHistoryStartTime("00:00:00");
      setPriceHistoryEndTime("23:59:59");
    }
    setError(null);
  };

  const onPriceHistoryRangeSelect = useCallback((range) => {
    setPriceHistoryDateRange(range);
    const to = range?.to;
    if (to && isSameDay(to, new Date())) {
      const now = new Date();
      const day = startOfDay(to);
      const [h, m, s] = parseTimeParts(priceHistoryEndTime, 23, 59, 59);
      const candidate = new Date(day);
      candidate.setHours(h, m, s, 0);
      if (candidate.getTime() > now.getTime()) setPriceHistoryEndTime(format(now, "HH:mm:ss"));
    }
  }, [priceHistoryEndTime]);

  const priceHistoryEndTimeMax = useMemo(() => {
    if (!priceHistoryDateRange?.to || !isSameDay(priceHistoryDateRange.to, new Date())) {
      return "23:59:59";
    }
    return format(new Date(), "HH:mm:ss");
  }, [priceHistoryDateRange?.to]);

  const propertyOptions = selectedAction?.responseFields?.length
    ? selectedAction.responseFields
    : lastResultKeys.length > 0
      ? lastResultKeys
      : DEFAULT_FIELD_OPTIONS;
  const selectedFields = (paramValues.selectedFields && typeof paramValues.selectedFields === "object")
    ? paramValues.selectedFields
    : {};
  const setSelectedField = (key, checked) => {
    setParamValues((prev) => ({
      ...prev,
      selectedFields: { ...(prev.selectedFields || {}), [key]: checked === true },
    }));
  };
  const selectAllFields = () => {
    const next = {};
    propertyOptions.forEach((k) => { next[k] = true; });
    setParamValues((prev) => ({ ...prev, selectedFields: next }));
  };
  const clearAllFields = () => {
    setParamValues((prev) => ({ ...prev, selectedFields: {} }));
  };

  const validate = (action) => {
    for (const p of action.params || []) {
      if (!p.required) continue;
      const v = paramValues[p.key];
      if (v === undefined || String(v).trim() === "") return false;
    }
    return true;
  };

  const canConnectWs = useCallback(() => {
    const raw = paramValues.market_token_id;
    if (!raw || typeof raw !== "string" || !raw.trim()) return false;
    const ids = parseManualIds(raw);
    if (ids.length > 0) return true;
    const opts = listOptions.market_token_id || [];
    const opt = opts.find((o) => o.value === raw.trim());
    return !!opt?.marketData;
  }, [paramValues.market_token_id, listOptions.market_token_id]);

  const handleSubmit = () => {
    if (!selectedAction || loading || throttleRemaining > 0) return;
    if (!validate(selectedAction)) {
      setError("Please fill required fields.");
      return;
    }
    runRequest(selectedAction.query, paramValues);
  };

  const groups = Object.keys(POLYMARKET_GROUPS).filter((groupKey) =>
    ENDPOINTS.some((endpoint) => endpoint.group === groupKey && !endpoint.hidden),
  );
  const canSubmit = selectedAction && validate(selectedAction) && !loading && throttleRemaining <= 0;
  const selectedPriceHistoryMarketData = (listOptions.market || []).find((o) => o.value === selectedPriceHistoryMarket)?.marketData;
  const selectedPriceHistoryOutcomes = selectedPriceHistoryMarketData
    ? parseOutcomes(selectedPriceHistoryMarketData).map((outcome, idx) => ({
        outcome,
        assetId: parseTokenIdsFromMarket(selectedPriceHistoryMarketData)[idx] || "",
      })).filter((x) => x.assetId)
    : [];

  return (
    <div className="text-sm space-y-3 min-w-0 max-w-full overflow-hidden">
      <ReplaceOrNewSheetDialog
        open={replaceOrNewSheetOpen}
        onOpenChange={setReplaceOrNewSheetOpen}
        hasLiveConnection={hasLiveConnection}
        onReplace={() => {
          liveStreamActions?.stop?.(activeSheetId);
          replaceCurrentSheetData?.([]);
          liveStreamActions?.start?.(activeSheetId, "polymarket", pendingWsConfigRef.current);
          setWsConnecting(true);
        }}
        onAddNewSheet={() => {
          addNewSheetAndActivate?.((newId) => {
            liveStreamActions?.start?.(newId, "polymarket", pendingWsConfigRef.current);
            setWsConnecting(true);
          });
        }}
      />
      {/* Rate throttle */}
      <div className="flex items-center gap-2 flex-wrap min-w-0">
        {throttleRemaining > 0 ? (
          <>
            <Timer className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="text-muted-foreground text-xs">
              Next request in {(throttleRemaining / 1000).toFixed(1)}s
            </span>
            <Progress
              className="h-1.5 w-20 shrink-0"
              value={100 - (throttleRemaining / COOLDOWN_MS) * 100}
            />
          </>
        ) : (
          <>
            <CheckCircle2 className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="text-muted-foreground text-xs">Ready to request</span>
          </>
        )}
      </div>

      {/* Param form when an action with params is selected */}
      {selectedAction && (
        <div className="rounded-lg border bg-card text-card-foreground p-3 space-y-3 min-w-0">
          <p className="text-muted-foreground text-xs">{selectedAction.description}</p>
          {selectedAction.params?.map((param) => (
            <div key={param.key} className="space-y-1 min-w-0">
              {selectedAction?.query === "getPricesHistory" && param.key === "endTs" ? null : (
                <>
              <Label className="text-xs">
                {param.label}
                {param.required && <span className="text-destructive ml-0.5">*</span>}
              </Label>
              {param.listQuery ? (
                <div className="flex flex-col gap-2 min-w-0">
                  <div className="flex gap-2 flex-wrap items-center min-w-0">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs shrink-0"
                      disabled={pullListLoading[param.key]}
                      onClick={() =>
                        fetchListForParam(
                          param.listQuery,
                          param.listLabelKey,
                          param.listValueKey,
                          param.key,
                          param.listFilter
                        )
                      }
                    >
                      {pullListLoading[param.key] ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                      ) : (
                        <ListFilter className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span className="ml-1.5 truncate">Pull list</span>
                    </Button>
                    {listOptions[param.key]?.length > 0 && (param.key === "market_token_id" || (selectedAction?.query === "getPricesHistory" && param.key === "market")) ? (
                      <div className="relative flex-1 min-w-[140px] max-w-[220px]">
                        <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                        <Input
                          type="text"
                          placeholder="Search market by question or slug"
                          className="h-8 pl-8 text-xs placeholder:text-[10px] w-full"
                          value={marketSearch}
                          onChange={(e) => setMarketSearch(e.target.value)}
                        />
                      </div>
                    ) : null}
                  </div>
                  {listOptions[param.key]?.length > 0 ? (
                    <Select
                      value={param.key === "market" && selectedAction?.query === "getPricesHistory"
                        ? selectedPriceHistoryMarket
                        : (paramValues[param.key] || "")}
                      onValueChange={(v) => {
                        if (param.key === "market" && selectedAction?.query === "getPricesHistory") {
                          setSelectedPriceHistoryMarket(v);
                          setSelectedPriceHistoryAssetIds([]);
                          setParamValues((prev) => ({ ...prev, [param.key]: "" }));
                          return;
                        }
                        setParamValues((prev) => ({ ...prev, [param.key]: v }));
                      }}
                    >
                      <SelectTrigger className="h-8 w-full max-w-full min-w-0 font-mono text-[11px] leading-snug [&_span]:text-[11px]">
                        <SelectValue placeholder="Select market or enter token ID below" />
                      </SelectTrigger>
                      <SelectContent className="text-[11px] leading-snug max-h-[min(320px,70vh)]">
                        {((param.key === "market_token_id" || (selectedAction?.query === "getPricesHistory" && param.key === "market")) && marketSearch
                          ? listOptions[param.key].filter((opt) =>
                              (opt.marketData?.question ?? opt.label ?? "")
                                .toLowerCase()
                                .includes(marketSearch.toLowerCase())
                            )
                          : listOptions[param.key]
                        ).map((opt) => (
                          <SelectItem
                            key={opt.value}
                            value={opt.value}
                            className="py-1.5 text-[11px] leading-snug font-mono"
                            title={opt.value}
                          >
                            <span className="block max-w-[280px] truncate" title={opt.label}>{opt.label}</span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : null}
                  <Input
                    type="text"
                    placeholder={param.hint || `Enter token/condition ID(s), comma-separated`}
                    className="h-8 text-xs placeholder:text-[10px] w-full font-mono min-w-0"
                    value={paramValues[param.key] || ""}
                    onChange={(e) => setParamValues((prev) => ({ ...prev, [param.key]: e.target.value }))}
                  />
                  {selectedAction?.query === "getPricesHistory" && param.key === "market" && selectedPriceHistoryOutcomes.length > 0 ? (
                    <div className="rounded-md border p-2 space-y-1.5">
                      <p className="text-[10px] text-muted-foreground">Select outcome asset IDs (yes/no or buy/sell). Selecting updates the market field automatically.</p>
                      <div className="space-y-1">
                        {selectedPriceHistoryOutcomes.map((item) => {
                          const checked = selectedPriceHistoryAssetIds.includes(item.assetId);
                          return (
                            <label key={item.assetId} className="flex items-center gap-2 text-xs">
                              <Checkbox
                                checked={checked}
                                onCheckedChange={(nextChecked) => {
                                  const normalized = nextChecked === true;
                                  setSelectedPriceHistoryAssetIds((prev) => {
                                    const next = normalized ? [...prev, item.assetId] : prev.filter((id) => id !== item.assetId);
                                    setParamValues((curr) => ({ ...curr, market: next.join(",") }));
                                    return next;
                                  });
                                }}
                              />
                              <span className="truncate">{item.outcome}: <span className="font-mono">{item.assetId}</span></span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : param.type === "select" ? (
                <Select
                  value={paramValues[param.key] ?? (param.default !== undefined ? String(param.default) : "")}
                  onValueChange={(v) => setParamValues((prev) => ({ ...prev, [param.key]: v }))}
                >
                  <SelectTrigger className="h-8 w-full max-w-[180px] min-w-0 text-[11px] leading-snug [&_span]:text-[11px]">
                    <SelectValue placeholder={param.hint || "Select option"} />
                  </SelectTrigger>
                  <SelectContent className="text-[11px] leading-snug">
                    {(Array.isArray(param.options) ? param.options : []).map((opt) => (
                      <SelectItem key={String(opt)} value={String(opt)} className="py-1.5 text-[11px] leading-snug">
                        {String(opt)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : param.type === "number" ? (
                selectedAction?.query === "getPricesHistory" && param.key === "startTs" ? (
                  <div className="space-y-2 rounded-md border p-2 bg-background/40">
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          type="button"
                          variant="outline"
                          className={cn(
                            "h-8 w-full justify-start px-2.5 text-xs font-normal",
                            !priceHistoryDateRange?.from && "text-muted-foreground",
                          )}
                        >
                          <CalendarIcon className="mr-2 h-3.5 w-3.5 shrink-0" />
                          {priceHistoryDateRange?.from ? (
                            priceHistoryDateRange?.to ? (
                              <>
                                {format(priceHistoryDateRange.from, "LLL dd, y")} - {format(priceHistoryDateRange.to, "LLL dd, y")}
                              </>
                            ) : (
                              format(priceHistoryDateRange.from, "LLL dd, y")
                            )
                          ) : (
                            <span className="text-[11px] leading-snug">Pick date range (US Eastern dates)</span>
                          )}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                          mode="range"
                          selected={priceHistoryDateRange}
                          onSelect={onPriceHistoryRangeSelect}
                          numberOfMonths={2}
                          defaultMonth={priceHistoryDateRange?.from}
                          disabled={(date) => isAfter(startOfDay(date), startOfDay(new Date()))}
                        />
                      </PopoverContent>
                    </Popover>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label className="text-[10px] text-muted-foreground">Start time (US Eastern)</Label>
                        <Input
                          type="time"
                          step="1"
                          className="h-8 text-xs"
                          value={priceHistoryStartTime}
                          onChange={(e) => setPriceHistoryStartTime(e.target.value)}
                        />
                      </div>
                                           <div className="space-y-1">
                        <Label className="text-[10px] text-muted-foreground">End time (US Eastern)</Label>
                        <Input
                          type="time"
                          step="1"
                          max={priceHistoryEndTimeMax}
                          className="h-8 text-xs"
                          value={priceHistoryEndTime}
                          onChange={(e) => setPriceHistoryEndTime(e.target.value)}
                        />
                      </div>
                    </div>
                    <p className="text-[10px] text-muted-foreground">
                      Dates and times are combined in <span className="font-medium">America/New_York</span> (US Eastern,
                      DST-aware), then sent as Unix seconds — Polymarket&apos;s API uses UTC epoch seconds (not a
                      separate &quot;EST Unix&quot;). End cannot be after now (UTC).
                    </p>
                  </div>
                ) : (
                <Input
                  type="number"
                  placeholder={param.default !== undefined ? String(param.default) : param.key}
                  className="h-8 text-xs placeholder:text-[10px] w-full max-w-[140px] min-w-0"
                  value={paramValues[param.key] ?? (param.default !== undefined ? String(param.default) : "")}
                  onChange={(e) => setParamValues((prev) => ({ ...prev, [param.key]: e.target.value }))}
                />
                )
              ) : param.type === "boolean" ? (
                <div className="flex items-center gap-2">
                  <Checkbox
                    checked={paramValues[param.key] === "true"}
                    onCheckedChange={(checked) =>
                      setParamValues((prev) => ({ ...prev, [param.key]: checked ? "true" : "" }))
                    }
                  />
                  <span className="text-muted-foreground text-xs">Yes</span>
                </div>
              ) : (
                <Input
                  type="text"
                  placeholder={param.hint || (param.default !== undefined ? String(param.default) : param.key)}
                  className="h-8 text-xs placeholder:text-[10px] w-full max-w-sm min-w-0"
                  value={paramValues[param.key] ?? (param.default !== undefined ? String(param.default) : "")}
                  onChange={(e) => setParamValues((prev) => ({ ...prev, [param.key]: e.target.value }))}
                />
              )}
              {param.hint && !param.listQuery && (
                <p className="text-[10px] text-muted-foreground">{param.hint}</p>
              )}
                </>
              )}
            </div>
          ))}
          {!selectedAction?.wsType && (
            <div className="space-y-1 min-w-0">
              <Label className="text-xs text-muted-foreground flex items-center gap-1.5">
                <LayoutList className="h-3.5 w-3.5 shrink-0" />
                Properties to include (optional)
              </Label>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="h-8 w-full justify-between text-xs min-w-0">
                    <span className="truncate">
                      {Object.keys(selectedFields).filter((k) => selectedFields[k]).length > 0
                        ? `${Object.keys(selectedFields).filter((k) => selectedFields[k]).length} selected`
                        : "All fields"}
                    </span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="max-h-[280px] w-56 overflow-y-auto" align="start">
                  <DropdownMenuLabel className="text-xs">Choose columns</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuCheckboxItem
                    onSelect={(e) => e.preventDefault()}
                    onCheckedChange={() => selectAllFields()}
                    checked={propertyOptions.length > 0 && propertyOptions.every((k) => selectedFields[k])}
                  >
                    <Check className="h-3.5 w-3.5 mr-2" />
                    Select all
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuCheckboxItem
                    onSelect={(e) => e.preventDefault()}
                    onCheckedChange={() => clearAllFields()}
                    checked={false}
                  >
                    <Square className="h-3.5 w-3.5 mr-2" />
                    Clear all
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuSeparator />
                  {propertyOptions.map((key) => (
                    <DropdownMenuCheckboxItem
                      key={key}
                      checked={selectedFields[key] === true}
                      onCheckedChange={(checked) => setSelectedField(key, checked)}
                    >
                      <span className="truncate">{key}</span>
                    </DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
          <div className="flex gap-2 pt-1 flex-wrap">
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs shrink-0"
              onClick={() => {
                if (selectedAction?.wsType && wsConnected) liveStreamActions?.stop?.(activeSheetId);
                setSelectedAction(null);
                setParamValues({});
                setError(null);
              }}
            >
              <X className="h-3.5 w-3.5 shrink-0" />
              <span className="ml-1.5">Cancel</span>
            </Button>
            {selectedAction?.wsType ? (
              <>
                {wsConnected ? (
                  <Button
                    variant="destructive"
                    size="sm"
                    className="h-8 text-xs shrink-0"
                    onClick={() => liveStreamActions?.stop?.(activeSheetId)}
                  >
                    <SquareIcon className="h-3.5 w-3.5 shrink-0" />
                    <span className="ml-1.5">Stop feed</span>
                  </Button>
                ) : (
                  <Button
                    variant="default"
                    size="sm"
                    className="h-8 text-xs shrink-0"
                    disabled={!canConnectWs() || wsConnecting || !activeSheetId}
                    onClick={() => {
                      const raw = String(paramValues.market_token_id || "").trim();
                      const opts = listOptions.market_token_id || [];
                      const opt = opts.find((o) => o.value === raw);
                      let assetIds = [];
                      if (opt?.marketData) {
                        assetIds = parseTokenIdsFromMarket(opt.marketData);
                        if (!assetIds.length) {
                          const cid = getConditionId(opt.marketData);
                          if (cid) assetIds = [cid];
                        }
                      } else {
                        assetIds = parseManualIds(raw);
                      }
                      if (!assetIds.length) {
                        setError("Enter a valid token/condition ID or select a market.");
                        return;
                      }
                      let desiredEventType = "price_change";
                      switch (selectedAction?.query) {
                        case "wsLastTradePrice":
                          desiredEventType = "last_trade_price";
                          break;
                        case "wsOrderbookSnapshot":
                          desiredEventType = "book";
                          break;
                        case "wsTickSizeChange":
                          desiredEventType = "tick_size_change";
                          break;
                        case "wsBestBidAsk":
                          desiredEventType = "best_bid_ask";
                          break;
                        case "wsNewMarket":
                          desiredEventType = "new_market";
                          break;
                        case "wsMarketResolved":
                          desiredEventType = "market_resolved";
                          break;
                        default:
                          desiredEventType = "price_change";
                      }
                      setError(null);
                      const config = { assetIds, eventType: desiredEventType };
                      pendingWsConfigRef.current = config;
                      if (hasDataOrStream) {
                        setReplaceOrNewSheetOpen(true);
                      } else {
                        setWsConnecting(true);
                        liveStreamActions?.start?.(activeSheetId, "polymarket", config);
                      }
                    }}
                  >
                    {wsConnecting ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                        <span className="ml-1.5">Connecting…</span>
                      </>
                    ) : (
                      <>
                        <Radio className="h-3.5 w-3.5 shrink-0" />
                        <span className="ml-1.5">Connect</span>
                      </>
                    )}
                  </Button>
                )}
                {wsConnected && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs shrink-0"
                    onClick={() => {
                      setPolymarketWsState?.((prev) => ({
                        ...prev,
                        chartPreset: { type: "line", xKey: "time", yKey: "price" },
                      }));
                      contextStateV2?.setIntegrationSidebar?.("polymarket");
                      setViewing?.("charts");
                    }}
                  >
                    <LineChart className="h-3.5 w-3.5 shrink-0" />
                    <span className="ml-1.5">Chart</span>
                  </Button>
                )}
              </>
            ) : (
              <Button
                variant="default"
                size="sm"
                className="h-8 text-xs shrink-0"
                disabled={!canSubmit}
                onClick={handleSubmit}
              >
                {loading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                    <span className="ml-1.5">Requesting…</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 shrink-0" />
                    <span className="ml-1.5">Run request</span>
                  </>
                )}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Request progress */}
      {loading && (
        <div className="space-y-1 min-w-0">
          <Progress value={progress} className="h-1.5 w-full" />
          <p className="text-xs text-muted-foreground flex items-center gap-1.5">
            <Zap className="h-3.5 w-3.5 shrink-0" />
            {PROGRESS_STAGES[stageIndex]}
          </p>
        </div>
      )}

      {error && (
        <TooltipProvider delayDuration={150}>
          <Tooltip>
            <TooltipTrigger asChild>
              <p className="text-destructive text-xs flex items-center gap-1.5 min-w-0 cursor-help">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span className="truncate">{error}</span>
              </p>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="max-w-sm whitespace-pre-wrap text-xs">
              {error}
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}

      <Accordion type="single" collapsible className="w-full min-w-0">
        {groups.map((groupKey) => (
          <AccordionItem key={groupKey} value={groupKey}>
            <AccordionTrigger className="pt-1 sm:pt-3 text-sm">
              {POLYMARKET_GROUPS[groupKey]}
            </AccordionTrigger>
            <AccordionContent>
              <div className="flex flex-wrap gap-1.5 min-w-0">
                {ENDPOINTS.filter((e) => e.group === groupKey && !e.hidden).map((action) => (
                  <button
                    key={action.query}
                    type="button"
                    className={`text-xs px-2.5 py-1.5 rounded-md border text-left truncate max-w-full transition-colors ${
                      action.broken
                        ? "bg-muted cursor-not-allowed opacity-70"
                        : "bg-background hover:bg-primary hover:text-primary-foreground cursor-pointer"
                    }`}
                    onClick={() => {
                      if (action.broken) return;
                      action.params?.length
                        ? openForm(action)
                        : runRequest(action.query, {});
                    }}
                    title={action.broken ? "Under construction" : action.description}
                  >
                    {action.name}
                  </button>
                ))}
              </div>
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </div>
  );
};

export default Polymarket;
