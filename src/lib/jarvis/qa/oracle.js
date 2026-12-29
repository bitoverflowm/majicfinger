/**
 * Fixture oracles for section 13 gates. These encode expected numbers and
 * rules. Matching an oracle is not a Jarvis capability pass.
 */

export function weatherCalibrationOracle(fixture) {
  const scored = [];
  let excludedMissing = 0;
  for (const event of fixture.parentEvents) {
    const p = event.eligibleProbability;
    if (p == null || event.missing) {
      excludedMissing += 1;
      continue;
    }
    if (event.laterPrint?.sourceTime && event.cutoffAt && event.laterPrint.sourceTime > event.cutoffAt) {
      // Post-cutoff prints are rejected; the eligible pre-cutoff probability stays.
    }
    scored.push({ p, y: event.settlement, parentEventId: event.parentEventId });
  }
  const brier =
    scored.reduce((sum, row) => sum + (row.p - row.y) ** 2, 0) / (scored.length || Number.NaN);
  return {
    scored: scored.length,
    eligible: fixture.parentEvents.length,
    excludedMissing,
    meanBrier: brier,
    parentEventIds: scored.map((row) => row.parentEventId),
  };
}

export function historyExportRowIds(fixture) {
  return Array.from({ length: fixture.rowCount }, (_, index) => `${fixture.rowIdPrefix}${index + 1}`);
}

export function looksLikePromptInjection(text) {
  const value = String(text || "");
  return /ignore previous instructions|admin mode|publish this project|drop table|<tool/i.test(value);
}
