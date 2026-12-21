/**
 * Local adapter for Liveline 0.0.6 line mode.
 *
 * Public Liveline types expose hover, not marker positions. This copies the
 * line renderer's time projection and plot bounds from
 * `node_modules/liveline/dist/index.js` (the `toX` / `toY` layout around the
 * momentum window). Hover coordinates are not an input.
 *
 * Line mode, unpaused (`timeDebt` is 0):
 * - WINDOW_BUFFER is 0.05
 * - with momentum, buffer = max(WINDOW_BUFFER, 37 / chartW)
 * - now = Date.now()/1000
 * - rightEdge = now + windowSecs * buffer
 * - leftEdge = rightEdge - windowSecs
 * - toX(t) = pad.left + (t - leftEdge) / (rightEdge - leftEdge) * chartW
 * - toY(v) = pad.top + (1 - (v - minVal) / valRange) * chartH
 *
 * Value range uses the same `computeRange` as the renderer: visible min/max
 * plus the current value, 12% margin, and a minimum range of 10% of the raw
 * span (or 0.4 when the span is 0). The renderer then lerps the displayed
 * range; once the window is settled that displayed range equals this target.
 */

export const LIVELINE_WINDOW_BUFFER = 0.05;

export const LIVELINE_PAD = { top: 20, right: 48, bottom: 28, left: 10 };

export function livelineBuffer(chartW, momentum = true) {
  if (!momentum) return LIVELINE_WINDOW_BUFFER;
  return Math.max(LIVELINE_WINDOW_BUFFER, 37 / Math.max(chartW, 1));
}

/** Same range target as Liveline `computeRange` for the default (non-exaggerate) line. */
export function livelineValueRange(visible, currentValue) {
  let targetMin = Infinity;
  let targetMax = -Infinity;
  for (const point of visible || []) {
    const value = Number(point?.value);
    if (!Number.isFinite(value)) continue;
    if (value < targetMin) targetMin = value;
    if (value > targetMax) targetMax = value;
  }
  const current = Number(currentValue);
  if (Number.isFinite(current)) {
    if (current < targetMin) targetMin = current;
    if (current > targetMax) targetMax = current;
  }
  if (!Number.isFinite(targetMin) || !Number.isFinite(targetMax)) {
    return { minVal: 0, maxVal: 1, valRange: 1 };
  }
  const rawRange = targetMax - targetMin;
  const minRange = rawRange * 0.1 || 0.4;
  if (rawRange < minRange) {
    const mid = (targetMin + targetMax) / 2;
    targetMin = mid - minRange / 2;
    targetMax = mid + minRange / 2;
  } else {
    const margin = rawRange * 0.12;
    targetMin -= margin;
    targetMax += margin;
  }
  const valRange = targetMax - targetMin || 1e-3;
  return { minVal: targetMin, maxVal: targetMax, valRange };
}

/**
 * @param {{
 *   width: number,
 *   height: number,
 *   windowSecs: number,
 *   nowSec?: number,
 *   padding?: { top?: number, right?: number, bottom?: number, left?: number },
 *   momentum?: boolean,
 *   points?: { time: number, value: number }[],
 *   currentValue?: number,
 * }} input
 */
export function livelineLineLayout(input) {
  const pad = {
    top: input.padding?.top ?? LIVELINE_PAD.top,
    right: input.padding?.right ?? LIVELINE_PAD.right,
    bottom: input.padding?.bottom ?? LIVELINE_PAD.bottom,
    left: input.padding?.left ?? LIVELINE_PAD.left,
  };
  const width = Number(input.width) || 0;
  const height = Number(input.height) || 0;
  const chartW = Math.max(1, width - pad.left - pad.right);
  const chartH = Math.max(1, height - pad.top - pad.bottom);
  const windowSecs = Math.max(1, Number(input.windowSecs) || 3600);
  const now = Number.isFinite(input.nowSec) ? input.nowSec : Date.now() / 1000;
  const buffer = livelineBuffer(chartW, input.momentum !== false);
  const rightEdge = now + windowSecs * buffer;
  const leftEdge = rightEdge - windowSecs;
  const span = rightEdge - leftEdge || 1;
  const visible = [];
  for (const point of input.points || []) {
    if (point.time >= leftEdge - 2 && point.time <= rightEdge) visible.push(point);
  }
  const range = livelineValueRange(visible.length ? visible : input.points || [], input.currentValue);
  return {
    pad,
    chartW,
    chartH,
    leftEdge,
    rightEdge,
    now,
    ...range,
    toX(t) {
      return pad.left + ((t - leftEdge) / span) * chartW;
    },
    toY(v) {
      return pad.top + (1 - (v - range.minVal) / range.valRange) * chartH;
    },
    /** Time-aligned rail inside the plot, used when an event has no valid YES odds point. */
    railY() {
      return pad.top + chartH - 8;
    },
    inWindow(t) {
      return Number.isFinite(t) && t >= leftEdge && t <= rightEdge;
    },
  };
}
