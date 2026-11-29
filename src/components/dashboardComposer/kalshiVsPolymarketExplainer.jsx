"use client";

import { motion, useReducedMotion } from "framer-motion";

import { BorderBeam } from "@/components/magicui/border-beam";
import { FlickeringGrid } from "@/components/ui/flickering-grid";
import { cn } from "@/lib/utils";

const KALSHI = "#28CC95";
const POLYMARKET = "#2E5CFF";

export const KALSHI_VS_POLYMARKET_EXPLAINER_COPY =
  "Find a matching Kalshi or Polymarket market, compare resolution rules, then join trades and other live sources from the other venue.";

function tabClass(selected, accent) {
  return cn(
    "relative -ml-px shrink-0 border border-border/70 px-2 py-1 text-left text-[11px] font-medium leading-none first:ml-0",
    selected ? "z-10 bg-background text-foreground" : "bg-background text-muted-foreground",
    selected && accent ? `border-[${accent}]` : "",
  );
}

/** Fake tabs that appear while kalshi vs polymarket is hovered. */
export function KalshiVsPolymarketExplainerTabs({ sourceVenue = "kalshi" }) {
  const reduce = useReducedMotion();
  const toPoly = sourceVenue === "kalshi";
  const matchTab = toPoly ? "Polymarket match" : "Kalshi match";
  const accent = toPoly ? POLYMARKET : KALSHI;
  return (
    <div className="overflow-hidden px-4 pb-1 pt-4">
      <div className="flex">
        <span className={tabClass(false)}>{toPoly ? "Kalshi markets" : "Polymarket markets"}</span>
        {["Match", matchTab, "Trades"].map((title, index) => (
          <motion.span
            key={title}
            initial={reduce ? false : { clipPath: "inset(0 100% 0 0)", opacity: 0 }}
            animate={{ clipPath: "inset(0 0% 0 0)", opacity: 1 }}
            transition={{ duration: 0.4, delay: 0.12 * index, ease: "easeOut" }}
            className={cn(
              tabClass(index === 2, accent),
              index === 2 && (toPoly ? "border-[#2E5CFF] text-[#2E5CFF] bg-[#2E5CFF]/10" : "border-[#28CC95] text-[#28CC95] bg-[#28CC95]/10"),
            )}
            style={index === 1 ? { borderColor: accent, color: accent } : undefined}
          >
            {title}
          </motion.span>
        ))}
      </div>
    </div>
  );
}

export function KalshiVsPolymarketExplainer({ sourceVenue = "kalshi" }) {
  const reduce = useReducedMotion();
  const toPoly = sourceVenue === "kalshi";
  const fromAccent = toPoly ? KALSHI : POLYMARKET;
  const toAccent = toPoly ? POLYMARKET : KALSHI;
  return (
    <div className="relative flex h-full min-h-[280px] items-center justify-center overflow-hidden rounded-xl border border-border/70 bg-background shadow-sm">
      <FlickeringGrid
        className="absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]"
        squareSize={3}
        gridGap={5}
        flickerChance={0.16}
        color={toPoly ? "rgb(46, 92, 255)" : "rgb(40, 204, 149)"}
        maxOpacity={0.18}
      />
      <div className="relative z-10 flex w-full max-w-xl flex-col items-center gap-4 px-6 py-8">
        <p className="max-w-md text-center text-[13px] leading-relaxed text-muted-foreground">
          {KALSHI_VS_POLYMARKET_EXPLAINER_COPY}
        </p>
        <div className="flex w-full max-w-sm items-stretch gap-2">
          <motion.div
            className="relative flex-1 overflow-hidden rounded-lg border border-border/70 bg-background/90 px-3 py-3 shadow-sm backdrop-blur-md"
            initial={reduce ? false : { opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.35 }}
          >
            <p className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: fromAccent }}>
              {toPoly ? "Kalshi" : "Polymarket"}
            </p>
            <p className="mt-1 text-[12px] font-medium text-foreground">This market</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Title + rules on this pull</p>
            <BorderBeam size={48} duration={6} colorFrom={fromAccent} colorTo={fromAccent} />
          </motion.div>
          <motion.div
            className="flex shrink-0 items-center text-[11px] font-semibold text-muted-foreground"
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.2 }}
          >
            →
          </motion.div>
          <motion.div
            className="relative flex-1 overflow-hidden rounded-lg border border-border/70 bg-background/90 px-3 py-3 shadow-sm backdrop-blur-md"
            initial={reduce ? false : { opacity: 0, x: 8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.35, delay: 0.1 }}
          >
            <p className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: toAccent }}>
              {toPoly ? "Polymarket" : "Kalshi"}
            </p>
            <p className="mt-1 text-[12px] font-medium text-foreground">Best match</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Score · compare rules · join</p>
            <BorderBeam size={48} duration={6} colorFrom={toAccent} colorTo={toAccent} />
          </motion.div>
        </div>
      </div>
    </div>
  );
}
