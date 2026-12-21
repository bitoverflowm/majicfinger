/**
 * Server reads for Social Signals chart overlays.
 * News reads the GDELT archive path only. Overlay lookups do not call live GDELT.
 * Holders and trades use the same Data API v2 reads as getHoldersByMarket and getTradesByMarket.
 */

import { archiveConfigured, fromArchive } from "@/lib/newsArchive";
import { CentaurApiError, fetchCentaurEvents } from "@/lib/centaur/client";
import {
  CENTAUR_EVENT_BATCH_PAGES,
  CENTAUR_EVENT_LIMIT,
  HOLDER_LOOKUP_CONCURRENCY,
  HOLDER_SAMPLE_PER_OUTCOME,
  centaurCoverage,
  centaurHistoryCacheKey,
  centaurRangeNarrowed,
  collectCentaurTrades,
  contractNewsPlan,
  isProtocolOrBurnWallet,
  mapNewsMarker,
  mapWhaleBuy,
  normalizeWallet,
  qualifyWhaleVolume,
  recordedUsdVolume,
  selectContractNews,
  whaleProfileImage,
  whaleRequestAllowed,
  whaleTraderName,
  whaleVolumeThresholdUsd,
} from "@/lib/socialSignals/chartOverlays";

const DATA_API_BASE = String(process.env.POLYMARKET_DATA_API_URL || "https://data-api.polymarket.com").replace(/\/$/, "");
const POLY_HEADERS = { Accept: "application/json", "User-Agent": "Lychee/1.0 (+https://lycheedata.com)" };
const CACHE_TTL_MS = 60_000;
const MAX_CACHE = 80;
const cache = new Map();

function remember(key, value) {
  cache.delete(key);
  cache.set(key, { value, expires: Date.now() + CACHE_TTL_MS });
  while (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
}

function cached(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (hit.expires < Date.now()) {
    cache.delete(key);
    return null;
  }
  return hit.value;
}

async function polyGet(path, params, signal) {
  const url = `${DATA_API_BASE}${path}?${params.toString()}`;
  const response = await fetch(url, {
    headers: POLY_HEADERS,
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message = body?.error || body?.message || `Polymarket returned HTTP ${response.status}`;
    throw new Error(typeof message === "string" ? message : "Polymarket request failed");
  }
  return body;
}

async function mapPool(items, concurrency, worker) {
  const out = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const index = next;
      next += 1;
      out[index] = await worker(items[index], index);
    }
  }
  const n = Math.max(1, Math.min(concurrency, items.length || 1));
  await Promise.all(Array.from({ length: items.length ? n : 0 }, () => run()));
  return out;
}

function emitOverlay(onEvent, event) {
  if (typeof onEvent === "function") onEvent(event);
}

async function loadGdeltNews(terms, startMs, endMs, origin) {
  if (!archiveConfigured()) {
    return { status: "unavailable", message: "The news archive is not available." };
  }
  if (origin) {
    // Snap to the same minute buckets as the overlay cache. The news route reads
    // the archive when it is configured and does not fall back to live GDELT
    // after a configured archive error.
    const start = Math.floor(Number(startMs) / 60_000) * 60_000;
    const end = Math.ceil(Number(endMs) / 60_000) * 60_000;
    const params = new URLSearchParams({
      source: "gdelt",
      start: String(start),
      end: String(end),
    });
    for (const term of terms) params.append("terms", term);
    try {
      const response = await fetch(`${origin}/api/news?${params.toString()}`, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(100_000),
      });
      const body = await response.json().catch(() => null);
      if (body && typeof body === "object") return body;
      return { status: "unavailable", message: "News lookup didn't answer." };
    } catch (error) {
      return {
        status: "unavailable",
        message: error instanceof Error ? error.message : "News lookup didn't answer.",
      };
    }
  }
  try {
    return await fromArchive("gdelt", terms, startMs, endMs);
  } catch (error) {
    if (error?.code === "CONFIG") return { status: "unavailable", message: "The news archive is not available." };
    return { status: "unavailable", message: "The news archive didn't answer; trying again shortly." };
  }
}

