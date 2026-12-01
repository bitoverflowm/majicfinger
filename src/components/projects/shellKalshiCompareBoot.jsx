"use client";

import { useEffect, useRef } from "react";
import { useMyStateV2 } from "@/context/stateContextV2";
import { consumeShellKalshiCompareBoot } from "@/lib/projectsShellLaunch";
import { openKalshiVsPolymarketFastTrack } from "@/components/dashboardComposer/kalshiVsPolymarketFastTrack";

/**
 * One-shot boot for Projects → Kalshi vs Polymarket: open the compare fast-track
 * modal on a freshly created dashboard (session flag set by `launchShellProduct`).
 */
export function ShellKalshiCompareBoot() {
  const ctx = useMyStateV2();
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current || !ctx) return;
    if (!consumeShellKalshiCompareBoot()) return;
    ran.current = true;
    ctx.setViewing?.("connectDataHome");
    // Defer so IntegrationConnectProvider has mounted the dialog listener.
    window.setTimeout(() => openKalshiVsPolymarketFastTrack(), 0);
  }, [ctx]);

  return null;
}
