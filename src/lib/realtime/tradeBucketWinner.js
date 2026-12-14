/**
 * One bucket-winner rule for chart Minute/Hour/Day:
 * latest trade by **original** timestamp, with a stable trade_id tie-breaker.
 *
 * Used for initial load, live deltas, and correction rebuilds.
 * Plot X uses bucket_time / created_time (bucket floor); original stays on
 * original_created_time.
 */

/** @param {object | null | undefined} row */
export function originalTradeTimeMs(row) {
  const raw =
    row?.original_created_time ??
    row?.created_time ??
    row?.created_ts ??
    row?.ts ??
    row?.timestamp ??
    row?.observed_at;
  if (raw == null || raw === "") return null;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw < 1e12 ? raw * 1000 : raw;
  }
  const ms = Date.parse(String(raw));
  return Number.isFinite(ms) ? ms : null;
}

/** @param {object | null | undefined} row */
export function tradeIdKey(row) {
  return String(row?.trade_id ?? "").trim();
}

/**
 * @param {number} originalMs
 * @param {number} bucketMs
 */
export function bucketFloorMs(originalMs, bucketMs) {
  const ms = Math.max(1, Math.floor(Number(bucketMs) || 0));
  return Math.floor(originalMs / ms) * ms;
}

/**
 * Compare two candidates for the same bucket.
 * @returns {number} >0 if `a` wins, <0 if `b` wins, 0 if identical keys
 */
export function compareBucketWinners(a, b) {
  const ta = originalTradeTimeMs(a);
  const tb = originalTradeTimeMs(b);
  if (ta == null && tb == null) {
    const ida = tradeIdKey(a);
    const idb = tradeIdKey(b);
    if (ida === idb) return 0;
    return ida > idb ? 1 : -1;
  }
  if (ta == null) return -1;
  if (tb == null) return 1;
  if (ta !== tb) return ta > tb ? 1 : -1;
  const ida = tradeIdKey(a);
  const idb = tradeIdKey(b);
  if (ida === idb) return 0;
  // Stable tie-breaker: lexicographically greater trade_id wins.
  return ida > idb ? 1 : -1;
}

/**
 * Point plotted on a bucketed series: X = bucket floor, original ts preserved.
 * @param {object} row
 * @param {number} bucketMs
 */
export function toBucketPlotPoint(row, bucketMs) {
  const originalMs = originalTradeTimeMs(row);
  if (originalMs == null) return null;
  const bucketTime = bucketFloorMs(originalMs, bucketMs);
  return {
    ...row,
    original_created_time: originalMs,
    bucket_time: bucketTime,
    // Hub chart X still reads created_time — keep it as the bucket stamp.
    created_time: bucketTime,
  };
}

/**
 * Fold rows into one winner per bucket (latest original ts + tie-break).
 * @param {object[]} rows
 * @param {number} bucketMs
 * @returns {object[]} newest-bucket-first
 */
export function bucketTradesLatestOriginal(rows, bucketMs) {
  const ms = Math.max(1, Math.floor(Number(bucketMs) || 0));
  /** @type {Map<number, object>} */
  const buckets = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const point = toBucketPlotPoint(row, ms);
    if (!point) continue;
    const key = point.bucket_time;
    const prev = buckets.get(key);
    if (!prev || compareBucketWinners(point, prev) > 0) {
      buckets.set(key, point);
    }
  }
  return [...buckets.values()].sort(
    (a, b) => Number(b.bucket_time) - Number(a.bucket_time),
  );
}

/**
 * Merge existing bucket points with new trades under the same winner rule.
 * @param {object[]} existing
 * @param {object[]} deltaRows
 * @param {number} bucketMs
 */
export function mergeBucketLatestOriginal(existing, deltaRows, bucketMs) {
  return bucketTradesLatestOriginal(
    [...(Array.isArray(existing) ? existing : []), ...(Array.isArray(deltaRows) ? deltaRows : [])],
    bucketMs,
  );
}
