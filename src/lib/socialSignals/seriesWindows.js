/**
 * Venue series windows for the Social Signals popup.
 * Series membership comes only from native venue identifiers, never from slug text.
 */

import { kalshiLiveUrl } from "@/lib/kalshiLive/kalshiLiveApiBase";
import { keepPolymarketConditionId } from "@/lib/socialSignals/conditionId";
import {
  kalshiNoPrice,
  kalshiVolume,
  kalshiYesPrice,
  polymarketNoTokenId,
  polymarketOutcomePrices,
  polymarketYesTokenId,
} from "@/lib/socialSignals/relatedMarketDisplay";
import { kalshiContractLabel, polymarketContractLabel } from "@/lib/socialSignals/eventGroups";

const GAMMA_BASE =
  (typeof process !== "undefined" && process.env.POLYMARKET_GAMMA_API_URL?.trim()) ||
  "https://gamma-api.polymarket.com";

const WINDOW_BACK_MS = 6 * 60 * 60 * 1000;
const WINDOW_AHEAD_MS = 6 * 60 * 60 * 1000;
const WINDOW_CAP = 24;

function clean(value) {
  return String(value || "").trim();
}

function parseTime(value) {
  const ms = typeof value === "number" ? value : Date.parse(String(value || ""));
  return Number.isFinite(ms) ? ms : null;
}

function parseJsonList(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string" || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function fetchJson(url, { timeoutMs = 12_000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: controller.signal,
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return body;
  } finally {
    clearTimeout(timer);
  }
}

