/**
 * News sources already used by Lychee. This module names them for the Jarvis
 * catalog and data.query path. It does not add a second news backend.
 */

export const NEWS_PULSE_SOURCE_ID = "lychee.newsPulse";
export const NEWS_ARCHIVE_SOURCE_ID = "news.archive";

const ALIASES = Object.freeze({
  lychee_news_headlines: NEWS_PULSE_SOURCE_ID,
  lychee_news: NEWS_PULSE_SOURCE_ID,
  "lychee.news": NEWS_PULSE_SOURCE_ID,
  news_pulse: NEWS_PULSE_SOURCE_ID,
  search_news: NEWS_ARCHIVE_SOURCE_ID,
});

export function canonicalNewsSourceId(sourceId) {
  const id = String(sourceId || "").trim();
  if (!id) return "";
  if (id === NEWS_PULSE_SOURCE_ID || id === NEWS_ARCHIVE_SOURCE_ID) return id;
  return ALIASES[id] || "";
}

export function isNewsSourceId(sourceId) {
  return Boolean(canonicalNewsSourceId(sourceId));
}

function isoFromNewsTime(value) {
  if (value == null || value === "") return "";
  if (typeof value === "number" || /^\d+$/.test(String(value))) {
    const n = Number(value);
    return new Date(n > 1e12 ? n : n * 1000).toISOString();
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : "";
}

function inPublicationWindow(iso, startUtc, endUtc) {
  const ts = Date.parse(iso || "");
  const from = Date.parse(startUtc || "");
  const to = Date.parse(endUtc || "");
  if (!Number.isFinite(ts)) return true;
  if (Number.isFinite(from) && ts < from) return false;
  if (Number.isFinite(to) && ts > to) return false;
  return true;
}

export function flattenNewsPulseItems(items = []) {
  const rows = [];
  for (const item of items || []) {
    const markets = Array.isArray(item.markets) && item.markets.length ? item.markets : [null];
    for (const market of markets) {
      rows.push({
        headline: item.headline || "",
        source: item.source || "",
        publishedAt: isoFromNewsTime(item.t || item.publishedAt),
        url: item.url || "",
        venue: market?.venue || "",
        market: market?.title || "",
        marketId: market?.ticker || market?.condition_id || market?.conditionId || "",
        condition_id: market?.condition_id || market?.conditionId || "",
        ticker: market?.ticker || "",
        price: market?.price ?? "",
        price_change: market?.price_change ?? "",
        price_change_window: market?.price_change_window || "",
        price_as_of: isoFromNewsTime(market?.price_as_of) || "",
      });
    }
  }
  return rows;
}

export async function pullNewsSource(sourceId, args = {}, deps = {}) {
  const canonical = canonicalNewsSourceId(sourceId);
  const limit = Math.min(80, Math.max(1, Number(args.limit) || 25));
  if (canonical === NEWS_PULSE_SOURCE_ID) {
    const getNewsPulseFeed = deps.getNewsPulseFeed || (await import("@/lib/newsPulse")).getNewsPulseFeed;
    const feed = await getNewsPulseFeed({ force: false });
    const demo = Boolean(feed?.demo);
    if (demo) {
      const error = new Error("Demo headlines are not live news coverage.");
      error.code = "unavailable";
      throw error;
    }
    const rows = flattenNewsPulseItems(feed?.items || [])
      .filter((row) => inPublicationWindow(row.publishedAt, args.start_utc, args.end_utc))
      .slice(0, limit);
    return {
      meta: { id: NEWS_PULSE_SOURCE_ID, venue: "news" },
      title: "Lychee News headlines",
      rows,
      asOf: feed?.as_of || new Date().toISOString(),
      coverage: "Live Lychee News pulse feed with existing headline-to-market matches.",
    };
  }
  if (canonical === NEWS_ARCHIVE_SOURCE_ID) {
    const query = String(args.query || "").trim();
    if (!query) {
      const error = new Error("news.archive needs a query or terms.");
      error.code = "needs_clarification";
      throw error;
    }
    const searchNewsHeadlines = deps.searchNewsHeadlines || (await import("@/lib/mcp/data/news")).searchNewsHeadlines;
    const startMs = Date.parse(args.start_utc || "");
    const endMs = Date.parse(args.end_utc || "");
    const pulled = await searchNewsHeadlines({
      query,
      limit,
      startMs: Number.isFinite(startMs) ? startMs : null,
      endMs: Number.isFinite(endMs) ? endMs : null,
    });
    const rows = (pulled.articles || pulled.rows || []).slice(0, limit).map((row) => ({
      headline: row.title || row.headline || "",
      source: row.source || "",
      publishedAt: row.published_at_iso || isoFromNewsTime(row.published_at || row.t),
      url: row.publisher_url || row.url || "",
      provider: row.provider || pulled.provider || "",
    }));
    return {
      meta: { id: NEWS_ARCHIVE_SOURCE_ID, venue: "news" },
      title: `News · ${query}`,
      rows,
      asOf: new Date().toISOString(),
      coverage: pulled.source || "Lychee news archive or Google News fallback.",
    };
  }
  throw new Error(`Unknown news source ${sourceId}.`);
}
