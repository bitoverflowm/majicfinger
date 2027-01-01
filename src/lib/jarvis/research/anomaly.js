/**
 * Deterministic anomaly checks. A large number alone is not an anomaly.
 * Compare equivalent windows and a valid historical baseline.
 */

export const ANOMALY_DEFAULTS = Object.freeze({
  minBaselineSamples: 3,
  minRatio: 2,
  maxRatio: 0.5,
});

function finite(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function equivalentBaselineWindow(window) {
  const start = Date.parse(window?.requestedStart || "");
  const end = Date.parse(window?.requestedEnd || "");
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  const length = end - start;
  return {
    requestedStart: new Date(start - length).toISOString(),
    requestedEnd: new Date(start).toISOString(),
    lookbackHours: length / 3600000,
    kind: "equivalent_baseline",
  };
}

export function compareEquivalentWindows({
  currentValue,
  baselineValue,
  baselineSamples = 0,
  currentSamples = 0,
  minBaselineSamples = ANOMALY_DEFAULTS.minBaselineSamples,
  minRatio = ANOMALY_DEFAULTS.minRatio,
  maxRatio = ANOMALY_DEFAULTS.maxRatio,
} = {}) {
  const current = finite(currentValue);
  const baseline = finite(baselineValue);
  if (current == null) {
    return { unusual: false, reason: "missing_current", current, baseline, ratio: null };
  }
  if (baseline == null || Number(baselineSamples) < minBaselineSamples) {
    return {
      unusual: false,
      reason: "insufficient_baseline",
      current,
      baseline,
      ratio: null,
      baselineSamples: Number(baselineSamples) || 0,
      currentSamples: Number(currentSamples) || 0,
    };
  }
  const ratio = baseline === 0 ? (current > 0 ? Number.POSITIVE_INFINITY : 0) : current / baseline;
  const unusual = Number.isFinite(ratio) ? ratio >= minRatio || ratio <= maxRatio : current > 0;
  return {
    unusual,
    reason: unusual ? "deviation" : "within_baseline",
    current,
    baseline,
    ratio: Number.isFinite(ratio) ? ratio : null,
    delta: current - baseline,
    baselineSamples: Number(baselineSamples) || 0,
    currentSamples: Number(currentSamples) || 0,
  };
}

export function largePrintVersusTape({
  printValue,
  tapeValues = [],
  minBaselineSamples = ANOMALY_DEFAULTS.minBaselineSamples,
  minRatio = ANOMALY_DEFAULTS.minRatio,
} = {}) {
  const print = finite(printValue);
  const values = (tapeValues || []).map(finite).filter((value) => value != null).sort((a, b) => a - b);
  if (print == null) return { unusual: false, reason: "missing_print", print, median: null };
  if (values.length < minBaselineSamples) {
    return { unusual: false, reason: "insufficient_baseline", print, median: null, samples: values.length };
  }
  const mid = Math.floor(values.length / 2);
  const median = values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
  const ratio = median === 0 ? (print > 0 ? Number.POSITIVE_INFINITY : 0) : print / median;
  const unusual = Number.isFinite(ratio) ? ratio >= minRatio : print > 0;
  return {
    unusual,
    reason: unusual ? "print_above_tape" : "print_within_tape",
    print,
    median,
    ratio: Number.isFinite(ratio) ? ratio : null,
    samples: values.length,
  };
}

export function snapshotIsNotIntervalBaseline(metric) {
  return /volume_24h|snapshot/i.test(String(metric || ""));
}
