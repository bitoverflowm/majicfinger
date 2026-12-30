"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AgentSteps, formatElapsed } from "@/components/dashboardComposer/agentSteps";
import {
  EXPORT_TIP_ID,
  FIRST_PULL_TIP_ID,
  FirstPullFeatureTip,
} from "@/components/dashboardComposer/buildFeatureTips";
import { dismissFeatureTip, isFeatureTipDismissed, resetFeatureTip } from "@/components/ui/feature-tip";
import { useMyStateV2 } from "@/context/stateContextV2";
import { isLandingConnectExploreSurface } from "@/lib/landingDemoExplore";
import { cn } from "@/lib/utils";

function runSucceeded(feed) {
  if (feed?.status !== "done") return false;
  return (feed.steps || []).every((step) => {
    if (step.status === "error") return false;
    if (feed.partialOk && step.status === "success") return true;
    return !(step.children || []).some((child) => child.status === "error");
  });
}

export function RunProgressCard({ feed, onDismiss, onReplay, chartPull = false }) {
  const ctx = useMyStateV2();
  const demoConnect = !!ctx?.landingDemo && isLandingConnectExploreSurface(ctx?.landingDemoSurface);
  const [now, setNow] = useState(() => Date.now());
  const viewButtonRef = useRef(null);
  const armedCelebrateRef = useRef(null);
  const live = feed?.status === "running";
  useEffect(() => {
    if (!live) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(timer);
  }, [live]);
  // Each successful `#demo` Historical / Present pull re-arms confetti + export ⋮ tour
  // (Kalshi and Polymarket recipes share tip ids — without reset, a second pull skips celebration).
  useEffect(() => {
    if (!demoConnect || !feed?.id || feed.status !== "done") return;
    if (!runSucceeded(feed)) return;
    if (armedCelebrateRef.current === feed.id) return;
    armedCelebrateRef.current = feed.id;
    resetFeatureTip(FIRST_PULL_TIP_ID);
    resetFeatureTip(EXPORT_TIP_ID);
  }, [demoConnect, feed]);
  if (!feed?.steps?.length) return null;
  const elapsed = formatElapsed((feed.completedAt || now) - (feed.startedAt || now));
  const succeeded = runSucceeded(feed);
  // Homepage Historical / Present: celebrate tip-workflow completion even when recipe runs omit `firstPull`.
  const celebrate =
    !!feed.firstPull || (demoConnect && succeeded && !isFeatureTipDismissed(FIRST_PULL_TIP_ID));
  const close = () => {
    if (succeeded && celebrate) dismissFeatureTip(FIRST_PULL_TIP_ID);
    onDismiss?.();
  };
  const docked = feed.dock === "side" && !chartPull;
  const card = (
    <div
      className={cn(
        "pointer-events-none flex p-6",
        chartPull
          ? "fixed inset-0 z-[900] items-center justify-center bg-black/70"
          : "absolute inset-x-0 bottom-0 top-[var(--dashboard-tab-clearance,0px)] z-30",
        !chartPull && (docked ? "items-end justify-end pb-20" : "items-center justify-center"),
      )}
    >
      <section
        data-run-progress=""
        data-chart-run-progress={chartPull ? "" : undefined}
        className={cn(
          "pointer-events-auto flex flex-col overflow-hidden rounded-xl border shadow-sm",
          chartPull
            ? "border-[#2c2824] bg-[#161310] text-[#f4efe8]"
            : "border-border/70 bg-background",
          docked
            ? "max-h-[min(54vh,520px)] w-[min(360px,calc(100%-2rem))] shadow-lg motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2"
            : "max-h-[min(72vh,680px)] w-[min(440px,calc(100%-2rem))]",
        )}
      >
        <header className="flex items-start justify-between gap-3 border-b border-border/70 px-4 py-3">
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-foreground">
              {feed.status === "error" ? feed.failLabel || "Pull failed" : feed.status === "done" ? feed.doneLabel || "Pull finished" : feed.runningLabel || "Composing this tab"}
            </p>
            <p className="mt-0.5 truncate text-[12px] text-muted-foreground">{feed.title}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="font-mono text-[11px] tabular-nums text-neutral-400">{elapsed}</span>
            {feed.status === "running" ? null : (
              <>
                {feed.status === "error" && onReplay ? (
                  <button
                    type="button"
                    onClick={onReplay}
                    className="rounded-md bg-foreground px-2 py-0.5 text-[12px] font-medium text-background hover:opacity-90"
                  >
                    Replay
                  </button>
                ) : null}
                <button type="button" onClick={close} className="rounded-md px-1.5 py-0.5 text-[12px] font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground">
                  Close
                </button>
              </>
            )}
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
          <AgentSteps steps={feed.steps} now={now} />
        </div>
        {succeeded ? (
          <footer className="shrink-0 border-t border-border/70 px-4 py-3">
            <p className={cn("text-[13px] font-semibold", chartPull ? "text-[#f4efe8]" : "text-foreground")}>
              {chartPull ? "Your pull is ready" : demoConnect ? "Your pull is ready" : "Your dashboard is ready"}
            </p>
            <p className={cn("mt-0.5 text-[12px] leading-relaxed", chartPull ? "text-[#A7B4C4]" : "text-muted-foreground")}>
              {chartPull
                ? "The sheet is on the dashboard. Open the chart editor to plot a row or column."
                : feed.readyDetail ||
                  (demoConnect ? "Your sheet is on the canvas behind this card." : "The sheets are on the canvas behind this card.")}
            </p>
            <button
              ref={viewButtonRef}
              type="button"
              data-chart-open-editor={chartPull ? "" : undefined}
              onClick={close}
              className={cn(
                "mt-3 inline-flex w-full items-center justify-center rounded-lg px-3 py-2 text-[13px] font-medium hover:opacity-90",
                chartPull ? "bg-[#0d99ff] text-white" : "bg-foreground text-background",
              )}
            >
              {chartPull ? "Open chart editor" : feed.viewLabel || (demoConnect ? "View results" : "View dashboard")}
            </button>
            {celebrate ? <FirstPullFeatureTip anchorRef={viewButtonRef} runId={feed.id} /> : null}
          </footer>
        ) : null}
      </section>
    </div>
  );
  if (chartPull && typeof document !== "undefined") return createPortal(card, document.body);
  return card;
}
