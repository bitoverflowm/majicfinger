import { resolveAthenaTableName } from "@/lib/dataLake/athenaTableMap";
import { epochBigintToSecondsExpr } from "@/lib/dataLake/epochBigintSql";
import { marketOutcomes, priceFill } from "@/components/dashboardComposer/polymarketTradeFills";
import { array, iso, LAKE_END, number, seconds, sleep } from "@/lib/mcp/data/historicalCommon";

const EXCHANGES = [
  "0x4bfb41d5b3570defd03c39a9a4d8de6bd8b8982e",
  "0xc5d563a36ae78145c45a50134d48a1215220f80a",
];

export function lakeDatabase(venue) {
  const poly = String(process.env.DATA_LAKE_ATHENA_DATABASE || "").trim();
  const kalshi = String(process.env.DATA_LAKE_ATHENA_DATABASE_KALSHI || "").trim();
  return venue === "kalshi" && kalshi ? kalshi : poly;
}

export function lakeConfigured(venue) {
  return Boolean(
    lakeDatabase(venue) &&
      String(process.env.DATA_LAKE_ATHENA_OUTPUT_S3_URI || "").trim().startsWith("s3://"),
  );
}

const lit = (value) => `'${String(value).replace(/'/g, "''")}'`;

function table(venue, name) {
  const t = resolveAthenaTableName(venue, name);
  if (!t || !/^[a-zA-Z0-9_]+$/.test(t)) throw new Error(`Historical table ${venue}.${name} is unavailable.`);
  return `"${t}"`;
}

function blockTime(col) {
  const text = `CAST(${col} AS varchar)`;
  return `COALESCE(
    CASE WHEN regexp_like(${text}, '^[0-9]+(\\.[0-9]+)?$')
      THEN ${epochBigintToSecondsExpr(`TRY_CAST(${text} AS DOUBLE)`)} END,
    TRY(to_unixtime(from_iso8601_timestamp(${text}))),
    TRY(to_unixtime(TRY_CAST(replace(${text}, ' UTC', '') AS timestamp)))
  )`;
}

export function buildLakeTradesSql(market, range, offset = 0, limit = 2000) {
  const skip = Math.max(0, Math.floor(offset));
  const take = Math.max(1, Math.floor(limit));
  let inner;
  let order;
  if (market.venue === "polymarket") {
    const tokens = (market.tokens || []).map(String).filter((t) => /^\d+$/.test(t));
    if (!tokens.length) throw new Error("This Polymarket market has no outcome tokens.");
    const list = tokens.map(lit).join(", ");
    const time = `COALESCE(${blockTime('b."timestamp"')}, ${epochBigintToSecondsExpr('t."timestamp"')})`;
    inner = `
SELECT t."block_number", t."log_index", t."transaction_hash", t."maker", t."taker",
       t."maker_asset_id", t."taker_asset_id", t."maker_amount", t."taker_amount", t."fee",
       ${time} AS trade_time
FROM ${table("polymarket", "trades")} t
LEFT JOIN (
  SELECT "block_number", MAX("timestamp") AS "timestamp"
  FROM ${table("polymarket", "blocks")}
  GROUP BY "block_number"
) b ON t."block_number" = b."block_number"
WHERE (CAST(t."maker_asset_id" AS varchar) IN (${list}) OR CAST(t."taker_asset_id" AS varchar) IN (${list}))
  AND (t."taker" IS NULL OR LOWER(t."taker") NOT IN (${EXCHANGES.map(lit).join(", ")}))`;
    order = "trade_time DESC NULLS LAST, block_number DESC, log_index DESC, transaction_hash DESC";
  } else {
    inner = `
SELECT "trade_id", "ticker", "count", "yes_price", "no_price", "taker_side",
       ${epochBigintToSecondsExpr('"created_time"')} AS trade_time
FROM ${table("kalshi", "trades")}
WHERE LOWER("ticker") = ${lit(String(market.id).toLowerCase())}`;
    order = "trade_time DESC NULLS LAST, trade_id DESC";
  }
  const filters = [`(trade_time IS NULL OR trade_time < ${LAKE_END})`];
  if (range.start != null) filters.push(`trade_time >= ${Number(range.start)}`);
  if (range.end != null) filters.push(`trade_time <= ${Number(range.end)}`);
  return `SELECT * FROM (
SELECT h.*, ROW_NUMBER() OVER (ORDER BY ${order}) AS row_num
FROM (${inner}
) h
WHERE ${filters.join(" AND ")}
) ranked
WHERE row_num > ${skip} AND row_num <= ${skip + take}
ORDER BY row_num
LIMIT ${take}`;
}

function records(result) {
  const cols = result.columns || [];
  return (result.rows || []).map((cells) => Object.fromEntries(cols.map((c, i) => [c, cells[i] ?? null])));
}

async function aws() {
  return import("@/lib/awsClients");
}

export async function startLakeQuery(venue, sql) {
  const { getAthenaClient, StartQueryExecutionCommand } = await aws();
  const output = String(process.env.DATA_LAKE_ATHENA_OUTPUT_S3_URI || "").trim();
  const { QueryExecutionId } = await getAthenaClient().send(
    new StartQueryExecutionCommand({
      QueryString: sql,
      WorkGroup: process.env.DATA_LAKE_ATHENA_WORKGROUP || "primary",
      ResultConfiguration: { OutputLocation: output.endsWith("/") ? output : `${output}/` },
      QueryExecutionContext: {
        Catalog: process.env.DATA_LAKE_ATHENA_CATALOG || "AwsDataCatalog",
        Database: lakeDatabase(venue),
      },
      ResultReuseConfiguration: { ResultReuseByAgeConfiguration: { Enabled: true, MaxAgeInMinutes: 60 } },
    }),
  );
  if (!QueryExecutionId) throw new Error("Historical archive did not start the query.");
  return QueryExecutionId;
}

