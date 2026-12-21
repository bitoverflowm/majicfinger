/**
 * Server reads for Social Signals chart overlays.
 * News uses the same archive-backed GDELT path as GET /api/news?source=gdelt.
 * Holders and trades use the same Data API v2 reads as getHoldersByMarket and getTradesByMarket.
 */

import { archiveConfigured, fromArchive } from "@/lib/newsArchive";
import { fetchCentaurPartnerFeed } from "@/lib/centaur/client";
import {
  GDELT_REACH_MS,
  gdeltArticles,
  gdeltUrl,
  readGdelt,
  withinWindow,
} from "@/lib/newsSources";
import {
  CENTAUR_FEED_LIMIT,
  CENTAUR_FEED_PAGES,
  HOLDER_LOOKUP_CONCURRENCY,
  HOLDER_SAMPLE_PER_OUTCOME,
  centaurCoverage,
  collectCentaurTrades,
  contractNewsPlan,
  isProtocolOrBurnWallet,
  mapNewsMarker,
  mapWhaleBuy,
  normalizeWallet,
  qualifyWhaleVolume,
  recordedUsdVolume,
  selectContractNews,
  tradeCoverageNote,
  whaleRequestAllowed,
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

async function loadGdeltNews(terms, startMs, endMs, origin) {
  if (origin) {
    // Snap to the same minute buckets as the overlay cache. Millisecond windows
    // otherwise miss the news-route cache and each popup open hits GDELT again.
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
        // News route may wait out GDELT's one-minute cooldown before fetching.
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
  if (archiveConfigured()) {
    try {
      return await fromArchive("gdelt", terms, startMs, endMs);
    } catch (error) {
      if (error?.code !== "CONFIG") {
        return { status: "unavailable", message: "The news archive didn't answer; trying again shortly." };
      }
    }
  }
  const reach = Date.now() - GDELT_REACH_MS;
  if (endMs < reach) return { status: "out_of_range", message: "GDELT only searches the last three months." };
  const from = Math.max(startMs, reach);
  try {
    const response = await fetch(gdeltUrl("artlist", terms, from, endMs), {
      headers: { "User-Agent": "Lychee news lookup" },
      signal: AbortSignal.timeout(30_000),
    });
    const read = readGdelt(await response.text());
    if (read.limited) return { status: "limited", message: "GDELT asked us to slow down; trying again shortly." };
    if (read.message) return { status: "unavailable", message: read.message };
    return { status: "ok", articles: withinWindow(gdeltArticles(read.json), startMs, endMs) };
  } catch (error) {
    return { status: "unavailable", message: error instanceof Error ? error.message : "Couldn't reach GDELT." };
  }
}

export async function loadNewsOverlay(input, signal) {
  const plan = contractNewsPlan(input.question, input.eventTitle, input.contractLabel);
  if (!plan.searchable) {
    return {
      status: "ok",
      markers: [],
      note: "This contract does not name both an entity and a subject, so news was not searched.",
      plan,
    };
  }
  const result = await loadGdeltNews(plan.searchTerms, input.startMs, input.endMs, input.origin);
  if (signal?.aborted) throw new Error("aborted");
  if (result.status !== "ok" && result.status !== "out_of_range") {
    return { status: result.status || "unavailable", markers: [], note: result.message || "News unavailable.", plan };
  }
  const articles = selectContractNews(result.articles || [], plan);
  const notes = [];
  if (result.message) notes.push(result.message);
  if (!articles.length) notes.push("No headlines matched this contract and window.");
  return {
    status: "ok",
    markers: articles.map(mapNewsMarker).filter(Boolean),
    note: notes.join(" ") || null,
    plan,
  };
}

export async function loadCentaurOverlay(input, signal) {
  const assetId = Number(input.assetId);
  if (!Number.isSafeInteger(assetId) || assetId <= 0) {
    return { status: "ok", markers: [], note: "No Centaur asset is linked to this market.", partial: false };
  }
  const groups = [];
  let cursor = null;
  let pages = 0;
  let hasMore = false;
  let oldestWrittenAtMs = null;
  const startIso = new Date(Math.max(input.startMs, Date.now() - 7 * 24 * 60 * 60_000)).toISOString();
  const endIso = new Date(input.endMs).toISOString();
  try {
    while (pages < CENTAUR_FEED_PAGES) {
      const page = await fetchCentaurPartnerFeed({
        kinds: "trade",
        assetIds: [assetId],
        limit: CENTAUR_FEED_LIMIT,
        cursor,
        startTime: startIso,
        endTime: endIso,
        signal,
      });
      pages += 1;
      for (const group of page.results || []) {
        groups.push(group);
        const written = Date.parse(String(group?.writtenAt || ""));
        if (Number.isFinite(written) && (oldestWrittenAtMs == null || written < oldestWrittenAtMs)) oldestWrittenAtMs = written;
      }
      hasMore = Boolean(page.meta?.hasMore && page.meta?.nextCursor);
      cursor = hasMore ? String(page.meta.nextCursor) : null;
      if (!cursor) break;
      if (oldestWrittenAtMs != null && oldestWrittenAtMs <= input.startMs) break;
    }
  } catch (error) {
    if (signal?.aborted) throw error;
    return {
      status: "unavailable",
      markers: [],
      note: error instanceof Error ? error.message : "Centaur trades unavailable.",
      partial: false,
    };
  }
  const startSec = input.startMs / 1000;
  const endSec = input.endMs / 1000;
  const markers = collectCentaurTrades(groups, assetId, startSec, endSec);
  const coverage = centaurCoverage({
    windowStartMs: input.startMs,
    oldestWrittenAtMs,
    hasMore,
    pages,
    pageCap: CENTAUR_FEED_PAGES,
  });
  return {
    status: "ok",
    markers,
    partial: coverage.partial,
    note: coverage.note,
  };
}

function holderWallet(row) {
  return normalizeWallet(row?.proxy_wallet || row?.proxyWallet || row?.wallet || row?.user || row?.address);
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
      wallets.push({ wallet, token });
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
  return { usd, board };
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

export async function loadWhaleOverlay(input, signal) {
  if (!whaleRequestAllowed(input.venue, input.conditionId)) {
    return { status: "rejected", markers: [], note: "Whale Buys is available on Polymarket only." };
  }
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
    };
  }
  const sample = sampleHolders(holdersBody, input.yesTokenId, input.noTokenId);
  const threshold = whaleVolumeThresholdUsd();
  const qualified = [];
  let unknownVolume = 0;
  await mapPool(sample, HOLDER_LOOKUP_CONCURRENCY, async (row) => {
    try {
      const volume = await walletUsdVolume(row.wallet, signal);
      const verdict = qualifyWhaleVolume(volume.usd, threshold);
      if (verdict.status === "unknown") unknownVolume += 1;
      if (verdict.qualifies) qualified.push(row.wallet);
    } catch {
      unknownVolume += 1;
    }
  });

  const startSec = input.startMs / 1000;
  const endSec = input.endMs / 1000;
  const rawTrades = [];
  const markers = [];
  const seen = new Set();
  await mapPool(qualified, HOLDER_LOOKUP_CONCURRENCY, async (wallet) => {
    try {
      const trades = await walletBuys(wallet, conditionId, startSec, endSec, signal);
      rawTrades.push(...trades);
      for (const trade of trades) {
        const marker = mapWhaleBuy(trade, {
          wallet,
          conditionId,
          yesTokenId: input.yesTokenId,
          noTokenId: input.noTokenId,
        });
        if (!marker || seen.has(marker.id)) continue;
        seen.add(marker.id);
        markers.push(marker);
      }
    } catch {
      /* keep other wallets */
    }
  });

  const coverage = tradeCoverageNote(rawTrades);
  const notes = [
    "Buys by qualifying current top holders.",
    `Holder snapshot ${new Date(snapshotMs).toISOString()}.`,
    unknownVolume ? `${unknownVolume} sampled wallet${unknownVolume === 1 ? "" : "s"} had unknown volume and were not treated as whales.` : null,
    coverage,
  ].filter(Boolean);

  markers.sort((a, b) => a.time - b.time);
  return {
    status: "ok",
    markers,
    snapshotMs,
    thresholdUsd: threshold,
    sampled: sample.length,
    qualified: qualified.length,
    note: notes.join(" "),
  };
}

export async function loadChartOverlay(input, signal) {
  const key = input.cacheKey;
  const hit = key ? cached(key) : null;
  if (hit) return hit;
  let value;
  if (input.layer === "news") value = await loadNewsOverlay(input, signal);
  else if (input.layer === "centaur") value = await loadCentaurOverlay(input, signal);
  else if (input.layer === "whales") value = await loadWhaleOverlay(input, signal);
  else value = { status: "rejected", markers: [], note: "Unknown overlay layer." };
  if (key && value.status === "ok") remember(key, value);
  return value;
}
