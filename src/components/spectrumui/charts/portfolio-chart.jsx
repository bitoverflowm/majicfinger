'use client';;
import * as React from 'react';
import { cn } from '@/lib/utils';
import {
  ChartDataTable,
  ChartState,
  DATE_FULL,
  DATE_SHORT,
  DAY_MS,
  DOWN,
  EASE,
  Keyframes,
  MARKET_RANGES,
  RangeSelector,
  RollingNumber,
  SURFACE,
  UP,
  formatAxisPrice,
  formatMoney,
  formatSignedPct,
  marketVarsClassName,
  monotonePath,
  mulberry32,
  niceTicks,
  useElementWidth,
  useHoverIndexKeys,
  usePrefersReducedMotion,
  useMorph,
  useTween,
  useTweenNumber,
} from './chart-engine';
import { portfolioDrawdowns } from '@/lib/visualizations/pnlPortfolio';

const SERIES_END = Date.UTC(2026, 7, 21);
const SERIES_LEN = 420;

function generatePortfolio(seed, start) {
  const rand = mulberry32(seed);
  const out = [];
  let value = start;
  let basis = start;
  for (let i = 0; i < SERIES_LEN; i += 1) {
    if (i > 0 && i % 30 === 0) {
      const add = Math.round(start * 0.045);
      basis += add;
      value += add;
    }
    value = Math.max(1, value * (1 + (rand() - 0.47) * 0.021));
    out.push({
      t: SERIES_END - (SERIES_LEN - 1 - i) * DAY_MS,
      value: Math.round(value),
      basis: Math.round(basis),
    });
  }
  return out;
}

export const PORTFOLIO = generatePortfolio(31_337, 42_000);

const PAD = { top: 12, right: 66, bottom: 22, left: 12 };
const DRAWDOWN_SHARE = 0.24;
const GAP = 14;

