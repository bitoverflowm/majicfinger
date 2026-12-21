/**
 * Normalize Centaur asset-research payloads.
 * Positioning percentages are the split of eligible open positions, not capital or odds.
 */

function finite(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function positiveId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function clean(value) {
  return String(value || "").trim();
}

/**
 * @param {unknown} body
 * @param {number} assetId
 */
export function normalizeAssetPositioning(body, assetId) {
  const id = positiveId(assetId);
  const data = body?.data && typeof body.data === "object" ? body.data : body;
  const results = Array.isArray(data?.results) ? data.results : [];
  const missing = Array.isArray(data?.meta?.missingAssetIds)
    ? data.meta.missingAssetIds.map((value) => Number(value))
    : [];
  const row = results.find((item) => Number(item?.assetId) === id) || null;
  if (!id || !row || missing.includes(id)) {
    return { status: "missing", assetId: id };
  }

  const openLongPositionsCount = finite(row.openLongPositionsCount);
  const openShortPositionsCount = finite(row.openShortPositionsCount);
  const totalOpenPositionsCount = finite(row.totalOpenPositionsCount);
  const distinctHoldersCount = finite(row.distinctHoldersCount);
  const longPercentage = finite(row.longPercentage);
  const shortPercentage = finite(row.shortPercentage);
  const dataComputedAt = clean(row.dataComputedAt) || null;

  if (totalOpenPositionsCount === 0) {
    return {
      status: "empty",
      assetId: id,
      openLongPositionsCount: openLongPositionsCount ?? 0,
      openShortPositionsCount: openShortPositionsCount ?? 0,
      totalOpenPositionsCount: 0,
      distinctHoldersCount: distinctHoldersCount ?? 0,
      longPercentage: null,
      shortPercentage: null,
      dataComputedAt,
    };
  }

  if (longPercentage == null || shortPercentage == null || totalOpenPositionsCount == null) {
    return { status: "missing", assetId: id };
  }

  return {
    status: "ready",
    assetId: id,
    openLongPositionsCount,
    openShortPositionsCount,
    totalOpenPositionsCount,
    distinctHoldersCount,
    longPercentage,
    shortPercentage,
    dataComputedAt,
  };
}

/**
 * Exact asset match inside the shared Smart Money ranking. No inferred asset.
 * @param {unknown} body
 * @param {number} assetId
 */
export function matchSmartMoney(body, assetId) {
  const id = positiveId(assetId);
  const data = body?.data && typeof body.data === "object" ? body.data : body;
  const results = Array.isArray(data?.results) ? data.results : [];
  if (!id) return { status: "unranked", assetId: null };
  const row = results.find((item) => Number(item?.assetId) === id) || null;
  if (!row) {
    return {
      status: "unranked",
      assetId: id,
      calculationAt: clean(data?.calculationAt) || null,
    };
  }
  const side = (cohort) => ({
    netPercent: finite(cohort?.netPercent),
    eligibleCount: finite(cohort?.eligibleCount),
    direction: clean(cohort?.direction) || null,
  });
  const smart = side(row.smart);
  const crowd = side(row.crowd);
  if (smart.netPercent == null || crowd.netPercent == null) {
    return { status: "unranked", assetId: id, calculationAt: clean(data?.calculationAt) || null };
  }
  return {
    status: "ready",
    assetId: id,
    gap: finite(row.gap),
    smart,
    crowd,
    calculationAt: clean(data?.calculationAt) || null,
  };
}

/**
 * @param {unknown} row
 * @param {Record<string, { name?: string | null, avatarUrl?: string | null }> | null | undefined} identities
 */
export function normalizeRankedTrader(row, identities) {
  const traderId = positiveId(row?.traderId ?? row?.id);
  if (!traderId) return null;
  const performance = row?.timeBasedPerformance && typeof row.timeBasedPerformance === "object" ? row.timeBasedPerformance : {};
  const scored = finite(performance?.coverage?.scoredPositionsCount);
  const positions = finite(performance?.positionsCount);
  const evaluated = scored ?? positions ?? finite(row?.positionCount);
  const winRate = finite(performance?.winRatePercentage);
  const identity = identities?.[String(traderId)] || null;
  return {
    traderId,
    rank: finite(row?.rank),
    name: clean(identity?.name) || null,
    avatarUrl: clean(identity?.avatarUrl) || null,
    evaluatedPositions: evaluated,
    medianReturnPercentage: finite(performance?.medianReturnPercentage ?? row?.metricValue),
    winRatePercentage: winRate,
  };
}

/**
 * @param {unknown} results
 * @param {unknown[]} [identityRows]
 */
export function normalizeRankedTraders(results, identityRows = []) {
  const identities = {};
  for (const row of Array.isArray(identityRows) ? identityRows : []) {
    const id = positiveId(row?.id ?? row?.traderId);
    if (!id) continue;
    identities[String(id)] = {
      name: clean(row?.name || row?.displayName) || null,
      avatarUrl: clean(row?.avatarUrl || row?.source?.avatarUrl) || null,
    };
  }
  return (Array.isArray(results) ? results : [])
    .map((row) => normalizeRankedTrader(row, identities))
    .filter(Boolean)
    .slice(0, 5);
}

export function researchResponseIsCurrent(requestKey, currentKey, requestSeq, currentSeq) {
  return Boolean(requestKey) && requestKey === currentKey && Number(requestSeq) === Number(currentSeq);
}
