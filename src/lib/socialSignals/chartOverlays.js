/**
 * Matching, labels, and request keys for Social Signals chart overlays.
 * Network reads live in chartOverlayLoad.js.
 */

import { actionPriceLabel, priceQualifier } from "./enrichment.js";
import { articleKey, cleanTerms, headlineHits, marketNewsTerms, mergeArticles } from "../newsQuery.js";

export const OVERLAY_LAYERS = ["news", "centaur", "whales"];
export const DEFAULT_WHALE_VOLUME_USD = 1_000_000;
export const HOLDER_SAMPLE_PER_OUTCOME = 10;
export const HOLDER_LOOKUP_CONCURRENCY = 4;
export const CENTAUR_FEED_PAGES = 4;
export const CENTAUR_FEED_LIMIT = 40;
/** Curated partner feed is clamped to a rolling seven-day post window. */
export const CENTAUR_FEED_WINDOW_MS = 7 * 24 * 60 * 60_000;
export const CENTAUR_EVENT_LIMIT = 200;
export const CENTAUR_EVENT_BATCH_PAGES = 5;

/** Verified Polymarket protocol and burn addresses. Other contract wallets stay eligible. */
export const POLYMARKET_PROTOCOL_WALLETS = new Set(
  [
    "0x0000000000000000000000000000000000000000",
    "0x000000000000000000000000000000000000dead",
    "0x4bfb41d5b3570defd03c39a9a4d8de6bd8b8982e", // CTF Exchange
    "0xc5d563a36ae78145c45a50134d48a1215220f80a", // Neg Risk CTF Exchange
    "0xd91e80cf2e7be2e162c6513ced06f1dd0da35296", // Neg Risk Adapter
    "0x4d97dcd97ec945f40cf65f87097ace5ea0476045", // Conditional Tokens
    "0x2791bca1f2de4661ed88a30c99a7a9449aa84174", // USDC.e
  ].map((value) => value.toLowerCase()),
);

const SUBJECT_STOP = new Set(
  (
    "will the a an and or of to in on for by at from with that this year years day days week weeks month months " +
    "market markets price prices get gets hit hits reach reaches what which who whom how why"
  ).split(" "),
);

export function whaleVolumeThresholdUsd(raw = process.env.SOCIAL_SIGNALS_WHALE_VOLUME_USD) {
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_WHALE_VOLUME_USD;
}

export function normalizeWallet(value) {
  const wallet = String(value || "")
    .trim()
    .toLowerCase();
  return /^0x[a-f0-9]{40}$/.test(wallet) ? wallet : "";
}

export function isProtocolOrBurnWallet(value) {
  const wallet = normalizeWallet(value);
  return Boolean(wallet) && POLYMARKET_PROTOCOL_WALLETS.has(wallet);
}

/** Leaderboard `volume` is shares. Only a recorded USD figure can qualify a whale. */
export function recordedUsdVolume(stats) {
  const root = stats && typeof stats === "object" ? stats.data && typeof stats.data === "object" ? stats.data : stats : null;
  if (!root) return null;
  const raw = root.volume_usdc ?? root.volumeUsd ?? root.volume_usd;
  if (raw == null || raw === "") return null;
  const usd = Number(raw);
  return Number.isFinite(usd) && usd >= 0 ? usd : null;
}

export function qualifyWhaleVolume(usd, threshold = whaleVolumeThresholdUsd()) {
  if (usd == null || !Number.isFinite(usd)) return { qualifies: false, status: "unknown" };
  if (usd >= threshold) return { qualifies: true, status: "qualified" };
  return { qualifies: false, status: "below" };
}

export function overlayContractKey(market) {
  if (!market) return "";
  if (market.venue === "kalshi") return `kalshi:${String(market.ticker || "").trim()}`;
  return `polymarket:${String(market.conditionId || "").trim()}`;
}

