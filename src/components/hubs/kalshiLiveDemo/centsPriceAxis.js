/**
 * Y-axis for yes-price charts in cents (0–100), matching Markets Terminal
 * `priceAxis` in traderMarketFocus: fit the visible band instead of pinning 0–100¢
 * when prices sit near ~1¢ or in a tight range.
 */

/** Step sizes in cents — same proportions as Markets Terminal's dollar PRICE_STEPS. */
export const CENTS_PRICE_STEPS = [1, 2, 5, 10, 25];

/**
 * @param {Iterable<number | null | undefined>} valuesCents
 * @returns {{ domain: [number, number]; ticks: number[] }}
 */
export function centsPriceAxis(valuesCents) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const raw of valuesCents || []) {
    const n = Number(raw);
    if (!Number.isFinite(n)) continue;
    if (n < lo) lo = n;
    if (n > hi) hi = n;
  }
  if (!Number.isFinite(lo)) {
    return { domain: [0, 100], ticks: [0, 25, 50, 75, 100] };
  }
  if (hi < lo) hi = lo;

  // ≥2¢ pad, or 8% of span — mirrors Markets Terminal pad on the 0–1 scale.
  const pad = Math.max(2, (hi - lo) * 0.08);
  lo = Math.max(0, lo - pad);
  hi = Math.min(100, hi + pad);

  const span = Math.max(0, hi - lo);
  const step =
    CENTS_PRICE_STEPS.find((size) => span / size <= 6) ?? CENTS_PRICE_STEPS[CENTS_PRICE_STEPS.length - 1];

  lo = Math.max(0, Math.floor(lo / step + 1e-9) * step);
  hi = Math.min(100, Math.ceil(hi / step - 1e-9) * step);
  if (hi <= lo) hi = Math.min(100, lo + step);

  const ticks = [];
  for (let value = lo; value <= hi + 1e-9; value += step) {
    ticks.push(Math.round(value));
  }
  if (!ticks.length) ticks.push(lo, hi);
  return { domain: [lo, hi], ticks };
}
