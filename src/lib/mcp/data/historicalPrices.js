import { kalshiLiveUrl } from "@/lib/kalshiLive/kalshiLiveApiBase";
import { dataApiBase, getJson, inRange, iso, number, seconds, withQuery } from "@/lib/mcp/data/historicalCommon";

/** Polymarket Data API v2 price series for one outcome token. */
export async function fetchPolymarketPriceSeries(tokenId, window = {}, ctx = {}) {
  const windows = [];
  if (window.start != null && window.end != null) {
    const start = Math.floor(window.start);
    const end = Math.ceil(window.end);
    const chunk = 15 * 86400;
    for (let s = start; s < end; s += chunk) {
      windows.push({ start: s, end: Math.min(end, s + chunk) });
    }
  } else {
    const allowed = new Set(["max", "1m", "1w", "1d", "6h", "1h"]);
    const interval = window.interval === "all" ? "max" : window.interval || "max";
    windows.push({ interval: allowed.has(interval) ? interval : "max" });
  }

  const byTime = new Map();
  const load = async (w) => {
    let cursor = "";
    const seen = new Set();
    for (let page = 0; page < 100; page += 1) {
      const body = await getJson(
        withQuery(`${dataApiBase()}/v2/prices-history`, {
          token_id: tokenId,
          ...w,
          limit: 10000,
          cursor,
        }),
        ctx,
      );
      const list = Array.isArray(body?.data) ? body.data : [];
      for (const row of list) {
        const t = seconds(row?.timestamp ?? row?.t);
        const p = number(row?.price ?? row?.p);
        if (t != null && p != null) byTime.set(t, { t, p });
      }
      const next = body?.pagination?.has_more ? String(body.pagination.next_cursor || "") : "";
      if (!next || seen.has(next)) break;
      seen.add(next);
      cursor = next;
    }
  };
  for (let i = 0; i < windows.length; i += 4) {
    await Promise.all(windows.slice(i, i + 4).map(load));
  }
  return [...byTime.values()].sort((a, b) => a.t - b.t);
}

export async function fetchMarketPrices(market, range, ctx = {}) {
  const rows = [];
  if (market.venue === "polymarket") {
    const tokens = (market.tokens || []).slice(0, 2);
    if (!tokens.length) throw new Error(`No outcome tokens for Polymarket market ${market.id}.`);
    const series = await Promise.all(
      tokens.map((token) => {
        // The full-life series is one request; filter it locally for date ranges.
        return fetchPolymarketPriceSeries(token, { interval: "max" }, ctx);
      }),
    );
    series.forEach((points, i) => {
      for (const p of points) {
        if (!inRange(p.t, range)) continue;
        rows.push({
          timestamp: iso(p.t),
          timestamp_unix: Math.floor(p.t),
          t: Math.floor(p.t),
          p: p.p,
          price: p.p,
          venue: "polymarket",
          condition_id: market.id,
          market_title: market.title,
          outcome: market.outcomes?.[i] || (i === 0 ? "Yes" : "No"),
          token_id: tokens[i],
        });
      }
    });
  } else {
    const now = Math.floor(Date.now() / 1000);
    const start = Math.floor(range.start ?? market.open ?? (market.close || now) - 365 * 86400);
    const end = Math.ceil(Math.min(range.end ?? now, market.closed && market.close ? market.close : now));
    if (end <= start) return rows;
    const span = end - start;
    const period = span / 3600 <= 2000 ? 60 : 1440;
    const chunk = 4000 * period * 60;
    const ticker = encodeURIComponent(market.id);
    const series = encodeURIComponent(market.series || String(market.event || market.id).split("-")[0]);
    const historical = `historical/markets/${ticker}/candlesticks`;
    const live = `series/${series}/markets/${ticker}/candlesticks`;
    const paths = market.home === "live" ? [live, historical] : [historical, live];
    const byTime = new Map();
    let lastError = null;
    let succeeded = false;
    for (const path of paths) {
      try {
        for (let s = start; s < end; s += chunk) {
          const body = await getJson(
            withQuery(kalshiLiveUrl(path), {
              start_ts: s,
              end_ts: Math.min(end, s + chunk),
              period_interval: period,
            }),
            { ...ctx, allow404: true },
          );
          if (!body) break;
          succeeded = true;
          for (const c of body.candlesticks || []) {
            const t = seconds(c.end_period_ts);
            if (t == null || !inRange(t, range)) continue;
            const price = c.price || {};
            const pick = (k) => number(price[`${k}_dollars`] ?? price[k]);
            const close = pick("close") ?? pick("previous");
            byTime.set(t, {
              timestamp: iso(t),
              timestamp_unix: Math.floor(t),
              t: Math.floor(t),
              p: close,
              price: close,
              venue: "kalshi",
              ticker: market.id,
              market_title: market.title,
              outcome: "Yes",
              open: pick("open"),
              high: pick("high"),
              low: pick("low"),
              volume: number(c.volume_fp ?? c.volume),
            });
          }
        }
        // A live market that spans the archive cutoff can have older candles only in the archive.
        if (path === historical) break;
      } catch (err) {
        lastError = err;
        if (path === historical) break;
      }
    }
    if (!succeeded && lastError) throw lastError;
    rows.push(...byTime.values());
  }
  return rows.sort((a, b) => a.t - b.t);
}