export async function loadNewsOverlay(input, signal, onEvent) {
  const plan = contractNewsPlan(input.question, input.eventTitle, input.contractLabel);
  emitOverlay(onEvent, { type: "progress", loaded: 0, total: null, delivery: "batch" });
  if (!plan.searchable) {
    return {
      status: "ok",
      markers: [],
      note: "This contract does not name both an entity and a subject, so news was not searched.",
      plan,
      delivery: "batch",
    };
  }
  const result = await loadGdeltNews(plan.searchTerms, input.startMs, input.endMs, input.origin);
  if (signal?.aborted) throw new Error("aborted");
  if (result.status !== "ok" && result.status !== "out_of_range") {
    return {
      status: result.status || "unavailable",
      markers: [],
      note: result.message || "News unavailable.",
      plan,
      delivery: "batch",
    };
  }
  const articles = selectContractNews(result.articles || [], plan);
  const notes = [];
  if (result.message) notes.push(result.message);
  if (!articles.length) notes.push("No headlines matched this contract and window.");
  const markers = articles.map(mapNewsMarker).filter(Boolean);
  if (markers.length) emitOverlay(onEvent, { type: "markers", markers, delivery: "batch" });
  emitOverlay(onEvent, { type: "progress", loaded: 1, total: 1, delivery: "batch" });
  return {
    status: "ok",
    markers,
    note: notes.join(" ") || null,
    plan,
    delivery: "batch",
  };
}

function centaurAccessDenied(error) {
  const status = Number(error?.status);
  const code = String(error?.code || "");
  return status === 401 || status === 403 || /UNAUTHORIZED|FORBIDDEN|ACCESS_DENIED/i.test(code);
}

export async function loadCentaurOverlay(input, signal, onEvent) {
  const assetId = Number(input.assetId);
  const requestedStart = new Date(input.startMs).toISOString();
  const requestedEnd = new Date(input.endMs).toISOString();
  if (!Number.isSafeInteger(assetId) || assetId <= 0) {
    return {
      status: "ok",
      markers: [],
      note: "No Centaur asset is linked to this market.",
      partial: false,
      exhausted: true,
      requestedStart,
      requestedEnd,
      appliedStart: null,
      appliedEnd: null,
      delivery: "batch",
    };
  }
  const historyKey = centaurHistoryCacheKey(assetId, input.startMs, input.endMs);
  const prior = input.cursor ? cached(historyKey) : null;
  const groups = [];
  const seen = new Set(Array.isArray(prior?.markers) ? prior.markers.map((marker) => marker.id) : []);
  const kept = Array.isArray(prior?.markers) ? prior.markers.slice() : [];
  let cursor = String(input.cursor || prior?.nextCursor || "").trim() || null;
  let pages = 0;
  let hasMore = false;
  let applied = prior?.applied || null;
  const startSec = input.startMs / 1000;
  const endSec = input.endMs / 1000;
  emitOverlay(onEvent, { type: "progress", loaded: 0, total: null, delivery: "stream" });
  if (kept.length) emitOverlay(onEvent, { type: "markers", markers: kept, delivery: "stream" });
  try {
    while (pages < CENTAUR_EVENT_BATCH_PAGES) {
      const page = await fetchCentaurEvents({
        assetId,
        startTime: requestedStart,
        endTime: requestedEnd,
        limit: CENTAUR_EVENT_LIMIT,
        cursor,
        signal,
      });
      pages += 1;
      if (page.meta?.appliedTimeRange) applied = page.meta.appliedTimeRange;
      const pageGroups = [{ events: page.results || [] }];
      groups.push(...pageGroups);
      const pageMarkers = collectCentaurTrades(pageGroups, assetId, startSec, endSec).filter((marker) => {
        if (seen.has(marker.id)) return false;
        seen.add(marker.id);
        kept.push(marker);
        return true;
      });
      if (pageMarkers.length) emitOverlay(onEvent, { type: "markers", markers: pageMarkers, delivery: "stream" });
      emitOverlay(onEvent, { type: "progress", loaded: pages, total: null, delivery: "stream" });
      hasMore = Boolean(page.meta?.hasMore && page.meta?.nextCursor);
      cursor = hasMore ? String(page.meta.nextCursor) : null;
      if (!cursor) break;
    }
  } catch (error) {
    if (signal?.aborted) throw error;
    const denied = error instanceof CentaurApiError && centaurAccessDenied(error);
    return {
      status: denied ? "denied" : "unavailable",
      markers: kept,
      note: denied
        ? "Centaur trade events access was denied."
        : error instanceof Error
          ? error.message
          : "Centaur trades unavailable.",
      partial: kept.length > 0,
      exhausted: false,
      nextCursor: cursor,
      requestedStart,
      requestedEnd,
      appliedStart: applied?.startTime || null,
      appliedEnd: applied?.endTime || null,
      delivery: "stream",
    };
  }
  const rangeNarrowed = centaurRangeNarrowed(input.startMs, input.endMs, applied);
  const coverage = centaurCoverage({
    hasMore,
    pages,
    pageCap: CENTAUR_EVENT_BATCH_PAGES,
    rangeNarrowed,
  });
  const times = kept.map((marker) => marker.time).filter((time) => Number.isFinite(time));
  const note = coverage.note || (kept.length ? null : "No Centaur trade events in this window.");
  const value = {
    status: "ok",
    markers: kept.sort((a, b) => a.time - b.time),
    partial: coverage.partial,
    exhausted: !hasMore,
    nextCursor: hasMore ? cursor : null,
    note,
    requestedStart,
    requestedEnd,
    appliedStart: applied?.startTime || null,
    appliedEnd: applied?.endTime || null,
    oldestEventTime: times.length ? new Date(Math.min(...times) * 1000).toISOString() : null,
    newestEventTime: times.length ? new Date(Math.max(...times) * 1000).toISOString() : null,
    applied,
    delivery: "stream",
  };
  remember(historyKey, value);
  return value;
}

