"use client";

export function EmptyChartAxes({ large = false }) {
  return (
    <div
      role="img"
      aria-label="Empty chart with x-axis and y-axis"
      data-empty-chart=""
      className={large ? "relative h-full w-full p-6 sm:p-10" : "relative min-h-0 w-full flex-1 p-4"}
    >
      <div className="relative h-full w-full pb-6 pl-6">
        <span
          aria-hidden="true"
          className="absolute left-0 top-1/2 -translate-y-1/2 text-[11px] text-[#526174] dark:text-[#A7B4C4]"
        >
          Y
        </span>
        <div
          data-chart-axes=""
          className="relative h-full w-full border-b border-l border-[#8d8378] dark:border-[#8f867c]"
        >
          {[25, 50, 75].map((position) => (
            <span
              key={position}
              aria-hidden="true"
              className="absolute inset-x-0 border-t border-dashed border-[#e4ddd4] dark:border-[#2c2824]"
              style={{ top: `${position}%` }}
            />
          ))}
          {[25, 50, 75, 100].map((position) => (
            <span
              key={`x-${position}`}
              aria-hidden="true"
              className="absolute -bottom-1 h-1 border-l border-[#8d8378] dark:border-[#8f867c]"
              style={{ left: `${position}%` }}
            />
          ))}
        </div>
        <span
          aria-hidden="true"
          className="absolute bottom-0 left-1/2 text-[11px] text-[#526174] dark:text-[#A7B4C4]"
        >
          X
        </span>
      </div>
    </div>
  );
}
