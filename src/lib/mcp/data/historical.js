import { kalshiLiveUrl } from "@/lib/kalshiLive/kalshiLiveApiBase";
import {
  dataApiBase,
  getJson,
  inRange,
  iso,
  LAKE_END,
  number,
  parseRange,
  seconds,
  withQuery,
} from "@/lib/mcp/data/historicalCommon";
import {
  buildLakeTradesSql,
  lakeConfigured,
  normalizeLakeRows,
  readLakeChunk,
  startLakeQuery,
} from "@/lib/mcp/data/historicalLake";
import { hydrateMarket, inputVenue, resolveHistoricalMarkets } from "@/lib/mcp/data/historicalMarkets";
import { fetchMarketPrices } from "@/lib/mcp/data/historicalPrices";

const PAGE = 1000;
const MAX_PAGES = 60;
const LAKE_QUERY_ROWS = 500000;

const SOURCES = {
  poly_api: "lychee:polymarket-data-api-v2/trades",
  poly_recent: "lychee:polymarket-data-api-v2/trades",
  kalshi_live: "lychee:kalshi-live/trades",
  kalshi_historical: "lychee:kalshi-historical-v2/trades",
  lake: "lychee:historical-archive/trades",
};

function sourceName(market, kind) {
  return kind === "lake" ? `lychee:${market.venue}-historical-archive/trades` : SOURCES[kind];
}

export function planHistoricalSources(market, range, cutoff = null) {
  const lake = lakeConfigured(market.venue);
  const beforeLakeEnd = range.end != null && range.end < LAKE_END;
  const afterLakeEnd = range.start != null && range.start >= LAKE_END;

  if (market.venue === "polymarket") {
    if (!lake || afterLakeEnd || (market.open != null && market.open >= LAKE_END)) return ["poly_api"];
    if (market.closed && market.close != null && market.close < LAKE_END) return ["lake"];
    if (beforeLakeEnd) return ["lake"];
    return ["poly_recent", "lake"];
  }

  if (market.home === "lake") return ["lake"];
  if (market.home === "historical") {
    if (lake && !afterLakeEnd && market.close != null && market.close < LAKE_END) return ["lake"];
    return ["kalshi_historical"];
  }
  const phases = [];
  if (cutoff == null || range.end == null || range.end >= cutoff) phases.push("kalshi_live");
  if (
    (cutoff == null || range.start == null || range.start <= cutoff) &&
    !(cutoff != null && market.open != null && market.open >= cutoff)
  ) {
    phases.push("kalshi_historical");
  }
  return phases.length ? phases : ["kalshi_live"];
}

function fallbackFor(market, phase) {
  if (phase === "lake") {
    if (market.home === "lake") return [];
    return market.venue === "polymarket" ? ["poly_api"] : ["kalshi_historical"];
  }
  if (phase === "kalshi_historical" && lakeConfigured("kalshi")) return ["lake_fallback"];
  return [];
}

function polyRow(row, market) {
  const t = seconds(row.timestamp ?? row.createdAt ?? row.time);
  return {
    timestamp: t == null ? null : iso(t),
    timestamp_unix: t == null ? null : Math.floor(t),
    venue: "polymarket",
    condition_id: market.id,
    market_title: market.title,
    side: row.side || null,
    outcome: row.outcome || null,
    price: number(row.price),
    size: number(row.size ?? row.amount),
    proxy_wallet: row.proxy_wallet || row.proxyWallet || null,
    token_id: row.token_id || row.asset || null,
    transaction_hash: row.transaction_hash || row.transactionHash || null,
  };
}

function kalshiRow(row, market) {
  const t = seconds(row.created_time);
  const yes = number(row.yes_price_dollars) ?? (number(row.yes_price) != null ? Number(row.yes_price) / 100 : null);
  const no = number(row.no_price_dollars) ?? (number(row.no_price) != null ? Number(row.no_price) / 100 : null);
  const outcome = row.taker_outcome_side || row.taker_side || null;
  return {
    timestamp: t == null ? null : iso(t),
    timestamp_unix: t == null ? null : Math.floor(t),
    venue: "kalshi",
    ticker: row.ticker || market.id,
    market_title: market.title,
    side: outcome ? "BUY" : null,
    outcome,
    price: yes,
    yes_price: yes,
    no_price: no,
    size: number(row.count_fp ?? row.count),
    trade_id: row.trade_id || null,
  };
}