function holderWallet(row) {
  return normalizeWallet(row?.proxy_wallet || row?.proxyWallet || row?.wallet || row?.user || row?.address);
}

function holderProfile(row) {
  return {
    avatarUrl: whaleProfileImage(row),
    traderName: whaleTraderName(row),
  };
}

function leaderboardRow(board) {
  const data = board?.data;
  if (Array.isArray(data)) return data[0] || null;
  if (data && typeof data === "object") return data;
  if (Array.isArray(board)) return board[0] || null;
  return board;
}

function sampleHolders(body, yesTokenId, noTokenId) {
  const groups = Array.isArray(body?.data) ? body.data : Array.isArray(body) ? body : [];
  const wallets = [];
  const seen = new Set();
  for (const group of groups) {
    const token = String(group?.token_id || group?.token || "").trim();
    const holders = Array.isArray(group?.holders) ? group.holders : Array.isArray(group) ? group : [];
    let taken = 0;
    for (const holder of holders) {
      if (taken >= HOLDER_SAMPLE_PER_OUTCOME) break;
      const wallet = holderWallet(holder);
      if (!wallet || isProtocolOrBurnWallet(wallet) || seen.has(wallet)) continue;
      seen.add(wallet);
      wallets.push({ wallet, token, ...holderProfile(holder) });
      taken += 1;
    }
    void yesTokenId;
    void noTokenId;
  }
  return wallets;
}

async function walletUsdVolume(wallet, signal) {
  // Wallet-specific all-time overall leaderboard is the existing lookup pattern.
  // That board's `volume` is shares, so qualification uses recorded USD volume
  // from /v2/user-volume. Missing USD volume stays unknown.
  const [volumeResult, boardResult] = await Promise.allSettled([
    polyGet("/v2/user-volume", new URLSearchParams({ user: wallet }), signal),
    polyGet(
      "/v2/leaderboard",
      new URLSearchParams({ user: wallet, time_period: "all", category: "overall" }),
      signal,
    ),
  ]);
  const volume = volumeResult.status === "fulfilled" ? volumeResult.value : null;
  const board = boardResult.status === "fulfilled" ? boardResult.value : null;
  const usd = recordedUsdVolume(volume);
  const boardRow = leaderboardRow(board);
  return { usd, board, ...holderProfile(boardRow) };
}

async function walletBuys(wallet, conditionId, startSec, endSec, signal) {
  const rows = [];
  let cursor = "";
  for (let page = 0; page < 2; page += 1) {
    const params = new URLSearchParams({
      condition: conditionId,
      user: wallet,
      side: "BUY",
      limit: "50",
      start: String(Math.floor(startSec)),
      end: String(Math.ceil(endSec)),
    });
    if (cursor) params.set("cursor", cursor);
    const body = await polyGet("/v2/trades", params, signal);
    const chunk = Array.isArray(body?.data) ? body.data : [];
    rows.push(...chunk);
    cursor = String(body?.pagination?.next_cursor || "").trim();
    if (!cursor) break;
  }
  return rows;
}