/**
 * Read the next chunk of a reusable archive query, keeping its position in `state`.
 * Reusing one query avoids rescanning the archive for every continuation.
 */
export async function readLakeChunk(state, { deadline, limit }) {
  const { getAthenaClient, GetQueryExecutionCommand, GetQueryResultsCommand } = await aws();
  const client = getAthenaClient();
  for (;;) {
    const { QueryExecution } = await client.send(new GetQueryExecutionCommand({ QueryExecutionId: state.id }));
    const status = QueryExecution?.Status?.State;
    if (status === "SUCCEEDED") break;
    if (status === "FAILED" || status === "CANCELLED") {
      throw new Error(QueryExecution?.Status?.StateChangeReason || `Historical archive query ${status}`);
    }
    if (Date.now() >= deadline) return { rows: [], pending: true, done: false };
    await sleep(Math.min(500, Math.max(1, deadline - Date.now())));
  }

  const rows = [];
  while (rows.length < limit && !state.done) {
    const page = await client.send(
      new GetQueryResultsCommand({
        QueryExecutionId: state.id,
        NextToken: state.token || undefined,
        MaxResults: 1000,
      }),
    );
    const meta = page.ResultSet?.ResultSetMetadata?.ColumnInfo || [];
    if (meta.length) state.columns = meta.map((c) => c.Name || "");
    const data = (page.ResultSet?.Rows || []).slice(state.token ? 0 : 1);
    let offset = state.offset || 0;
    while (offset < data.length && rows.length < limit) {
      const cells = data[offset].Data || [];
      rows.push(Object.fromEntries((state.columns || []).map((c, i) => [c, cells[i]?.VarCharValue ?? ""])));
      offset += 1;
    }
    if (offset < data.length) {
      state.offset = offset;
      break;
    }
    state.offset = 0;
    if (page.NextToken) state.token = page.NextToken;
    else {
      state.done = true;
      state.token = "";
    }
  }
  return { rows, pending: false, done: Boolean(state.done) };
}

export function normalizeLakeRows(market, rows) {
  return rows.map((row) => {
    const t = seconds(row.trade_time);
    const base = {
      timestamp: t == null ? null : iso(t),
      timestamp_unix: t == null ? null : Math.floor(t),
      venue: market.venue,
      market_title: market.title,
    };
    if (market.venue === "kalshi") {
      const yes = number(row.yes_price);
      const no = number(row.no_price);
      return {
        ...base,
        ticker: row.ticker || market.id,
        side: row.taker_side ? "BUY" : null,
        outcome: row.taker_side || null,
        price: yes == null ? null : yes / 100,
        yes_price: yes == null ? null : yes / 100,
        no_price: no == null ? null : no / 100,
        size: number(row.count),
        trade_id: row.trade_id || null,
      };
    }
    const tokens = (market.tokens || []).map(String);
    const fill = priceFill(row, tokens, marketOutcomes(market.outcomes));
    const maker = String(row.maker_asset_id ?? "");
    const taker = String(row.taker_asset_id ?? "");
    const token = maker === "0" ? taker : taker === "0" ? maker : tokens.includes(maker) ? maker : taker;
    const hash = String(row.transaction_hash || "");
    return {
      ...base,
      condition_id: market.id,
      side: fill.side || null,
      outcome: fill.outcome || null,
      price: fill.price,
      size: fill.size,
      proxy_wallet: row.taker ? String(row.taker).toLowerCase() : null,
      maker: row.maker ? String(row.maker).toLowerCase() : null,
      token_id: token || null,
      transaction_hash: hash && !hash.startsWith("0x") ? `0x${hash}` : hash || null,
    };
  });
}

/** Look up a market that the venue APIs no longer return. */
export async function findLakeMarket(venue, id, { deadline }) {
  if (!lakeConfigured(venue)) return null;
  const { runAthenaSqlQuery } = await import("@/lib/dataLake/runAthenaSelect");
  const sql =
    venue === "kalshi"
      ? `SELECT "ticker", "event_ticker", "title", "status", "result", "volume", "open_time", "close_time"
FROM ${table("kalshi", "markets")} WHERE LOWER("ticker") = ${lit(String(id).toLowerCase())}
ORDER BY "_fetched_at" DESC LIMIT 1`
      : `SELECT "id", "condition_id", "question", "slug", "outcomes", "clob_token_ids", "volume", "closed", "created_at", "end_date"
FROM ${table("polymarket", "markets")} WHERE LOWER("condition_id") = ${lit(String(id).toLowerCase())}
ORDER BY "_fetched_at" DESC LIMIT 1`;
  const result = await runAthenaSqlQuery({
    sql,
    database: lakeDatabase(venue),
    maxWaitMs: Math.max(1000, Math.min(15000, deadline - Date.now())),
    rowLimit: 1,
  });
  const row = records(result)[0];
  if (!row) return null;
  if (venue === "kalshi") {
    return {
      venue,
      id: row.ticker,
      title: row.title || row.ticker,
      event: row.event_ticker || null,
      closed: true,
      result: row.result || null,
      volume: number(row.volume),
      open: seconds(row.open_time),
      close: seconds(row.close_time),
      home: "lake",
    };
  }
  return {
    venue,
    id: row.condition_id,
    title: row.question || row.slug || row.condition_id,
    slug: row.slug || null,
    event: null,
    closed: true,
    volume: number(row.volume),
    open: seconds(row.created_at),
    close: seconds(row.end_date),
    tokens: array(row.clob_token_ids).map(String),
    outcomes: array(row.outcomes).map(String),
    home: "lake",
  };
}
