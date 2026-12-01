"use client";

import { useEffect, useRef } from "react";
import { useMyStateV2 } from "@/context/stateContextV2";
import { consumeShellKalshiCompareBoot } from "@/lib/projectsShellLaunch";
import { openKalshiVsPolymarketFastTrackOnBlankCanvas } from "@/components/dashboardComposer/kalshiVsPolymarketFastTrack";

/**
 * One-shot boot for Projects → Kalshi vs Polymarket: open the fast-track modal
 * on the blank dashboard canvas (session flag set by `launchShellProduct`).
 * Never routes through Connect home or the legacy right editor panel.
 */
export function ShellKalshiCompareBoot() {
  const ctx = useMyStateV2();
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current || !ctx) return;
    if (!consumeShellKalshiCompareBoot()) return;
    ran.current = true;
    openKalshiVsPolymarketFastTrackOnBlankCanvas(ctx);
  }, [ctx]);

  return null;
}