function resetPhase(job) {
  job.cursor = "";
  job.offset = 0;
  job.phaseRows = 0;
  job.lake = null;
  job.lakeRows = 0;
}

function advance(job) {
  const phase = job.phases[job.index];
  if (!job.phaseRows) {
    const base = phase === "lake_fallback" ? "" : phase;
    let fallback = base ? fallbackFor(job.market, base) : [];
    // Don't repeat a source that is already planned.
    fallback = fallback.filter((f) => !job.phases.includes(f));
    if (base === "lake" && job.phases.includes("poly_recent") && job.totalRows > 0) {
      // The recent part already came from the API; restarting it would duplicate trades.
      fallback = ["poly_older"];
    }
    if (base === "kalshi_historical") {
      // Only use the lake when the whole Kalshi pull is empty.
      if (job.totalRows > 0) fallback = [];
    }
    if (fallback.length) job.phases.splice(job.index + 1, 0, ...fallback);
  }
  job.index += 1;
  resetPhase(job);
  if (job.index >= job.phases.length) job.done = true;
}

function failPhase(job, err, warnings) {
  const phase = job.phases[job.index];
  const market = job.market;
  if ((phase === "lake" || phase === "lake_fallback") && !job.phaseRows && market.home !== "lake") {
    warnings.push(`${market.title}: historical archive unavailable (${err.message}). Trying the venue's trade history.`);
    advance(job);
    return;
  }
  if ((phase === "poly_recent" || phase === "poly_api") && !job.phaseRows && lakeConfigured("polymarket")) {
    if (phase === "poly_api" && !job.phases.includes("lake")) {
      warnings.push(`${market.title}: Polymarket trade history unavailable (${err.message}). Trying the historical archive.`);
      job.phases.splice(job.index + 1, 0, "lake");
      job.index += 1;
      resetPhase(job);
      return;
    }
  }
  if ((phase === "lake" || phase === "lake_fallback") && job.lake) {
    // Restart a failed archive query at the next unread row when the caller retries.
    job.lake = null;
  }
  throw err;
}

function phaseRange(job, phase, range) {
  if (phase === "poly_recent") {
    return { start: Math.max(range.start ?? 0, LAKE_END), end: range.end };
  }
  if (phase === "poly_older") {
    return { start: range.start, end: Math.min(range.end ?? LAKE_END, LAKE_END - 0.001) };
  }
  return range;
}

async function apiPage(job, phase, range, ctx) {
  const market = job.market;
  if (market.venue === "polymarket") {
    const body = await getJson(
      withQuery(`${dataApiBase()}/v2/trades`, {
        condition: market.id,
        limit: PAGE,
        cursor: job.cursor,
      }),
      ctx,
    );
    const raw = Array.isArray(body?.data) ? body.data : Array.isArray(body) ? body : null;
    if (!raw) throw new Error("Polymarket returned an unexpected trade history response.");
    const next = body?.pagination?.has_more === false ? "" : String(body?.pagination?.next_cursor || body?.next_cursor || "");
    return { rows: raw.map((r) => polyRow(r, market)), next };
  }
  const path = phase === "kalshi_live" ? "markets/trades" : "historical/trades";
  const body = await getJson(
    withQuery(kalshiLiveUrl(path), {
      ticker: market.id,
      limit: PAGE,
      cursor: job.cursor,
      min_ts: range.start != null ? Math.floor(range.start) : null,
      max_ts: range.end != null ? Math.ceil(range.end) : null,
    }),
    ctx,
  );
  if (!Array.isArray(body?.trades)) throw new Error("Kalshi returned an unexpected trade history response.");
  return { rows: body.trades.map((r) => kalshiRow(r, market)), next: String(body.cursor || "") };
}

function recordBoundary(job, row) {
  const t = seconds(row.timestamp);
  if (t == null) return;
  if (!job.boundary || t < job.boundary.t) {
    job.boundary = { t, ids: row.trade_id ? [row.trade_id] : [] };
  } else if (t === job.boundary.t && row.trade_id) {
    job.boundary.ids.push(row.trade_id);
  }
}

