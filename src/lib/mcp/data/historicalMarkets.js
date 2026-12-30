import { kalshiLiveSocialUrl, kalshiLiveUrl } from "@/lib/kalshiLive/kalshiLiveApiBase";
import { array, gammaBase, getJson, number, seconds, withQuery } from "@/lib/mcp/data/historicalCommon";
import { findLakeMarket, lakeConfigured, lakeDatabase } from "@/lib/mcp/data/historicalLake";

const STOP = new Set([
  "a", "an", "the", "of", "for", "in", "on", "to", "and", "or", "is", "was", "will", "who", "what",
  "hey", "give", "me", "get", "pull", "show", "all", "historical", "history", "data", "trades", "trade",
  "market", "markets", "please", "from", "polymarket", "kalshi", "like", "every", "past",
]);

function words(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

export function cleanQuery(query) {
  const text = String(query || "").trim();
  if (/^https?:\/\//i.test(text) || !/\s/.test(text)) return text;
  const kept = words(text).filter((w) => !STOP.has(w));
  return kept.length ? kept.join(" ") : text;
}

function stem(w) {
  if (w === "elections" || w === "electoral") return "election";
  if (["president", "presidential", "presidency"].includes(w)) return "president";
  if (["winner", "winners", "wins", "won", "winning"].includes(w)) return "win";
  return w;
}

function tokenSet(text) {
  return new Set(words(text).map(stem));
}

function has(set, word) {
  const w = stem(word);
  if (set.has(w)) return true;
  // "Trump election" refers to the presidential election.
  if (w === "election" && set.has("president")) return true;
  return false;
}

export function polymarketMarket(m, event = null) {
  if (!m || !(m.conditionId || m.condition_id)) return null;
  const ev = event || m.events?.[0] || {};
  const closed = m.closed === true || m.closed === "true";
  const outcomes = array(m.outcomes).map(String);
  const prices = array(m.outcomePrices).map(Number);
  let result = null;
  if (closed && prices.length) {
    const best = prices.indexOf(Math.max(...prices));
    if (prices[best] >= 0.99) result = outcomes[best] || null;
  }
  return {
    venue: "polymarket",
    id: String(m.conditionId || m.condition_id),
    title: String(m.question || m.groupItemTitle || m.title || m.slug || ""),
    slug: m.slug || null,
    event: m.eventSlug || ev.slug || null,
    event_title: ev.title || null,
    label: m.groupItemTitle || null,
    closed,
    result,
    volume: number(m.volumeNum ?? m.volume),
    open: seconds(m.startDate || m.createdAt),
    close: seconds(m.closedTime || m.endDate || m.end_date_iso),
    tokens: array(m.clobTokenIds || m.clob_token_ids).map(String),
    outcomes,
  };
}

export function kalshiMarket(m, event = null, home = "live") {
  if (!m?.ticker) return null;
  const status = String(m.status || "").toLowerCase();
  const eventTicker = m.event_ticker || event?.event_ticker || null;
  return {
    venue: "kalshi",
    id: String(m.ticker),
    title: String(m.title || m.yes_sub_title || m.yes_subtitle || event?.event_title || event?.title || m.ticker),
    event: eventTicker,
    event_title: event?.event_title || event?.title || event?.series_title || null,
    series: event?.series_ticker || (eventTicker ? String(eventTicker).split("-")[0] : String(m.ticker).split("-")[0]),
    label: m.yes_sub_title || m.yes_subtitle || null,
    closed: Boolean(m.result) || ["closed", "settled", "finalized", "determined"].includes(status) || home === "historical",
    result: m.result || null,
    volume: number(m.volume_fp ?? m.volume),
    open: seconds(m.open_time || m.open_ts),
    close: seconds(m.close_time || m.close_ts),
    home,
  };
}

function parseUrl(text) {
  if (!/^(https?:\/\/)?(www\.)?(polymarket\.com|kalshi\.com)\//i.test(text)) return null;
  try {
    const url = new URL(/^https?:/i.test(text) ? text : `https://${text}`);
    const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
    if (url.hostname.endsWith("polymarket.com")) {
      const i = parts.indexOf("event");
      if (i >= 0 && parts[i + 2]) return { venue: "polymarket", value: parts[i + 2] };
      if (i >= 0 && parts[i + 1]) return { venue: "polymarket", value: parts[i + 1] };
      return { venue: "polymarket", value: parts.at(-1) || "" };
    }
    return { venue: "kalshi", value: (parts.at(-1) || "").toUpperCase() };
  } catch {
    return null;
  }
}

export function inputVenue(text) {
  const s = String(text || "").trim();
  const url = parseUrl(s);
  if (url) return url.venue;
  if (/^0x[a-fA-F0-9]{64}$/.test(s) || /^\d{20,}$/.test(s)) return "polymarket";
  return null;
}

async function polyList(key, value, ctx) {
  for (const closed of [false, true]) {
    const body = await getJson(
      withQuery(`${gammaBase()}/markets`, { [key]: value, limit: 5, ...(closed ? { closed: "true" } : {}) }),
      ctx,
    );
    if (Array.isArray(body) && body.length) return body.map((m) => polymarketMarket(m)).filter(Boolean);
  }
  return [];
}

export async function getKalshiHistoricalAwareMarket(ticker, ctx = {}) {
  const t = encodeURIComponent(String(ticker).trim().toUpperCase());
  const live = await getJson(kalshiLiveUrl(`markets/${t}`), { ...ctx, allow404: true });
  if (live?.market?.ticker) return kalshiMarket(live.market, null, "live");
  const old = await getJson(kalshiLiveUrl(`historical/markets/${t}`), { ...ctx, allow404: true });
  if (old?.market?.ticker) return kalshiMarket(old.market, null, "historical");
  return null;
}

async function kalshiEvent(ticker, ctx, scope = "event") {
  const key = scope === "series" ? "series_ticker" : "event_ticker";
  const results = await Promise.allSettled([
    getJson(withQuery(kalshiLiveUrl("markets"), { [key]: ticker, limit: 200 }), ctx),
    getJson(withQuery(kalshiLiveUrl("historical/markets"), { [key]: ticker, limit: 200 }), ctx),
  ]);
  const map = new Map();
  results.forEach((r, i) => {
    if (r.status !== "fulfilled") return;
    for (const m of r.value?.markets || []) {
      const mapped = kalshiMarket(m, null, i === 0 ? "live" : "historical");
      if (mapped && !map.has(mapped.id)) map.set(mapped.id, mapped);
    }
  });
  if (!map.size && results.every((r) => r.status === "rejected")) throw results[0].reason;
  return [...map.values()];
}

/** Direct identifier lookup. Returns null when the input is a text search. */
async function direct(venue, input, ctx) {
  const parsed = parseUrl(input);
  if (parsed && parsed.venue !== venue) return [];
  const text = parsed ? parsed.value : input;
  if (venue === "polymarket") {
    if (/^0x[a-fA-F0-9]{64}$/.test(text)) {
      const found = await polyList("condition_ids", text, ctx);
      if (found.length) return found;
      const lake = await findLakeMarket("polymarket", text, ctx);
      return lake ? [lake] : [];
    }
    if (/^\d{20,}$/.test(text)) return polyList("clob_token_ids", text, ctx);
    if (parsed || /^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(text)) {
      const market = await getJson(`${gammaBase()}/markets/slug/${encodeURIComponent(text)}`, { ...ctx, allow404: true });
      if (market?.conditionId) return [polymarketMarket(market)];
      const event = await getJson(`${gammaBase()}/events/slug/${encodeURIComponent(text)}`, { ...ctx, allow404: true });
      if (Array.isArray(event?.markets) && event.markets.length) {
        return event.markets.map((m) => polymarketMarket(m, event)).filter(Boolean);
      }
      if (parsed) return [];
    }
    return null;
  }

  const tickerish = /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(text);
  const looksTicker =
    parsed ||
    (tickerish && (text.includes("-") || /^KX[A-Z0-9]+$/i.test(text) || (text === text.toUpperCase() && text.length >= 3)));
  if (!looksTicker) return null;
  const ticker = text.toUpperCase();
  const market = await getKalshiHistoricalAwareMarket(ticker, ctx);
  if (market) return [market];
  const event = await kalshiEvent(ticker, ctx, "event");
  if (event.length) return event;
  const series = await kalshiEvent(ticker, ctx, "series");
  if (series.length) return series;
  const lake = await findLakeMarket("kalshi", ticker, ctx);
  if (lake) return [lake];
  return parsed || text.includes("-") ? [] : null;
}

function searchVariants(venue, q) {
  const variants = [q];
  const w = words(q);
  if (w.some((x) => ["election", "elections", "president", "presidential"].includes(x))) {
    const subject = w.filter((x) => !["election", "elections", "president", "presidential", "us", "winner", "win"].includes(x));
    if (venue === "polymarket") {
      variants.push([...subject, "presidential", "election"].join(" "));
    } else {
      variants.push([...subject, "win"].join(" "));
      variants.push(["presidential", "election", ...subject.filter((x) => /^\d{4}$/.test(x))].join(" "));
    }
  }
  return [...new Set(variants.map((v) => v.trim()).filter(Boolean))];
}

async function searchPoly(q, ctx) {
  const body = await getJson(
    withQuery(`${gammaBase()}/public-search`, {
      q,
      limit_per_type: 20,
      keep_closed_markets: 1,
      search_profiles: "false",
    }),
    ctx,
  );
  const out = [];
  for (const ev of body?.events || []) {
    for (const m of ev.markets || []) {
      const mapped = polymarketMarket(m, ev);
      if (mapped) out.push(mapped);
    }
  }
  for (const m of body?.markets || []) {
    const mapped = polymarketMarket(m);
    if (mapped) out.push(mapped);
  }
  return out;
}

async function searchKalshi(q, ctx) {
  const body = await getJson(
    withQuery(kalshiLiveSocialUrl("search/series"), { query: q, order_by: "querymatch", page_size: 20 }),
    ctx,
  );
  return (body?.current_page || []).flatMap((ev) =>
    (ev.markets || []).map((m) => kalshiMarket(m, ev, m.result ? "historical" : "live")).filter(Boolean),
  );
}

function score(market, q) {
  const query = [...new Set(words(q).filter((w) => !STOP.has(w)))];
  if (!query.length) return 0;
  const text = [market.title, market.label, market.event_title, market.event, market.slug, market.id]
    .filter(Boolean)
    .join(" ");
  const set = tokenSet(text);
  for (const t of [market.open, market.close]) {
    if (t != null) set.add(String(new Date(t * 1000).getUTCFullYear()));
  }
  let matched = 0;
  let weight = 0;
  let total = 0;
  for (const w of query) {
    // Generic election wording counts less than the candidate or year.
    const importance = ["election", "elections", "win", "winner"].includes(w) ? 0.6 : 1;
    total += importance;
    if (has(set, w)) {
      matched += 1;
      weight += importance;
    }
  }
  if (!matched) return -1;
  const meaningful = query.filter((w) => !/^(19|20)\d{2}$/.test(w));
  const meaningfulMatches = meaningful.filter((w) => has(set, w)).length;
  if (meaningful.length && meaningfulMatches < Math.ceil(meaningful.length / 2)) return -1;
  const coverage = weight / total;
  const volume = Math.log10(1 + Math.max(0, market.volume || 0));
  let s = coverage * 12 + volume * 0.85;
  if (coverage >= 0.999) s += 2;
  if (market.closed) s += 0.6;
  const normalized = words(q).join(" ");
  if (
    [market.title, market.event_title].some((title) => title && words(title).join(" ") === normalized)
  ) {
    s += 8;
  }
  // Prefer the market for the named candidate within a multi-candidate event.
  const label = tokenSet(market.label || "");
  const own = tokenSet(market.title);
  const specific = query.filter((w) => !["election", "elections", "win", "winner", "president", "presidential"].includes(w) && !/^\d{4}$/.test(w));
  if (specific.length && specific.every((w) => has(label, w) || has(own, w))) s += 1.5;
  const years = query.filter((w) => /^(19|20)\d{2}$/.test(w));
  if (years.some((y) => !set.has(y))) s -= 6;
  return s;
}

export function rankMarkets(markets, q) {
  const unique = new Map();
  for (const m of markets) {
    if (!m?.id) continue;
    const prev = unique.get(m.id);
    if (!prev || (!prev.event_title && m.event_title)) unique.set(m.id, m);
  }
  return [...unique.values()]
    .map((m, index) => ({ m, index, s: score(m, q) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => b.s - a.s || a.index - b.index)
    .map((x) => x.m);
}

async function searchLake(venue, q, ctx) {
  if (!lakeConfigured(venue)) return [];
  const { runAthenaSqlQuery } = await import("@/lib/dataLake/runAthenaSelect");
  const { resolveAthenaTableName } = await import("@/lib/dataLake/athenaTableMap");
  const t = resolveAthenaTableName(venue, "markets");
  if (!t || !/^[a-zA-Z0-9_]+$/.test(t)) return [];
  const terms = words(q).slice(0, 6);
  if (!terms.length) return [];
  const col = venue === "kalshi" ? 'COALESCE("title", \'\') || \' \' || COALESCE("yes_sub_title", \'\')' : 'COALESCE("question", \'\')';
  const where = terms.map((w) => `strpos(LOWER(${col}), '${w.replace(/'/g, "''")}') > 0`).join(" AND ");
  const select =
    venue === "kalshi"
      ? '"ticker", "event_ticker", "title", "yes_sub_title", "status", "result", "volume", "open_time", "close_time"'
      : '"condition_id", "question", "slug", "outcomes", "clob_token_ids", "volume", "closed", "created_at", "end_date"';
  const result = await runAthenaSqlQuery({
    sql: `SELECT ${select} FROM "${t}" WHERE ${where} ORDER BY "volume" DESC LIMIT 40`,
    database: lakeDatabase(venue),
    maxWaitMs: Math.max(1000, Math.min(15000, ctx.deadline - Date.now())),
    rowLimit: 40,
  });
  return (result.rows || []).map((cells) => {
    const r = Object.fromEntries(result.columns.map((c, i) => [c, cells[i]]));
    if (venue === "kalshi") return kalshiMarket(r, null, "lake");
    return {
      venue,
      id: r.condition_id,
      title: r.question || r.slug,
      slug: r.slug || null,
      event: null,
      closed: true,
      volume: number(r.volume),
      open: seconds(r.created_at),
      close: seconds(r.end_date),
      tokens: array(r.clob_token_ids).map(String),
      outcomes: array(r.outcomes).map(String),
      home: "lake",
    };
  });
}

/** Resolve a market name, URL, or identifier, including closed and archived markets. */
export async function resolveHistoricalMarkets(venue, input, ctx, { exact = false } = {}) {
  const text = String(input || "").trim();
  if (exact) {
    if (venue === "kalshi") {
      const market = await getKalshiHistoricalAwareMarket(text, ctx);
      if (market) return { markets: [market], direct: true };
      const event = await kalshiEvent(text.toUpperCase(), ctx);
      if (event.length) return { markets: sortByVolume(event), direct: true };
      const lake = await findLakeMarket("kalshi", text.toUpperCase(), ctx);
      return { markets: lake ? [lake] : [], direct: true };
    }
    const found = await direct("polymarket", text, ctx);
    return { markets: found || [], direct: true };
  }

  const found = await direct(venue, text, ctx);
  if (found) return { markets: found.length > 1 ? sortByVolume(found) : found, direct: true };

  const q = cleanQuery(text);
  const tasks = searchVariants(venue, q).map((v) => searchKalshiOrPoly(venue, v, ctx));
  // Kalshi's site search favors current events; its presidential archive is a separate series.
  if (venue === "kalshi" && /\b(election|elections|president|presidential|presidency)\b/i.test(q)) {
    tasks.push(kalshiEvent("PRES", ctx, "series"));
  }
  const settled = await Promise.allSettled(tasks);
  const all = settled.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  let ranked = rankMarkets(all, q);
  // Venue search can miss archived events when a year is included; retry without the year.
  const withoutYear = words(q).filter((w) => !/^(19|20)\d{2}$/.test(w)).join(" ");
  if (withoutYear && withoutYear !== words(q).join(" ")) {
    const queryWords = words(q);
    const best = ranked[0];
    const bestText = best ? tokenSet([best.title, best.label, best.event_title, best.event, best.slug, best.id].join(" ")) : new Set();
    const incomplete = !best || queryWords.some((w) => !/^(19|20)\d{2}$/.test(w) && !has(bestText, w));
    if (incomplete) {
      const extra = await searchKalshiOrPoly(venue, withoutYear, ctx).catch(() => []);
      ranked = rankMarkets([...all, ...extra], q);
    }
  }
  if (!ranked.length) {
    const lake = await searchLake(venue, q, ctx).catch(() => []);
    ranked = rankMarkets(lake, q);
  }
  if (!ranked.length && settled.length && settled.every((r) => r.status === "rejected")) {
    throw settled[0].reason;
  }
  return { markets: ranked, direct: false };
}

function searchKalshiOrPoly(venue, q, ctx) {
  return venue === "kalshi" ? searchKalshi(q, ctx) : searchPoly(q, ctx);
}

function sortByVolume(markets) {
  return [...markets].sort((a, b) => (b.volume || 0) - (a.volume || 0));
}

/** Fill in full metadata for a market found through Kalshi's search index. */
export async function hydrateMarket(market, ctx) {
  if (market.venue !== "kalshi") return market;
  const full = await getKalshiHistoricalAwareMarket(market.id, ctx);
  if (!full) return market;
  return {
    ...full,
    event_title: market.event_title || full.event_title,
    series: market.series || full.series,
  };
}