function gammaUrl(path) {
  return `${String(GAMMA_BASE).replace(/\/$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
}

/**
 * Native Polymarket series from Gamma nested series[]. Slug-only fields are not membership.
 * @param {Record<string, unknown> | null | undefined} event
 */
export function normalizePolymarketSeries(event) {
  const rows = Array.isArray(event?.series) ? event.series : [];
  const row = rows.find((item) => item && typeof item === "object" && clean(item.id));
  if (!row) return null;
  return {
    id: clean(row.id),
    slug: clean(row.slug) || null,
    title: clean(row.title) || null,
    recurrence: clean(row.recurrence) || null,
  };
}

/**
 * @param {unknown} frequency
 */
export function seriesCadenceLabel(frequency) {
  const raw = clean(frequency).toLowerCase().replace(/[\s-]+/g, "_");
  if (raw === "fifteen_min" || raw === "15m" || raw === "15_min" || raw === "15min") return "15-minute";
  if (raw === "five_min" || raw === "5m" || raw === "5_min") return "5-minute";
  if (raw === "hourly" || raw === "1h" || raw === "hour") return "hourly";
  if (raw === "four_hour" || raw === "4h") return "4-hour";
  if (raw === "daily" || raw === "1d") return "daily";
  if (raw === "weekly") return "weekly";
  if (raw === "monthly") return "monthly";
  return "";
}

function confirmedKalshiResult(market) {
  const result = clean(market?.result).toLowerCase();
  return result === "yes" || result === "no" ? result : "";
}

function polymarketResolutionConfirmed(market) {
  const status = clean(market?.resolutionStatus || market?.resolution_status).toLowerCase();
  if (status === "resolved") return true;
  return market?.automaticallyResolved === true && market?.closed === true;
}

/**
 * Trading and resolution state. A winner is never taken from the last price.
 * @param {Record<string, unknown> | null | undefined} market
 * @param {number} [now]
 */
export function contractLifecycle(market, now = Date.now()) {
  const venue = clean(market?.venue).toLowerCase();
  const closeMs = parseTime(market?.closeAt || market?.closeTime);
  const openMs = parseTime(market?.openAt || market?.startAt);
  const status = clean(market?.tradingStatus || market?.status).toLowerCase();
  const result = clean(market?.result).toLowerCase();
  const resolved =
    market?.resolutionConfirmed === true ||
    result === "yes" ||
    result === "no" ||
    clean(market?.resolutionStatus).toLowerCase() === "resolved";

  const upcomingByTime = openMs != null && openMs > now;
  const upcomingByStatus = status === "initialized" || status === "unopened" || status === "upcoming";
  if ((upcomingByStatus || upcomingByTime) && !(closeMs != null && closeMs <= now)) {
    return { phase: "upcoming", tradingClosed: false, awaitingResolution: false, result: "" };
  }

  const closedByStatus =
    status === "closed" ||
    status === "determined" ||
    status === "finalized" ||
    status === "settled" ||
    status === "resolved" ||
    market?.closed === true ||
    market?.acceptingOrders === false;
  const closedByTime = closeMs != null && closeMs <= now;
  const tradingClosed = closedByStatus || closedByTime;
  if (!tradingClosed) {
    return { phase: "open", tradingClosed: false, awaitingResolution: false, result: "" };
  }
  if (!resolved) {
    return { phase: "awaiting", tradingClosed: true, awaitingResolution: true, result: "" };
  }
  return {
    phase: "ended",
    tradingClosed: true,
    awaitingResolution: false,
    result: result === "yes" || result === "no" ? result : "",
    venue,
  };
}

function windowBounds(now, selectedCloseMs) {
  const anchor = selectedCloseMs && Number.isFinite(selectedCloseMs) ? selectedCloseMs : now;
  return {
    start: Math.min(now, anchor) - WINDOW_BACK_MS,
    end: Math.max(now, anchor) + WINDOW_AHEAD_MS,
  };
}

function overlapsBound(startMs, closeMs, bounds) {
  if (closeMs == null) return false;
  if (startMs == null) return closeMs >= bounds.start;
  return startMs <= bounds.end && closeMs >= bounds.start;
}

function mapPolySeriesMarket(market, event, series) {
  const conditionId = keepPolymarketConditionId(market?.conditionId || market?.condition_id);
  if (!conditionId) return null;
  const prices = polymarketOutcomePrices(market);
  const question = clean(market.question || market.title || event?.title);
  const outcomes = parseJsonList(market?.outcomes).map((row) => clean(row)).filter(Boolean);
  const confirmed = polymarketResolutionConfirmed(market);
  return {
    venue: "polymarket",
    question,
    contractLabel: polymarketContractLabel(market) || question,
    groupItemTitle: clean(market.groupItemTitle) || null,
    eventTitle: clean(event?.title),
    eventId: event?.id != null ? String(event.id) : null,
    seriesId: series.id,
    seriesSlug: series.slug,
    seriesTitle: series.title,
    seriesFrequency: series.recurrence,
    conditionId,
    slug: clean(market.slug) || null,
    ticker: null,
    openAt: market.eventStartTime || market.event_start_time || market.startDate || event?.startDate || null,
    closeAt: market.endDate || event?.endDate || null,
    volume: Number(market.volume24hr ?? market.volume ?? event?.volume ?? 0) || 0,
    volume24h: market.volume24hr ?? null,
    liquidity: market.liquidityNum ?? market.liquidity ?? null,
    yesPrice: prices.yesPrice,
    noPrice: prices.noPrice,
    tokenId: polymarketYesTokenId(market),
    noTokenId: polymarketNoTokenId(market),
    outcomes: outcomes.length ? outcomes : ["Yes", "No"],
    closed: market?.closed === true,
    acceptingOrders: market?.acceptingOrders !== false,
    tradingStatus: market?.closed === true || market?.acceptingOrders === false ? "closed" : "open",
    resolutionStatus: clean(market?.resolutionStatus) || null,
    resolutionConfirmed: confirmed,
    result: "",
  };
}

function mapKalshiSeriesMarket(market, event, series) {
  const ticker = clean(market?.ticker);
  if (!ticker) return null;
  const yesPrice = kalshiYesPrice(market);
  const question = clean(market.title || market.yes_sub_title || event?.title);
  const result = confirmedKalshiResult(market);
  return {
    venue: "kalshi",
    question,
    contractLabel: kalshiContractLabel(market) || question,
    yesSubTitle: clean(market.yes_sub_title) || null,
    noSubTitle: clean(market.no_sub_title) || null,
    strikeType: clean(market.strike_type) || null,
    floorStrike: market.floor_strike ?? null,
    capStrike: market.cap_strike ?? null,
    eventTitle: clean(event?.title),
    eventTicker: clean(event?.event_ticker || market?.event_ticker) || null,
    eventId: clean(event?.event_ticker) || null,
    seriesTitle: series.title,
    seriesTicker: series.ticker,
    seriesFrequency: series.frequency,
    conditionId: null,
    slug: null,
    ticker,
    openAt: market.open_time || null,
    closeAt: market.close_time || event?.strike_date || null,
    volume: kalshiVolume(market),
    volume24h: market.volume_24h_fp ?? market.volume_24h ?? null,
    liquidity: market.liquidity_dollars ?? market.liquidity ?? null,
    yesPrice,
    noPrice: yesPrice == null ? kalshiNoPrice(market, yesPrice) : Math.max(0, Math.round((1 - yesPrice) * 10000) / 10000),
    outcomes: ["Yes", "No"],
    closed: ["closed", "determined", "finalized", "settled"].includes(clean(market.status).toLowerCase()),
    tradingStatus: clean(market.status) || null,
    resolutionConfirmed: Boolean(result),
    result,
  };
}

function windowStatus(markets, now) {
  const phases = markets.map((market) => contractLifecycle(market, now).phase);
  if (phases.includes("open")) return "open";
  if (phases.includes("upcoming")) return "upcoming";
  if (phases.includes("awaiting")) return "awaiting";
  if (phases.includes("ended")) return "ended";
  return "open";
}

function sortWindows(windows) {
  return [...windows].sort((a, b) => {
    const aStart = parseTime(a.startAt) ?? parseTime(a.endAt) ?? 0;
    const bStart = parseTime(b.startAt) ?? parseTime(b.endAt) ?? 0;
    return aStart - bStart || String(a.eventId).localeCompare(String(b.eventId));
  });
}

function boundWindows(windows, now, selectedEventId) {
  const sorted = sortWindows(windows);
  const bounds = windowBounds(now, null);
  const selectedIndex = selectedEventId ? sorted.findIndex((window) => window.eventId === selectedEventId) : -1;
  const kept = sorted.filter((window, index) => {
    if (selectedEventId && window.eventId === selectedEventId) return true;
    if (selectedIndex >= 0 && index >= selectedIndex - 1 && index <= selectedIndex + 3) return true;
    return overlapsBound(parseTime(window.startAt), parseTime(window.endAt), bounds);
  });
  if (kept.length <= WINDOW_CAP) return kept;
  const past = kept.filter((window) => (parseTime(window.endAt) ?? 0) <= now);
  const future = kept.filter((window) => (parseTime(window.endAt) ?? 0) > now);
  return [...past.slice(-8), ...future.slice(0, 16)].slice(0, WINDOW_CAP);
}

/**
 * Earliest later window in the same native series, using listed timestamps.
 * @param {Array<Record<string, unknown>>} windows
 * @param {{ eventId?: string, startAt?: string | null, endAt?: string | null }} current
 */
export function nextSeriesWindow(windows, current) {
  const currentId = clean(current?.eventId);
  const currentStart = parseTime(current?.startAt) ?? parseTime(current?.endAt);
  const later = (Array.isArray(windows) ? windows : []).filter((window) => {
    if (!window || clean(window.eventId) === currentId) return false;
    const start = parseTime(window.startAt) ?? parseTime(window.endAt);
    if (start == null || currentStart == null) return false;
    return start > currentStart;
  });
  later.sort((a, b) => {
    const aStart = parseTime(a.startAt) ?? parseTime(a.endAt) ?? 0;
    const bStart = parseTime(b.startAt) ?? parseTime(b.endAt) ?? 0;
    return aStart - bStart;
  });
  return later[0] || null;
}

function strikeKey(market) {
  const floor = market?.floorStrike ?? market?.floor_strike;
  const cap = market?.capStrike ?? market?.cap_strike;
  const type = clean(market?.strikeType || market?.strike_type);
  if (floor != null || cap != null || type) return `strike:${type}:${floor ?? ""}:${cap ?? ""}`;
  const label = clean(market?.groupItemTitle || market?.yesSubTitle || market?.contractLabel);
  return label ? `label:${label.toLowerCase()}` : "";
}

/**
 * Same child only when the next window has one market, or one verified equivalent.
 * Several children with no unique equivalent returns null so the picker can open.
 * @param {Record<string, unknown> | null | undefined} current
 * @param {Array<Record<string, unknown>>} markets
 */
export function equivalentSeriesContract(current, markets) {
  const rows = Array.isArray(markets) ? markets.filter(Boolean) : [];
  if (rows.length === 1) return rows[0];
  if (!rows.length || !current) return null;
  const key = strikeKey(current);
  if (!key) return null;
  const matches = rows.filter((row) => strikeKey(row) === key);
  return matches.length === 1 ? matches[0] : null;
}

export function nextMarketActionLabel(frequency, nextWindow, currentWindow) {
  const cadence = seriesCadenceLabel(frequency);
  const base = cadence ? `View next ${cadence} market` : "View next market";
  if (!nextWindow) return base;
  const nextStart = parseTime(nextWindow.startAt) ?? parseTime(nextWindow.endAt);
  const currentStart = parseTime(currentWindow?.startAt) ?? parseTime(currentWindow?.endAt);
  if (nextStart == null) return base;
  const nextDate = new Date(nextStart);
  const currentDate = currentStart != null ? new Date(currentStart) : null;
  const sameDay =
    currentDate &&
    nextDate.getFullYear() === currentDate.getFullYear() &&
    nextDate.getMonth() === currentDate.getMonth() &&
    nextDate.getDate() === currentDate.getDate();
  const stamp = nextDate.toLocaleString(undefined, {
    month: sameDay ? undefined : "short",
    day: sameDay ? undefined : "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
  return `${base} · ${stamp}`;
}

async function hydratePolyEvent(event) {
  if (Array.isArray(event?.markets) && event.markets.length && Array.isArray(event?.series)) return event;
  const id = event?.id != null ? String(event.id).trim() : "";
  if (!id) return event;
  try {
    return await fetchJson(gammaUrl(`/events/${encodeURIComponent(id)}`));
  } catch {
    return event;
  }
}

async function loadPolymarketSeriesWindows(seriesId, selectedEventId, now) {
  const seriesBody = await fetchJson(gammaUrl(`/series/${encodeURIComponent(seriesId)}`));
  const seriesRow = seriesBody?.series && typeof seriesBody.series === "object" ? seriesBody.series : seriesBody;
  const series = normalizePolymarketSeries({ series: [seriesRow] });
  if (!series || series.id !== String(seriesId)) {
    const err = new Error("Series was not verified.");
    err.status = 404;
    throw err;
  }

  const [openBody, closedBody] = await Promise.all([
    fetchJson(gammaUrl(`/events?series_id=${encodeURIComponent(series.id)}&closed=false&limit=20`)),
    fetchJson(
      gammaUrl(`/events?series_id=${encodeURIComponent(series.id)}&closed=true&limit=12&order=endDate&ascending=false`),
    ),
  ]);
  const raw = [...(Array.isArray(openBody) ? openBody : []), ...(Array.isArray(closedBody) ? closedBody : [])];
  if (selectedEventId && !raw.some((event) => String(event?.id) === String(selectedEventId))) {
    try {
      raw.push(await fetchJson(gammaUrl(`/events/${encodeURIComponent(selectedEventId)}`)));
    } catch {
      /* selected window stays on the current contract if lookup misses it */
    }
  }

  const windows = [];
  const seen = new Set();
  for (const item of raw) {
    const event = await hydratePolyEvent(item);
    const id = event?.id != null ? String(event.id) : "";
    if (!id || seen.has(id)) continue;
    const native = normalizePolymarketSeries(event);
    if (!native || native.id !== series.id) continue;
    seen.add(id);
    const markets = [];
    for (const market of Array.isArray(event.markets) ? event.markets : []) {
      const child = mapPolySeriesMarket(market, event, series);
      if (child) markets.push(child);
    }
    if (!markets.length) continue;
    const startAt = markets.map((market) => market.openAt).filter(Boolean).sort()[0] || null;
    const endAt = markets.map((market) => market.closeAt).filter(Boolean).sort().slice(-1)[0] || event.endDate || null;
    windows.push({
      eventId: id,
      title: clean(event.title) || markets[0].question,
      startAt,
      endAt,
      status: windowStatus(markets, now),
      markets,
    });
  }

  return {
    venue: "polymarket",
    series: {
      id: series.id,
      slug: series.slug,
      title: series.title,
      recurrence: series.recurrence,
      frequency: series.recurrence,
    },
    windows: boundWindows(windows, now, selectedEventId ? String(selectedEventId) : ""),
  };
}

async function loadKalshiSeriesWindows(seriesTicker, selectedEventId, now) {
  const metaBody = await fetchJson(`${kalshiLiveUrl(`series/${encodeURIComponent(seriesTicker)}`)}?include_volume=false`);
  const meta = metaBody?.series && typeof metaBody.series === "object" ? metaBody.series : metaBody;
  const ticker = clean(meta?.ticker || seriesTicker);
  if (!ticker || ticker !== seriesTicker) {
    const err = new Error("Series was not verified.");
    err.status = 404;
    throw err;
  }
  const series = {
    ticker,
    title: clean(meta?.title) || ticker,
    frequency: clean(meta?.frequency) || null,
  };

  const minClose = Math.floor((now - WINDOW_BACK_MS) / 1000);
  const events = [];
  let cursor = "";
  let pages = 0;
  do {
    const params = new URLSearchParams({
      series_ticker: series.ticker,
      with_nested_markets: "true",
      limit: "200",
      min_close_ts: String(minClose),
    });
    if (cursor) params.set("cursor", cursor);
    const body = await fetchJson(`${kalshiLiveUrl("events")}?${params}`);
    for (const event of Array.isArray(body?.events) ? body.events : []) events.push(event);
    cursor = clean(body?.cursor);
    pages += 1;
  } while (cursor && pages < 3);

  if (selectedEventId && !events.some((event) => clean(event?.event_ticker) === selectedEventId)) {
    try {
      const detail = await fetchJson(
        `${kalshiLiveUrl(`events/${encodeURIComponent(selectedEventId)}`)}?with_nested_markets=true`,
      );
      const event = detail?.event && typeof detail.event === "object" ? detail.event : detail;
      if (event) events.push(event);
    } catch {
      /* keep the listed window set */
    }
  }

  const windows = [];
  const seen = new Set();
  for (const event of events) {
    const id = clean(event?.event_ticker);
    const nativeTicker = clean(event?.series_ticker);
    if (!id || seen.has(id) || nativeTicker !== series.ticker) continue;
    seen.add(id);
    const markets = [];
    for (const market of Array.isArray(event.markets) ? event.markets : []) {
      const child = mapKalshiSeriesMarket(market, event, series);
      if (child) markets.push(child);
    }
    if (!markets.length) continue;
    const startAt = markets.map((market) => market.openAt).filter(Boolean).sort()[0] || null;
    const endAt = markets.map((market) => market.closeAt).filter(Boolean).sort().slice(-1)[0] || null;
    windows.push({
      eventId: id,
      title: clean(event.sub_title || event.title) || markets[0].question,
      startAt,
      endAt,
      status: windowStatus(markets, now),
      markets,
    });
  }

  return {
    venue: "kalshi",
    series: {
      ticker: series.ticker,
      title: series.title,
      frequency: series.frequency,
    },
    windows: boundWindows(windows, now, selectedEventId || ""),
  };
}

/**
 * Bounded series windows, fetched only when the popup asks.
 * @param {{ venue: string, seriesId?: string, seriesTicker?: string, eventId?: string, now?: number }} query
 */
export async function loadSeriesWindows(query) {
  const venue = clean(query?.venue).toLowerCase();
  const now = Number.isFinite(query?.now) ? query.now : Date.now();
  if (venue === "polymarket") {
    const seriesId = clean(query?.seriesId);
    if (!seriesId) {
      const err = new Error("seriesId is required");
      err.status = 400;
      throw err;
    }
    return loadPolymarketSeriesWindows(seriesId, clean(query?.eventId), now);
  }
  if (venue === "kalshi") {
    const seriesTicker = clean(query?.seriesTicker);
    if (!seriesTicker) {
      const err = new Error("seriesTicker is required");
      err.status = 400;
      throw err;
    }
    return loadKalshiSeriesWindows(seriesTicker, clean(query?.eventId), now);
  }
  const err = new Error("venue is required");
  err.status = 400;
  throw err;
}

/**
 * Fresh trading status for the selected child. Does not infer a winner from price.
 * @param {{ venue: string, ticker?: string, conditionId?: string }} query
 */
export async function loadContractStatus(query) {
  const venue = clean(query?.venue).toLowerCase();
  if (venue === "kalshi") {
    const ticker = clean(query?.ticker);
    if (!ticker) {
      const err = new Error("ticker is required");
      err.status = 400;
      throw err;
    }
    const body = await fetchJson(kalshiLiveUrl(`markets/${encodeURIComponent(ticker)}`));
    const market = body?.market && typeof body.market === "object" ? body.market : body;
    const result = confirmedKalshiResult(market);
    return {
      venue: "kalshi",
      ticker,
      tradingStatus: clean(market?.status) || null,
      closed: ["closed", "determined", "finalized", "settled"].includes(clean(market?.status).toLowerCase()),
      openAt: market?.open_time || null,
      closeAt: market?.close_time || null,
      result,
      resolutionConfirmed: Boolean(result),
      yesPrice: kalshiYesPrice(market),
    };
  }
  if (venue === "polymarket") {
    const conditionId = keepPolymarketConditionId(query?.conditionId);
    if (!conditionId) {
      const err = new Error("conditionId is required");
      err.status = 400;
      throw err;
    }
    let body = await fetchJson(gammaUrl(`/markets?condition_ids=${encodeURIComponent(conditionId)}&limit=1`));
    let market = Array.isArray(body) ? body[0] : null;
    if (!market || keepPolymarketConditionId(market.conditionId || market.condition_id) !== conditionId) {
      body = await fetchJson(
        gammaUrl(`/markets?condition_ids=${encodeURIComponent(conditionId)}&closed=true&limit=1`),
      );
      market = Array.isArray(body) ? body[0] : null;
    }
    if (!market || keepPolymarketConditionId(market.conditionId || market.condition_id) !== conditionId) {
      const err = new Error("Market status was not found.");
      err.status = 404;
      throw err;
    }
    const prices = polymarketOutcomePrices(market);
    const confirmed = polymarketResolutionConfirmed(market);
    return {
      venue: "polymarket",
      conditionId,
      tradingStatus: market?.closed === true || market?.acceptingOrders === false ? "closed" : "open",
      closed: market?.closed === true,
      acceptingOrders: market?.acceptingOrders !== false,
      openAt: market?.eventStartTime || null,
      closeAt: market?.endDate || null,
      resolutionStatus: clean(market?.resolutionStatus) || null,
      resolutionConfirmed: confirmed,
      result: "",
      yesPrice: prices.yesPrice,
      noPrice: prices.noPrice,
    };
  }
  const err = new Error("venue is required");
  err.status = 400;
  throw err;
}