function overlapsLive(job, row) {
  if (!job.boundary) return false;
  const t = seconds(row.timestamp);
  if (t == null) return false;
  if (t > job.boundary.t) return true;
  return t === job.boundary.t && job.boundary.ids.includes(row.trade_id);
}

async function pullTrades(job, range, limit, ctx, warnings) {
  const rows = [];
  const sources = new Set();
  let pages = 0;
  let pending = false;
  let error = null;

  while (!job.done && rows.length < limit) {
    if (Date.now() >= ctx.deadline || pages >= MAX_PAGES) break;
    pages += 1;
    const phase = job.phases[job.index];
    const activeRange = phaseRange(job, phase, range);

    try {
      if (phase === "lake" || phase === "lake_fallback") {
        if (!job.lake) {
          const sql = buildLakeTradesSql(job.market, activeRange, job.lakeRows || 0, LAKE_QUERY_ROWS);
          job.lake = { id: await startLakeQuery(job.market.venue, sql), token: "", offset: 0, columns: [] };
        }
        // Give a slow archive query part of the request budget, then let the caller resume.
        const waitUntil = Math.min(ctx.deadline, Date.now() + 35000);
        const chunk = await readLakeChunk(job.lake, { deadline: waitUntil, limit: limit - rows.length });
        if (chunk.pending) {
          pending = true;
          break;
        }
        const normalized = normalizeLakeRows(job.market, chunk.rows);
        job.lakeRows = (job.lakeRows || 0) + normalized.length;
        job.phaseRows += normalized.length;
        job.totalRows += normalized.length;
        rows.push(...normalized);
        if (normalized.length) sources.add(sourceName(job.market, "lake"));
        if (chunk.done) {
          if (job.lakeRows > 0 && job.lakeRows % LAKE_QUERY_ROWS === 0) {
            job.lake = null;
          } else {
            advance(job);
          }
        }
        continue;
      }

      const page = await apiPage(job, phase, activeRange, ctx);
      let i = job.offset || 0;
      let passedStart = false;
      for (; i < page.rows.length; i += 1) {
        if (rows.length >= limit) break;
        const row = page.rows[i];
        const t = seconds(row.timestamp);
        if (phase === "kalshi_live") recordBoundary(job, row);
        if (phase === "kalshi_historical" && overlapsLive(job, row)) continue;
        if (activeRange.start != null && t != null && t < activeRange.start) {
          passedStart = true;
          break;
        }
        if (!inRange(t, activeRange)) continue;
        rows.push(row);
        job.phaseRows += 1;
        job.totalRows += 1;
        sources.add(sourceName(job.market, phase));
      }

      if (passedStart) {
        advance(job);
      } else if (i < page.rows.length) {
        job.offset = i;
        break;
      } else {
        job.offset = 0;
        if (!page.next) {
          if (job.market.venue === "polymarket" && page.rows.length >= PAGE) {
            warnings.push(`${job.market.title}: Polymarket returned a full page without a continuation cursor; the history may be incomplete.`);
            job.incomplete = true;
          }
          advance(job);
        } else if (page.next === job.cursor) {
          warnings.push(`${job.market.title}: the venue repeated a pagination cursor; the history may be incomplete.`);
          job.incomplete = true;
          advance(job);
        } else {
          job.cursor = page.next;
        }
      }
    } catch (err) {
      if (err.code === "TIMEOUT" || err.name === "TimeoutError" || err.name === "AbortError") {
        if (phase === "lake" && !job.phaseRows && !job.lake) {
          failPhase(job, err, warnings);
          continue;
        }
        pending = true;
        warnings.push(`${job.market.title}: ${err.message} Continue with next_cursor.`);
        break;
      }
      try {
        const before = job.index;
        failPhase(job, err, warnings);
        if (job.index !== before) continue;
      } catch (failure) {
        error = failure.message || String(failure);
        break;
      }
    }
  }
  return { rows, sources: [...sources], pending, error };
}