export async function loadWhaleOverlay(input, signal, onEvent) {
  if (!whaleRequestAllowed(input.venue, input.conditionId)) {
    return { status: "rejected", markers: [], note: "Whale Buys is available on Polymarket only.", delivery: "batch" };
  }
  emitOverlay(onEvent, { type: "progress", loaded: 0, total: null, delivery: "stream" });
  const conditionId = String(input.conditionId).trim();
  const snapshotMs = Date.now();
  const holderParams = new URLSearchParams({
    condition: conditionId,
    limit: String(HOLDER_SAMPLE_PER_OUTCOME),
  });
  let holdersBody;
  try {
    holdersBody = await polyGet("/v2/holders", holderParams, signal);
  } catch (error) {
    return {
      status: "unavailable",
      markers: [],
      note: error instanceof Error ? error.message : "Holder sample unavailable.",
      delivery: "stream",
    };
  }
  const sample = sampleHolders(holdersBody, input.yesTokenId, input.noTokenId);
  const threshold = whaleVolumeThresholdUsd();
  const qualified = [];
  let checked = 0;
  emitOverlay(onEvent, { type: "progress", loaded: 0, total: sample.length || 1, delivery: "stream" });
  await mapPool(sample, HOLDER_LOOKUP_CONCURRENCY, async (row) => {
    try {
      const volume = await walletUsdVolume(row.wallet, signal);
      const verdict = qualifyWhaleVolume(volume.usd, threshold);
      if (verdict.qualifies) {
        qualified.push({
          wallet: row.wallet,
          avatarUrl: row.avatarUrl || volume.avatarUrl || null,
          traderName: row.traderName || volume.traderName || null,
        });
      }
    } catch {
      /* unknown volume stays unqualified */
    }
    checked += 1;
    emitOverlay(onEvent, { type: "progress", loaded: checked, total: sample.length || 1, delivery: "stream" });
  });

  const startSec = input.startMs / 1000;
  const endSec = input.endMs / 1000;
  const markers = [];
  const seen = new Set();
  let walletsDone = 0;
  emitOverlay(onEvent, { type: "progress", loaded: 0, total: qualified.length || 1, delivery: "stream" });
  await mapPool(qualified, HOLDER_LOOKUP_CONCURRENCY, async (profile) => {
    const wallet = profile.wallet;
    const fresh = [];
    try {
      const trades = await walletBuys(wallet, conditionId, startSec, endSec, signal);
      for (const trade of trades) {
        const marker = mapWhaleBuy(trade, {
          wallet,
          conditionId,
          yesTokenId: input.yesTokenId,
          noTokenId: input.noTokenId,
          avatarUrl: profile.avatarUrl,
          traderName: profile.traderName,
        });
        if (!marker || seen.has(marker.id)) continue;
        seen.add(marker.id);
        markers.push(marker);
        fresh.push(marker);
      }
    } catch {
      /* keep other wallets */
    }
    if (fresh.length) emitOverlay(onEvent, { type: "markers", markers: fresh, delivery: "stream" });
    walletsDone += 1;
    emitOverlay(onEvent, { type: "progress", loaded: walletsDone, total: qualified.length || 1, delivery: "stream" });
  });

  markers.sort((a, b) => a.time - b.time);
  return {
    status: "ok",
    markers,
    snapshotMs,
    thresholdUsd: threshold,
    sampled: sample.length,
    qualified: qualified.length,
    note: null,
    delivery: "stream",
  };
}

export async function loadChartOverlay(input, signal, onEvent) {
  const key = input.cacheKey;
  const hit = key ? cached(key) : null;
  if (hit) {
    emitOverlay(onEvent, { type: "progress", loaded: 0, total: 1, delivery: hit.delivery || "batch" });
    if (Array.isArray(hit.markers) && hit.markers.length) {
      emitOverlay(onEvent, { type: "markers", markers: hit.markers, delivery: hit.delivery || "batch" });
    }
    emitOverlay(onEvent, { type: "progress", loaded: 1, total: 1, delivery: hit.delivery || "batch" });
    return hit;
  }
  let value;
  if (input.layer === "news") value = await loadNewsOverlay(input, signal, onEvent);
  else if (input.layer === "centaur") value = await loadCentaurOverlay(input, signal, onEvent);
  else if (input.layer === "whales") value = await loadWhaleOverlay(input, signal, onEvent);
  else value = { status: "rejected", markers: [], note: "Unknown overlay layer.", delivery: "batch" };
  if (key && value.status === "ok" && input.layer !== "centaur") remember(key, value);
  return value;
}