export function overlayWindowKey(startMs, endMs) {
  const start = Math.floor(Number(startMs) / 60_000) * 60_000;
  const end = Math.ceil(Number(endMs) / 60_000) * 60_000;
  return `${start}:${end}`;
}

export function overlayResultKey({ contract, layer, context, window }) {
  return [contract || "", layer || "", context || "", window || ""].join("|");
}

/** Drop a response whose key is no longer the active slide, layer, or window. */
export function acceptOverlayResponse(activeKey, responseKey) {
  return Boolean(activeKey) && activeKey === responseKey;
}

export function plannedOverlayRequests(enabled) {
  const layers = [];
  if (enabled?.news) layers.push("news");
  if (enabled?.centaur) layers.push("centaur");
  if (enabled?.whales) layers.push("whales");
  return layers;
}

export function whaleRequestAllowed(venue, conditionId) {
  return venue === "polymarket" && Boolean(String(conditionId || "").trim());
}

function yearsIn(text) {
  return [...String(text || "").matchAll(/\b(20\d{2})\b/g)].map((match) => match[1]);
}

function strikesIn(text) {
  const found = [];
  for (const match of String(text || "").matchAll(/\$?\s*(\d{1,3}(?:,\d{3})+|\d{4,})(?:\.\d+)?/g)) {
    const digits = match[1].replace(/,/g, "");
    if (digits.length >= 2) found.push(digits);
  }
  return [...new Set(found)];
}