async function pullPrices(job, range, limit, ctx) {
  try {
    const all = await fetchMarketPrices(job.market, range, ctx);
    const start = job.offset || 0;
    const rows = all.slice(start, start + limit);
    job.offset = start + rows.length;
    job.totalRows += rows.length;
    if (job.offset >= all.length) job.done = true;
    return {
      rows,
      sources: [
        job.market.venue === "polymarket"
          ? "lychee:polymarket-data-api-v2/prices-history"
          : "lychee:kalshi/candlesticks",
      ],
      pending: false,
      error: null,
    };
  } catch (err) {
    return { rows: [], sources: [], pending: false, error: err.message || String(err) };
  }
}

export function publicMarket(m) {
  return {
    venue: m.venue,
    ...(m.venue === "polymarket" ? { condition_id: m.id, slug: m.slug || null } : { ticker: m.id }),
    title: m.title,
    event: m.event_title || m.event || null,
    closed: Boolean(m.closed),
    result: m.result || null,
    volume: m.volume ?? null,
    open_time: m.open != null ? iso(m.open) : null,
    close_time: m.close != null ? iso(m.close) : null,
  };
}

function summarize(rows, kind) {
  let first = null;
  let last = null;
  let size = 0;
  let weighted = 0;
  let priced = 0;
  for (const r of rows) {
    const t = seconds(r.timestamp);
    if (t != null) {
      if (first == null || t < first) first = t;
      if (last == null || t > last) last = t;
    }
    if (kind === "trades" && r.size != null) {
      size += r.size;
      if (r.price != null) {
        weighted += r.price * r.size;
        priced += r.size;
      }
    }
  }
  return {
    first_time: first == null ? null : iso(first),
    last_time: last == null ? null : iso(last),
    ...(kind === "trades"
      ? { total_size: size, volume_weighted_price: priced ? weighted / priced : null }
      : {}),
  };
}

function venuesFor(args) {
  if (args.venue && args.venue !== "both") return [args.venue];
  const specific = [];
  if (args.condition_id) specific.push("polymarket");
  if (args.ticker) specific.push("kalshi");
  if (specific.length) return specific;
  const inferred = inputVenue(args.query);
  if (inferred) return [inferred];
  const q = String(args.query || "");
  const poly = /\bpolymarket\b/i.test(q);
  const kalshi = /\bkalshi\b/i.test(q);
  if (poly !== kalshi) return [poly ? "polymarket" : "kalshi"];
  return ["polymarket", "kalshi"];
}