export function PortfolioChart({
  className,
  data = PORTFOLIO,
  label = 'Portfolio',
  ranges = MARKET_RANGES,
  defaultRange = '1Y',
  rangeValue,
  onRangeChange,
  showDrawdown = true,
  height = 400,
  status = 'ready',
  onRetry
}) {
  const reduce = usePrefersReducedMotion();
  const [wrapRef, width] = useElementWidth();
  const svgRef = React.useRef(null);
  const [ownRangeLabel, setOwnRangeLabel] = React.useState(
    () => ranges.find((r) => r.label === defaultRange)?.label ?? ranges[ranges.length - 1].label,
  );
  const rangeLabel = rangeValue ?? ownRangeLabel;
  const setRangeLabel = (next) => {
    setOwnRangeLabel(next);
    onRangeChange?.(next);
  };
  const [hoverIndex, setHoverIndex] = React.useState(null);

  const range = ranges.find((r) => r.label === rangeLabel) ?? ranges[ranges.length - 1];
  const view = React.useMemo(() => {
    const bars = range.bars;
    if (bars == null || bars >= data.length) return data;
    return data.slice(data.length - bars);
  }, [data, range.bars]);

  const n = view.length;

  const drawdowns = React.useMemo(() => portfolioDrawdowns(view.map((point) => point.value)), [view]);

  const maxDrawdown = React.useMemo(() => Math.min(0, ...drawdowns), [drawdowns]);

  const w = Math.max(width, 260);
  const h = height;
  const x0 = PAD.left;
  const x1 = w - PAD.right;
  const plotW = Math.max(1, x1 - x0);
  const innerTop = PAD.top;
  const innerBottom = h - PAD.bottom;
  const ddH = showDrawdown ? (innerBottom - innerTop) * DRAWDOWN_SHARE : 0;
  const valueTop = innerTop;
  const valueBottom = innerBottom - (showDrawdown ? ddH + GAP : 0);
  const ddTop = innerBottom - ddH;

  const step = plotW / Math.max(n, 1);
  const cx = React.useCallback((i) => x0 + step * (i + 0.5), [x0, step]);

  const rawDomain = React.useMemo(() => {
    if (!n) return [0, 1];
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of view) {
      lo = Math.min(lo, p.value, p.basis);
      hi = Math.max(hi, p.value, p.basis);
    }
    const pad = (hi - lo) * 0.12 || Math.abs(hi) * 0.05 || 1;
    return [lo - pad, hi + pad];
  }, [view, n]);

  const [dLo, dHi] = useTween([rawDomain[0], rawDomain[1]], { duration: 520, enabled: !reduce });
  const valueY = React.useCallback(
    (v) => valueBottom - ((v - dLo) / (dHi - dLo || 1)) * (valueBottom - valueTop),
    [dLo, dHi, valueBottom, valueTop],
  );
  const ddY = React.useCallback(
    (v) => ddTop + (Math.abs(v) / Math.max(1, Math.abs(maxDrawdown))) * ddH,
    [ddTop, ddH, maxDrawdown],
  );

  const lines = React.useMemo(() => {
    const finalY = (v) => valueBottom - ((v - rawDomain[0]) / (rawDomain[1] - rawDomain[0] || 1)) * (valueBottom - valueTop);
    return [
      view.map((p, i) => ({ x: cx(i), y: finalY(p.value) })),
      view.map((p, i) => ({ x: cx(i), y: finalY(p.basis) })),
      showDrawdown ? drawdowns.map((v, i) => ({ x: cx(i), y: ddY(v) })) : [],
    ];
  }, [cx, ddY, drawdowns, rawDomain, showDrawdown, valueBottom, valueTop, view]);
  const [valueLine, basisLine, ddLine] = useMorph(lines, rangeLabel, { enabled: !reduce });
  const valuePath = monotonePath(valueLine);
  const basisPath = monotonePath(basisLine);
  const ddPath =
    showDrawdown && ddLine.length
      ? `${monotonePath(ddLine)}L${ddLine[ddLine.length - 1].x},${ddTop}L${ddLine[0].x},${ddTop}Z`
      : '';

  const valueTicks = React.useMemo(() => niceTicks(dLo, dHi, 4), [dLo, dHi]);
  const timeTicks = React.useMemo(() => {
    if (!n) return [];
    const want = Math.max(2, Math.min(6, Math.floor(plotW / 96)));
    const gap = Math.max(1, Math.floor((n - 1) / (want - 1 || 1)));
    const out = [];
    for (let i = 0; i < n; i += gap) out.push(i);
    if (out[out.length - 1] !== n - 1) {
      while (out.length && cx(n - 1) - cx(out[out.length - 1]) < 62) out.pop();
      out.push(n - 1);
    }
    return out;
  }, [n, plotW, cx]);

  const activeIndex = hoverIndex ?? n - 1;
  const active = view[activeIndex];
  const activeDd = drawdowns[activeIndex] ?? 0;
  const pnl = active ? active.value - active.basis : 0;
  const pnlPct = active && active.basis ? (pnl / active.basis) * 100 : 0;
  const up = pnl >= 0;
  const readoutColor = up ? UP : DOWN;
  const latest = view[n - 1];
  const dirColor = latest && latest.value >= latest.basis ? UP : DOWN;

  const displayValue = useTweenNumber(active?.value ?? 0, {
    duration: 260,
    enabled: !reduce && hoverIndex == null,
  });

  const onKeyDown = useHoverIndexKeys({ count: n, setIndex: setHoverIndex });

  const onMove = (clientX) => {
    const svg = svgRef.current;
    if (!svg) return;
    const box = svg.getBoundingClientRect();
    const x = ((clientX - box.left) / box.width) * w;
    setHoverIndex(Math.max(0, Math.min(n - 1, Math.floor((x - x0) / step))));
  };

  const uid = React.useId().replace(/:/g, '');
  const ready = width > 0;

  return (
    <div
      ref={wrapRef}
      className={cn(
        'flex w-full flex-col text-neutral-400 dark:text-neutral-500',
        marketVarsClassName,
        className,
      )}
    >
      <Keyframes />

      <div className="mb-3 flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div>
          <span className="font-mono text-[12px] font-medium tracking-wide text-neutral-950 dark:text-white">
            {label}
          </span>
          <div className="mt-1 flex items-end gap-2.5">
            <RollingNumber
              value={hoverIndex != null ? (active?.value ?? 0) : displayValue}
              format={(v) => formatMoney(v, true)}
              animate={!reduce}
              className="font-mono text-[26px] font-medium text-neutral-950 dark:text-white"
            />
            <span className="mb-1 font-mono text-[12px] tabular-nums" style={{ color: readoutColor }}>
              {up ? '+' : '−'}
              {formatMoney(Math.abs(pnl), true).replace('$', '$')} ({formatSignedPct(pnlPct)})
            </span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 font-mono text-[10.5px] tabular-nums">
            <span className="text-neutral-400 dark:text-neutral-500">
              {active ? DATE_FULL.format(active.t) : ''}
            </span>
            <span className="text-neutral-500 dark:text-neutral-400">
              Basis{''}
              <span className="text-neutral-950 dark:text-white">
                {formatMoney(active?.basis ?? 0, true)}
              </span>
            </span>
            <span className="text-neutral-500 dark:text-neutral-400">
              Drawdown{''}
              <span style={{ color: activeDd < -0.05 ? DOWN : undefined }} className="text-neutral-950 dark:text-white">
                {activeDd.toFixed(2)}%
              </span>
            </span>
            <span className="text-neutral-500 dark:text-neutral-400">
              Max DD <span className="text-neutral-950 dark:text-white">{maxDrawdown.toFixed(2)}%</span>
            </span>
          </div>
        </div>

        <RangeSelector ranges={ranges} value={rangeLabel} onChange={setRangeLabel} reduce={reduce} />
      </div>

      <ChartState

        status={status}

        height={height}

        variant="line"

        empty={{ title: 'No points', description: 'This series has no points to chart yet.' }}

        onRetry={onRetry}

      >

      <div className="relative w-full" style={{ height }}>
        {!ready ? null : (
          <svg
            ref={svgRef}
            width={w}
            height={h}
            viewBox={`0 0 ${w} ${h}`}
            className="block w-full touch-pan-y select-none overflow-visible"
            role="img"
            aria-label={`${label} value ${formatMoney(view[n - 1]?.value ?? 0)}, ${formatSignedPct(pnlPct)} against cost basis. Max drawdown ${maxDrawdown.toFixed(2)} percent.`}
            tabIndex={0}
            onKeyDown={onKeyDown}
            onBlur={() => setHoverIndex(null)}
            onPointerMove={(e) => onMove(e.clientX)}
            onPointerDown={(e) => onMove(e.clientX)}
            onPointerLeave={() => setHoverIndex(null)}
          >
            <defs>
              <linearGradient id={`${uid}-value`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={dirColor} stopOpacity={0.26} />
                <stop offset="100%" stopColor={dirColor} stopOpacity={0} />
              </linearGradient>
              <linearGradient id={`${uid}-dd`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={DOWN} stopOpacity={0.32} />
                <stop offset="100%" stopColor={DOWN} stopOpacity={0.04} />
              </linearGradient>
            </defs>

            <g shapeRendering="crispEdges">
              {valueTicks.map((tick) => {
                const y = valueY(tick);
                if (y < valueTop - 1 || y > valueBottom + 1) return null;
                return (
                  <line
                    key={tick}
                    x1={x0}
                    x2={x1}
                    y1={y}
                    y2={y}
                    stroke="currentColor"
                    strokeOpacity={0.12}
                    strokeDasharray="2 4"
                  />
                );
              })}
            </g>
            <g className="font-mono">
              {valueTicks.map((tick) => {
                const y = valueY(tick);
                if (y < valueTop - 1 || y > valueBottom + 1) return null;
                return (
                  <text
                    key={tick}
                    x={x1 + 8}
                    y={y}
                    dominantBaseline="middle"
                    fontSize={10.5}
                    fill="currentColor"
                    className="tabular-nums"
                  >
                    {formatAxisPrice(tick)}
                  </text>
                );
              })}
            </g>

            <g>
              {valueLine.length ? (
                <path
                  d={`${valuePath}L${valueLine[valueLine.length - 1].x},${valueBottom}L${valueLine[0].x},${valueBottom}Z`}
                  fill={`url(#${uid}-value)`}
                  style={reduce ? undefined : { animation: 'spectrum-mc-fade 560ms ease-out both' }}
                />
              ) : null}
              <path
                d={basisPath}
                fill="none"
                stroke="currentColor"
                strokeOpacity={0.5}
                strokeWidth={1.4}
                strokeDasharray="5 4"
              />
              <path
                d={valuePath}
                fill="none"
                stroke={dirColor}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                pathLength={1}
                style={
                  reduce
                    ? undefined
                    : { strokeDasharray: 1, animation: `spectrum-mc-draw 900ms ${EASE} both` }
                }
              />
            </g>

            {showDrawdown ? (
              <g>
                <line
                  x1={x0}
                  x2={x1}
                  y1={ddTop}
                  y2={ddTop}
                  stroke="currentColor"
                  strokeOpacity={0.18}
                  shapeRendering="crispEdges"
                />
                <path
                  d={ddPath}
                  fill={`url(#${uid}-dd)`}
                  stroke={DOWN}
                  strokeWidth={1.2}
                  strokeOpacity={0.75}
                  style={reduce ? undefined : { animation: 'spectrum-mc-fade 620ms ease-out 120ms both' }}
                />
                <text
                  x={x0 + 2}
                  y={ddTop - 5}
                  fontSize={9.5}
                  fontWeight={600}
                  fill="currentColor"
                  opacity={0.55}
                  className="font-mono uppercase tracking-wider"
                >
                  Drawdown
                </text>
                <text
                  x={x1 + 8}
                  y={ddTop + ddH}
                  dominantBaseline="middle"
                  fontSize={9.5}
                  fill="currentColor"
                  className="font-mono tabular-nums"
                >
                  {maxDrawdown.toFixed(1)}%
                </text>
              </g>
            ) : null}

            <g className="font-mono">
              {timeTicks.map((i) => {
                const point = view[i];
                if (!point) return null;
                return (
                  <text
                    key={i}
                    x={Math.max(x0 + 14, Math.min(x1 - 14, cx(i)))}
                    y={innerBottom + 14}
                    textAnchor="middle"
                    fontSize={10.5}
                    fill="currentColor"
                    className="tabular-nums"
                  >
                    {DATE_SHORT.format(point.t)}
                  </text>
                );
              })}
            </g>

            {hoverIndex != null && view[hoverIndex] ? (
              <g>
                <line
                  x1={cx(hoverIndex)}
                  x2={cx(hoverIndex)}
                  y1={valueTop}
                  y2={innerBottom}
                  stroke="currentColor"
                  strokeOpacity={0.42}
                  strokeDasharray="3"
                />
                <circle
                  cx={cx(hoverIndex)}
                  cy={valueY(view[hoverIndex].value)}
                  r={4.5}
                  fill={SURFACE}
                  stroke={dirColor}
                  strokeWidth={2}
                />
                <circle
                  cx={cx(hoverIndex)}
                  cy={valueY(view[hoverIndex].basis)}
                  r={3}
                  fill={SURFACE}
                  stroke="currentColor"
                  strokeOpacity={0.6}
                  strokeWidth={1.75}
                />
                <g
                  transform={`translate(${Math.max(x0 + 28, Math.min(x1 - 28, cx(hoverIndex)))}, ${innerBottom + 4})`}
                >
                  <rect x={-27} y={0} width={54} height={16} rx={4} className="fill-neutral-900 dark:fill-white" />
                  <text
                    x={0}
                    y={8.5}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize={10}
                    fontWeight={600}
                    className="fill-white font-mono tabular-nums dark:fill-neutral-950"
                  >
                    {DATE_SHORT.format(view[hoverIndex].t)}
                  </text>
                </g>
              </g>
            ) : null}
          </svg>
        )}
      </div>
      </ChartState>
      <ChartDataTable
        caption={`${label} — value, cost basis and drawdown by date`}
        columns={['Date', 'Value', 'Basis', 'Drawdown %']}
        rows={view.map((p, i) => [DATE_SHORT.format(p.t), formatMoney(p.value), formatMoney(p.basis), drawdowns[i].toFixed(2)])}
      />
    </div>
  );
}

export function DefaultPortfolioChart(props) {
  return <PortfolioChart {...props} />;
}

export function FlatPortfolioChart(props) {
  return <PortfolioChart showDrawdown={false} height={300} defaultRange="6M" {...props} />;
}
