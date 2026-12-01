"use client";

import { useMemo } from "react";
import { FileIcon } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * Magic UI–inspired side-by-side text comparison (no Shiki dependency).
 * Highlights lines that differ between the left and right panes.
 *
 * @see https://magicui.design/docs/components/code-comparison
 */
export function CodeComparison({
  beforeCode = "",
  afterCode = "",
  beforeLabel = "Before",
  afterLabel = "After",
  filename = "compare.txt",
  className,
}) {
  const { leftLines, rightLines, leftOnly, rightOnly } = useMemo(() => {
    const left = String(beforeCode || "").replace(/\r\n/g, "\n").split("\n");
    const right = String(afterCode || "").replace(/\r\n/g, "\n").split("\n");
    const leftSet = new Set(left.map((line) => line.trim()).filter(Boolean));
    const rightSet = new Set(right.map((line) => line.trim()).filter(Boolean));
    const leftOnlySet = new Set([...leftSet].filter((line) => !rightSet.has(line)));
    const rightOnlySet = new Set([...rightSet].filter((line) => !leftSet.has(line)));
    return {
      leftLines: left,
      rightLines: right,
      leftOnly: leftOnlySet,
      rightOnly: rightOnlySet,
    };
  }, [beforeCode, afterCode]);

  return (
    <div className={cn("relative w-full overflow-hidden rounded-lg border border-border/70", className)}>
      <div className="absolute left-1/2 top-1/2 z-10 flex size-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-md border border-primary/20 bg-accent font-medium text-foreground shadow-xs">
        <p className="text-[10px] font-semibold">VS</p>
      </div>
      <div className="relative grid md:grid-cols-2">
        <ComparisonPane
          side="left"
          filename={filename}
          badge={beforeLabel}
          lines={leftLines}
          changed={leftOnly}
          className="border-primary/20 md:border-r"
        />
        <ComparisonPane
          side="right"
          filename={filename}
          badge={afterLabel}
          lines={rightLines}
          changed={rightOnly}
          className="border-primary/20 border-t md:border-t-0"
        />
      </div>
    </div>
  );
}

function ComparisonPane({ side, filename, badge, lines, changed, className }) {
  return (
    <div className={cn("min-w-0", className)}>
      <div className="flex items-center bg-accent p-2 text-sm text-foreground">
        <FileIcon className="mr-2 size-4 shrink-0 text-foreground" aria-hidden />
        <span className="truncate font-medium">{filename}</span>
        <span
          className={cn(
            "ml-auto rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
            side === "left"
              ? "bg-[#28CC95]/15 text-[#167a5a] dark:text-[#7decc4]"
              : "bg-[#2E5CFF]/15 text-[#2E5CFF] dark:text-[#8eabff]",
          )}
        >
          {badge}
        </span>
      </div>
      <div className="h-full max-h-72 w-full overflow-auto bg-background font-mono text-xs">
        <pre className="min-h-full w-full py-2">
          <code className="block w-full">
            {(lines.length ? lines : [""]).map((line, index) => {
              const trimmed = line.trim();
              const isChanged = trimmed && changed.has(trimmed);
              return (
                <span
                  key={`${side}-${index}`}
                  className={cn(
                    "block w-full whitespace-pre-wrap break-words px-4 py-0.5",
                    isChanged &&
                      (side === "left"
                        ? "bg-[rgba(244,63,94,.12)]"
                        : "bg-[rgba(16,185,129,.12)]"),
                  )}
                >
                  {line || " "}
                </span>
              );
            })}
          </code>
        </pre>
      </div>
    </div>
  );
}