/** Create the initial state or continue a saved one, and fetch the next batch. */
export async function fetchHistoricalData(args = {}, saved = null) {
  const ctx = { deadline: Date.now() + 70000 };
  const warnings = [];
  const alternatives = [];
  let state = saved;

  if (!state) {
    const range = parseRange(args.start_utc, args.end_utc);
    if (!args.query && !args.condition_id && !args.ticker) {
      throw new Error("Provide query (market name or URL), condition_id, or ticker.");
    }
    const venues = venuesFor(args);
    const count = Math.min(5, Math.max(1, Math.floor(Number(args.markets_per_venue) || 1)));
    const dataType = args.data_type || "trades";
    if (!["trades", "prices", "both"].includes(dataType)) throw new Error("data_type must be trades, prices, or both.");

    const resolved = await Promise.all(
      venues.map(async (venue) => {
        const exactId = venue === "polymarket" ? args.condition_id : args.ticker;
        const input = exactId || args.query;
        if (!input) return { venue, markets: [] };
        try {
          const result = await resolveHistoricalMarkets(venue, input, ctx, { exact: Boolean(exactId) });
          if (!result.markets.length) {
            warnings.push(`No ${venue === "kalshi" ? "Kalshi" : "Polymarket"} market matched "${input}".`);
            return { venue, markets: [] };
          }
          let candidates = result.markets;
          let selected = candidates.slice(0, count);
          if (count > 1 && !result.direct) {
            // Additional markets come from the same event as the best match.
            const best = candidates[0];
            const siblings = candidates.filter((m) => m === best || (best.event && m.event === best.event));
            selected = siblings.slice(0, count);
          }
          const hydrated = await Promise.all(selected.map((m) => hydrateMarket(m, ctx)));
          const ids = new Set(selected.map((m) => m.id));
          candidates = candidates.filter((m) => !ids.has(m.id));
          for (const m of candidates.slice(0, 5)) alternatives.push(publicMarket(m));
          return { venue, markets: hydrated };
        } catch (err) {
          warnings.push(`${venue === "kalshi" ? "Kalshi" : "Polymarket"} market lookup failed: ${err.message}`);
          return { venue, markets: [] };
        }
      }),
    );
    const markets = resolved.flatMap((r) => r.markets);
    if (!markets.length) {
      throw new Error(`No matching historical market found. ${warnings.join(" ")}`.trim());
    }

    let cutoff = null;
    if (markets.some((m) => m.venue === "kalshi" && m.home === "live")) {
      try {
        const body = await getJson(kalshiLiveUrl("historical/cutoff"), ctx);
        cutoff = seconds(body?.trades_created_ts || body?.market_settled_ts);
      } catch {
        // Read both Kalshi feeds when the cutoff is unavailable.
      }
    }

    const jobs = [];
    for (const market of markets) {
      if (dataType === "trades" || dataType === "both") {
        jobs.push({
          market,
          kind: "trades",
          phases: planHistoricalSources(market, range, cutoff),
          index: 0,
          cursor: "",
          offset: 0,
          phaseRows: 0,
          totalRows: 0,
          done: false,
        });
      }
      if (dataType === "prices" || dataType === "both") {
        jobs.push({ market, kind: "prices", offset: 0, totalRows: 0, done: false });
      }
    }
    state = {
      range,
      jobs,
      limit: Math.min(5000, Math.max(1, Math.floor(Number(args.limit) || 2000))),
      query: args.query || args.condition_id || args.ticker,
      batch: 0,
    };
  }

  state.batch += 1;
  const active = state.jobs.filter((j) => !j.done);
  const requested = args.limit != null ? Math.min(5000, Math.max(1, Math.floor(Number(args.limit) || state.limit))) : state.limit;
  // Keep a multi-market response and its saved project within storage limits.
  const limit = Math.max(1, Math.min(requested, Math.floor(10000 / Math.max(1, active.length))));

  const results = await Promise.all(
    active.map(async (job) => {
      const pulled =
        job.kind === "prices"
          ? await pullPrices(job, state.range, limit, ctx)
          : await pullTrades(job, state.range, limit, ctx, warnings);
      return { job, ...pulled };
    }),
  );

  const datasets = results.map(({ job, rows, sources, pending, error }) => {
    const cumulative = job.cumulative || { first: null, last: null, size: 0, weighted: 0, priced: 0 };
    for (const r of rows) {
      const t = seconds(r.timestamp);
      if (t != null) {
        if (cumulative.first == null || t < cumulative.first) cumulative.first = t;
        if (cumulative.last == null || t > cumulative.last) cumulative.last = t;
      }
      if (job.kind === "trades" && r.size != null) {
        cumulative.size += r.size;
        if (r.price != null) {
          cumulative.weighted += r.price * r.size;
          cumulative.priced += r.size;
        }
      }
    }
    job.cumulative = cumulative;
    return {
      job,
      kind: job.kind,
      market: job.market,
      rows,
      sources,
      status: error ? "error" : job.done ? (job.incomplete ? "incomplete" : "complete") : pending ? "pending" : "partial",
      error,
      summary: summarize(rows, job.kind),
      cumulative_summary: {
        first_time: cumulative.first != null ? iso(cumulative.first) : null,
        last_time: cumulative.last != null ? iso(cumulative.last) : null,
        ...(job.kind === "trades"
          ? {
              total_size: cumulative.size,
              volume_weighted_price: cumulative.priced ? cumulative.weighted / cumulative.priced : null,
            }
          : {}),
      },
    };
  });

  if (
    datasets.length &&
    datasets.every((d) => d.error) &&
    datasets.every((d) => !d.rows.length)
  ) {
    const err = new Error(datasets.map((d) => `${d.market.title}: ${d.error}`).join("; "));
    err.state = state;
    throw err;
  }

  return { state, datasets, warnings, alternatives };
}
