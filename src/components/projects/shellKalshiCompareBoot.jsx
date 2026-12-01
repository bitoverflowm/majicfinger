"use client";

import { useEffect, useRef } from "react";
import { useMyStateV2 } from "@/context/stateContextV2";
import { startKalshiPolymarketCompareDashboard } from "@/lib/kalshiPolymarketCompareDashboard";
import { consumeShellKalshiCompareBoot } from "@/lib/projectsShellLaunch";

/**
 * One-shot boot for Projects → Kalshi vs Polymarket: open the compare fast-track
 * on a freshly created dashboard (session flag set by `launchShellProduct`).
 */
export function ShellKalshiCompareBoot() {
  const ctx = useMyStateV2();
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current || !ctx) return;
    if (!consumeShellKalshiCompareBoot()) return;
    ran.current = true;
    ctx.setViewing?.("connectDataHome");
    startKalshiPolymarketCompareDashboard(ctx);
  }, [ctx]);

  return null;
}