function contentWords(text, entity) {
  const entityKey = articleKey(entity);
  const words = [];
  for (const match of String(text || "").matchAll(/[A-Za-z][A-Za-z'-]{3,}/g)) {
    const word = match[0].toLowerCase().replace(/'s$/, "");
    if (SUBJECT_STOP.has(word) || entityKey.includes(word)) continue;
    if (!words.includes(word)) words.push(word);
  }
  return words;
}

function expandEntity(entity, text) {
  const key = articleKey(entity);
  const source = String(text || "");
  if ((key === "s p" || key === "s p 500" || key === "spx") && /s\s*&\s*p\s*500/i.test(source)) return "S&P 500";
  if ((key === "nasdaq" || key === "nasdaq 100" || key === "ndx") && /nasdaq[\s-]*100/i.test(source)) return "Nasdaq 100";
  return entity;
}

const ENTITY_ALIASES = {
  "s p 500": ["S&P 500", "SPX", "S&P"],
  "nasdaq 100": ["Nasdaq 100", "Nasdaq-100", "NDX"],
  fed: ["Fed", "Federal Reserve", "FOMC"],
  bitcoin: ["Bitcoin", "BTC"],
  ethereum: ["Ethereum", "Ether", "ETH"],
};

function titleHasPhrase(title, phrase) {
  const text = ` ${articleKey(title)} `;
  const key = articleKey(phrase);
  return Boolean(key) && text.includes(` ${key} `);
}

function headlineNamesEntity(title, entity) {
  if (headlineHits(title, [entity]) > 0) return true;
  const aliases = ENTITY_ALIASES[articleKey(entity)] || [];
  return aliases.some((alias) => titleHasPhrase(title, alias));
}

/**
 * Search and acceptance terms from the parent event.
 * News covers the event, so a selected contract's strike is not required.
 */
export function contractNewsPlan(question, eventTitle = "", contractLabel = "") {
  const contractText = [question, contractLabel].filter(Boolean).join(" ");
  const parent = String(eventTitle || "");
  const basis = String(question || "") || parent || contractText;
  const extracted = marketNewsTerms(basis, parent);
  const rawTerms = extracted.terms.filter(Boolean).map((term) => expandEntity(term, `${basis} ${parent} ${contractText}`));
  const entityTerms = [];
  for (const term of rawTerms) {
    if (term && !entityTerms.some((item) => articleKey(item) === articleKey(term))) entityTerms.push(term);
  }
  const entity = entityTerms[0] || "";
  const matchup = entityTerms.length >= 2 && /\s(vs?\.?|versus)\s/i.test(`${contractText} ${parent}`);
  const years = [...new Set([...yearsIn(contractText), ...yearsIn(parent)])];
  // Years match `\\d{4,}` too. They are reporting periods, not price strikes.
  const strikes = [...new Set([...strikesIn(contractText), ...strikesIn(parent)])].filter((strike) => !years.includes(strike));
  const subjects = [];
  for (const strike of strikes) subjects.push(strike);
  for (const year of years) subjects.push(year);
  for (const word of contentWords(`${contractText} ${parent}`, entityTerms.join(" "))) {
    if (!subjects.includes(word)) subjects.push(word);
  }
  if (matchup && entityTerms[1]) subjects.unshift(entityTerms[1]);
  const keptEntities = matchup ? entityTerms.slice(0, 2) : entity ? [entity] : [];
  const searchTerms = cleanTerms(keptEntities);
  const searchable = keptEntities.length > 0 && searchTerms.length > 0 && (!matchup || searchTerms.length >= 2);
  return {
    entity,
    entityTerms: keptEntities,
    subjects,
    years,
    strikes,
    matchup,
    searchTerms,
    searchable,
  };
}

function sourceLink(value) {
  const url = String(value || "").trim();
  return /^https?:\/\//i.test(url) ? url : "";
}

export function articleMatchesContract(article, plan) {
  if (!plan?.searchable || !article?.title) return false;
  for (const entity of plan.entityTerms) {
    if (!headlineNamesEntity(article.title, entity)) return false;
  }
  const headlineYears = yearsIn(article.title);
  if (plan.years.length && headlineYears.length && !headlineYears.some((year) => plan.years.includes(year))) return false;
  return true;
}

export function selectContractNews(articles, plan) {
  const merged = mergeArticles([Array.isArray(articles) ? articles : []]);
  return merged.filter((article) => articleMatchesContract(article, plan));
}

export function newsTimeLabel(article) {
  if (article?.precision === "seen") return "First seen";
  if (article?.precision === "day") return "Date";
  return "Published";
}

export function mapNewsMarker(article) {
  const t = Number(article?.t);
  if (!article?.title || !Number.isFinite(t)) return null;
  return {
    id: `news:${articleKey(article.title)}`,
    layer: "news",
    time: t > 1e12 ? t / 1000 : t,
    timeMs: t > 1e12 ? t : t * 1000,
    rail: false,
    odds: null,
    label: article.source || article.domain || "News",
    avatarUrl: null,
    initials: String(article.source || article.domain || "N").slice(0, 2).toUpperCase(),
    detail: {
      kind: "news",
      headline: article.title,
      publisher: article.source || article.domain || "Unknown publisher",
      url: article.url || "",
      timeMs: t > 1e12 ? t : t * 1000,
      timeLabel: newsTimeLabel(article),
    },
  };
}

function isoToSec(value) {
  const ms = Date.parse(String(value || ""));
  return Number.isFinite(ms) ? ms / 1000 : null;
}

export function centaurActionLabel(type) {
  const kind = String(type || "")
    .trim()
    .toLowerCase();
  if (kind === "open") return "Opened";
  if (kind === "increase" || kind === "add") return "Added";
  if (kind === "decrease" || kind === "trim") return "Trimmed";
  if (kind === "close") return "Closed";
  return null;
}

export function centaurDirectionLabel(direction) {
  const value = String(direction || "")
    .trim()
    .toLowerCase();
  if (value === "long") return "Long";
  if (value === "short") return "Short";
  return null;
}

/**
 * Map one curated-feed trade event. `timeOfEvent` is the schema's event time.
 * `writtenAt` is the source-message post time and is labeled Posted.
 * Views are opinions and never become trades.
 */
export function centaurReportLabels(event) {
  const labels = [];
  if (event?.assumed === true) labels.push("Inferred");
  if (event?.retrospective === true) labels.push("Retrospective");
  return labels;
}

export function mapCentaurTradeEvent(event, group, assetId) {
  if (!event || event.kind === "view" || event.autoGenerated === true) return null;
  const id = Number(event.id);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const eventAsset = Number(event.assetId ?? event.asset?.id);
  const wanted = Number(assetId);
  if (!Number.isSafeInteger(wanted) || wanted <= 0 || eventAsset !== wanted) return null;
  const eventSec = isoToSec(event.timeOfEvent);
  if (eventSec == null) return null;
  const action = centaurActionLabel(event.type);
  const direction = centaurDirectionLabel(event.direction);
  const price = event.price == null || event.price === "" ? null : Number(event.price);
  const traderId = Number(event.traderId ?? group?.trader?.id);
  const name = group?.trader?.name || group?.source?.identity?.displayName || "Trader";
  const reportLabels = centaurReportLabels(event);
  return {
    id: `centaur:${id}`,
    layer: "centaur",
    time: eventSec,
    rail: true,
    odds: null,
    underlyingPrice: Number.isFinite(price) ? price : null,
    label: name,
    avatarUrl: group?.trader?.avatarUrl || group?.source?.identity?.avatarUrl || null,
    initials: String(name).slice(0, 2).toUpperCase(),
    traderId: Number.isSafeInteger(traderId) && traderId > 0 ? traderId : null,
    detail: {
      kind: "centaur",
      eventId: id,
      messageId: String(event.messageId || "").trim() || null,
      traderId: Number.isSafeInteger(traderId) && traderId > 0 ? traderId : null,
      traderName: name,
      positionId: Number(event.positionId) || null,
      sourceUrl: sourceLink(group?.source?.url),
      action,
      direction,
      price: Number.isFinite(price) ? price : null,
      quoteSymbol: String(event.quoteSymbol || "").trim() || null,
      priceStatus: priceQualifier(event) || (event.priceStatus ? String(event.priceStatus) : null),
      priceKind: actionPriceLabel(event.type),
      timeSec: eventSec,
      timeLabel: "Event time",
      reportLabels,
      venueNote: "Centaur-reported underlying-asset action, not a Kalshi or Polymarket fill.",
    },
  };
}

/** The open signal stays on the source post time, even when a trade happened earlier. */
export function signalPostedMarker(item) {
  const postedSec = isoToSec(item?.writtenAt);
  if (postedSec == null) return null;
  const name = item?.trader?.name || item?.source?.identity?.displayName || "Signal";
  return {
    id: `signal-posted:${String(item?.id || postedSec)}`,
    layer: "centaur",
    time: postedSec,
    rail: true,
    odds: null,
    label: "Signal posted",
    avatarUrl: item?.trader?.avatarUrl || item?.source?.identity?.avatarUrl || null,
    initials: "SP",
    traderId: Number(item?.trader?.id) > 0 ? Number(item.trader.id) : null,
    detail: {
      kind: "signal",
      traderName: name,
      timeSec: postedSec,
      timeLabel: "Signal posted",
      sourceUrl: sourceLink(item?.source?.url),
    },
  };
}

export function collectCentaurTrades(groups, assetId, windowStartSec, windowEndSec) {
  const seen = new Set();
  const markers = [];
  for (const group of groups || []) {
    for (const event of group?.events || []) {
      const marker = mapCentaurTradeEvent(event, group, assetId);
      if (!marker || seen.has(marker.id)) continue;
      if (windowStartSec != null && marker.time < windowStartSec) continue;
      if (windowEndSec != null && marker.time > windowEndSec + 60) continue;
      seen.add(marker.id);
      markers.push(marker);
    }
  }
  return markers.sort((a, b) => a.time - b.time);
}

export function seedCentaurTrades(item, assetId, windowStartSec, windowEndSec) {
  if (!item) return [];
  return collectCentaurTrades([item], assetId, windowStartSec, windowEndSec);
}

export function centaurRangeNarrowed(requestedStartMs, requestedEndMs, applied) {
  const appliedStart = Date.parse(String(applied?.startTime || ""));
  const appliedEnd = Date.parse(String(applied?.endTime || ""));
  if (Number.isFinite(appliedStart) && Number.isFinite(requestedStartMs) && appliedStart > requestedStartMs + 60_000) return true;
  if (Number.isFinite(appliedEnd) && Number.isFinite(requestedEndMs) && appliedEnd < requestedEndMs - 60_000) return true;
  return false;
}

export function centaurCoverage({ hasMore, pages, pageCap, rangeNarrowed }) {
  const reasons = [];
  if (rangeNarrowed) reasons.push("Partial coverage. Centaur narrowed the requested dates.");
  if (hasMore) reasons.push("Partial coverage. Centaur paging stopped before the requested window was exhausted.");
  if (hasMore && pages >= pageCap && !reasons.length) {
    reasons.push("Partial coverage. Centaur paging stopped before the requested window was exhausted.");
  }
  return { partial: reasons.length > 0, note: reasons[0] || null };
}

export function centaurHistoryCacheKey(assetId, startMs, endMs) {
  return `centaur|${Number(assetId) || ""}|${overlayWindowKey(startMs, endMs)}`;
}

export function outcomeFromTrade(trade, yesTokenId, noTokenId) {
  const token = String(trade?.asset || trade?.token_id || trade?.tokenId || trade?.asset_id || "").trim();
  const outcome = String(trade?.outcome || "").trim().toLowerCase();
  if (yesTokenId && token && token === String(yesTokenId)) return "YES";
  if (noTokenId && token && token === String(noTokenId)) return "NO";
  if (outcome === "yes" || outcome === "y") return "YES";
  if (outcome === "no" || outcome === "n") return "NO";
  const index = Number(trade?.outcome_index ?? trade?.outcomeIndex);
  if (index === 0) return "YES";
  if (index === 1) return "NO";
  return null;
}

export function tradeWallet(trade) {
  return normalizeWallet(trade?.proxy_wallet || trade?.proxyWallet || trade?.user || trade?.owner || trade?.maker || "");
}

/** Stable fill identity. A transaction hash alone is not unique. */
export function whaleFillKey(trade, wallet, outcome) {
  const hash = String(trade?.transaction_hash || trade?.transactionHash || trade?.id || "").trim();
  const time = String(trade?.timestamp || trade?.match_time || trade?.created_at || "");
  const size = String(trade?.size ?? trade?.amount ?? "");
  const price = String(trade?.price ?? "");
  const side = String(trade?.side || "").toUpperCase();
  return [wallet, outcome || "", side, time, size, price, hash].join("|");
}

/** Uploaded Polymarket profile photo, when the holder or trade row includes one. */
export function whaleProfileImage(row) {
  const image = String(
    row?.profile_image_optimized || row?.profile_image || row?.profileImage || row?.avatarUrl || "",
  ).trim();
  return /^https?:\/\//i.test(image) ? image : null;
}

/** Public trader name. Wallet-shaped Polymarket names fall through to the pseudonym. */
export function whaleTraderName(row) {
  const candidates = [row?.traderName, row?.name, row?.user_name, row?.userName, row?.username, row?.pseudonym];
  for (const candidate of candidates) {
    const name = String(candidate || "").trim();
    if (!name || /^0x[a-fA-F0-9]{6,}/i.test(name)) continue;
    return name;
  }
  return null;
}

export function mapWhaleBuy(trade, context) {
  const wallet = tradeWallet(trade);
  if (!wallet || (context.wallet && wallet !== context.wallet)) return null;
  if (context.conditionId) {
    const condition = String(trade?.condition_id || trade?.conditionId || trade?.market || "").trim().toLowerCase();
    if (condition && condition !== String(context.conditionId).toLowerCase()) return null;
  }
  const side = String(trade?.side || "").toUpperCase();
  if (side && side !== "BUY") return null;
  const outcome = outcomeFromTrade(trade, context.yesTokenId, context.noTokenId);
  if (!outcome) return null;
  const rawTime = trade?.timestamp ?? trade?.match_time ?? trade?.created_at;
  const timeNum = Number(rawTime);
  const time = Number.isFinite(timeNum) ? (timeNum > 1e12 ? timeNum / 1000 : timeNum) : isoToSec(rawTime);
  if (time == null) return null;
  const shares = Number(trade?.size ?? trade?.amount);
  const price = Number(trade?.price);
  const notional =
    Number.isFinite(shares) && Number.isFinite(price) ? Math.round(shares * price * 100) / 100 : null;
  const fillPrice = Number.isFinite(price) && price >= 0 && price <= 1 ? price : null;
  const yesPrice = fillPrice == null ? null : Math.round((outcome === "NO" ? 1 - fillPrice : fillPrice) * 10000) / 10000;
  const role = String(trade?.trader_side || trade?.traderSide || trade?.role || "").toLowerCase();
  const avatarUrl = whaleProfileImage({ avatarUrl: context.avatarUrl }) || whaleProfileImage(trade);
  const traderName = whaleTraderName({ traderName: context.traderName }) || whaleTraderName(trade) || "";
  return {
    id: `whale:${whaleFillKey(trade, wallet, outcome)}`,
    layer: "whales",
    time,
    rail: false,
    odds: yesPrice,
    label: traderName || `${wallet.slice(0, 6)}…`,
    avatarUrl,
    initials: (traderName || wallet.slice(2, 4)).slice(0, 2).toUpperCase(),
    detail: {
      kind: "whale",
      wallet,
      outcome,
      outcomeLabel: outcome === "NO" ? "NO bought" : "YES bought",
      shares: Number.isFinite(shares) ? shares : null,
      fillPrice: Number.isFinite(price) ? price : null,
      notional,
      timeSec: time,
      role: role === "maker" || role === "taker" ? role : null,
      traderName: traderName || null,
      conditionId: String(context.conditionId || trade?.condition_id || trade?.conditionId || "").trim() || null,
    },
  };
}

/** YES-chart odds for a whale fill, flipped when the popup chart is showing NO. */
export function whaleOddsForChart(marker, chartOutcome) {
  const odds = Number(marker?.odds);
  if (!Number.isFinite(odds)) return null;
  const shown = chartOutcome === "no" ? 1 - odds : odds;
  return Math.round(shown * 10000) / 10000;
}

/** Chart odds at a trade time, from the visible prediction-market series. */
export function chartValueAtTime(points, time, currentValue) {
  const rows = [];
  for (const point of points || []) {
    const t = Number(point?.time);
    const value = Number(point?.value);
    if (!Number.isFinite(t) || !Number.isFinite(value)) continue;
    rows.push({ time: t, value });
  }
  const at = Number(time);
  if (!Number.isFinite(at) || !rows.length) {
    const current = Number(currentValue);
    return Number.isFinite(current) ? current : null;
  }
  rows.sort((a, b) => a.time - b.time);
  if (at <= rows[0].time) return rows[0].value;
  for (let index = 1; index < rows.length; index += 1) {
    const next = rows[index];
    if (next.time < at) continue;
    const prev = rows[index - 1];
    const span = next.time - prev.time;
    const mix = span === 0 ? 1 : (at - prev.time) / span;
    return prev.value + (next.value - prev.value) * mix;
  }
  const current = Number(currentValue);
  return Number.isFinite(current) ? current : rows[rows.length - 1].value;
}

/** Keep simultaneous trade avatars separate instead of a count badge. */
export function spreadWhaleMarkers(placed, gap = 22) {
  const groups = [];
  for (const marker of placed) {
    const group = groups.find((rows) => Math.hypot(rows[0].x - marker.x, rows[0].y - marker.y) <= 16);
    if (group) group.push(marker);
    else groups.push([marker]);
  }
  const spread = [];
  for (const group of groups) {
    group.forEach((marker, index) => {
      const offset = (index - (group.length - 1) / 2) * gap;
      spread.push({
        id: marker.id,
        x: marker.x + offset,
        y: marker.y,
        markers: [marker],
      });
    });
  }
  return spread;
}

export function tradeCoverageNote(trades) {
  const roles = new Set();
  let sawRole = false;
  for (const trade of trades || []) {
    const role = String(trade?.trader_side || trade?.traderSide || trade?.role || "").toLowerCase();
    if (role === "maker" || role === "taker") {
      sawRole = true;
      roles.add(role);
    }
    if (trade?.taker === true) {
      sawRole = true;
      roles.add("taker");
    }
    if (trade?.maker === true || (typeof trade?.maker === "string" && normalizeWallet(trade.maker))) {
      /* maker address is attribution, not a role flag */
    }
  }
  if (!sawRole) return "Trade role was not reported, so maker and taker coverage is unverified.";
  if (roles.has("maker") && roles.has("taker")) return null;
  if (roles.has("taker") && !roles.has("maker")) return "Returned fills are taker-only.";
  if (roles.has("maker") && !roles.has("taker")) return "Returned fills are maker-only.";
  return null;
}

/**
 * Keep a chart overlay card inside the visible chart box.
 * `cardHeight` is the card's full content height; the returned `maxHeight`
 * is the space available inside the chart so taller content can scroll.
 *
 * @param {{
 *   anchorX?: number,
 *   anchorY?: number,
 *   cardWidth?: number,
 *   cardHeight?: number,
 *   areaWidth?: number,
 *   areaHeight?: number,
 *   pad?: number,
 *   gap?: number,
 * }} [input]
 */
export function placeOverlayCard({
  anchorX,
  anchorY,
  cardWidth,
  cardHeight,
  areaWidth,
  areaHeight,
  pad = 8,
  gap = 12,
} = {}) {
  const inset = Math.max(0, Number(pad) || 0);
  const areaW = Math.max(0, Number(areaWidth) || 0);
  const areaH = Math.max(0, Number(areaHeight) || 0);
  const width = Math.max(0, Number(cardWidth) || 0);
  const maxHeight = Math.max(0, areaH - inset * 2);
  const height = Math.min(Math.max(0, Number(cardHeight) || 0), maxHeight);
  const maxLeft = Math.max(inset, areaW - width - inset);
  let left = (Number(anchorX) || 0) - width / 2;
  left = Math.min(Math.max(inset, left), maxLeft);
  const anchor = Number(anchorY) || 0;
  const above = anchor - height - (Number(gap) || 0);
  const below = anchor + (Number(gap) || 0) + 4;
  let top = above >= inset ? above : below;
  const maxTop = Math.max(inset, areaH - height - inset);
  top = Math.min(Math.max(inset, top), maxTop);
  return { left, top, maxHeight };
}

export function clusterMarkers(placed, radius = 16) {
  const clusters = [];
  for (const marker of placed) {
    const hit = clusters.find((cluster) => Math.hypot(cluster.x - marker.x, cluster.y - marker.y) <= radius);
    if (!hit) {
      clusters.push({ id: marker.id, x: marker.x, y: marker.y, markers: [marker] });
      continue;
    }
    hit.markers.push(marker);
    hit.x = hit.markers.reduce((sum, row) => sum + row.x, 0) / hit.markers.length;
    hit.y = hit.markers.reduce((sum, row) => sum + row.y, 0) / hit.markers.length;
    hit.id = `cluster:${hit.markers.map((row) => row.id).join(",")}`;
  }
  return clusters;
}
