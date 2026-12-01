"use client";

import { useEffect, useState } from "react";

import { openDesktopOnlyNotice } from "@/lib/desktopOnly";

/**
 * After the visitor spins the globe / taps a ping, show the global
 * “Lychee needs a bit more room” desktop-link dialog over the War Room.
 */
export const WAR_ROOM_MOBILE_EMAIL_DELAY_MS = 2_500;

const INTERRUPT_KEY = "lychee:war-room-mobile:email-interrupt";

/**
 * Wait only for *other* capture/upsell dialogs — the War Room detail sheet may stay open
 * underneath (DesktopOnlyDialog sits above it at z-90).
 */
function blockingDialogOpen() {
  const nodes = document.querySelectorAll('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]');
  for (const node of nodes) {
    // War Room mobile detail sheet — not a blocker.
    if (node.querySelector?.("[data-war-room-theme]")) continue;
    // Desktop-only dialog itself while remounting.
    if (node.getAttribute("data-desktop-only-dialog") === "1") continue;
    return true;
  }
  return false;
}

function readShown() {
  try {
    return window.sessionStorage.getItem(INTERRUPT_KEY) === "1";
  } catch {
    return false;
  }
}

function writeShown() {
  try {
    window.sessionStorage.setItem(INTERRUPT_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function WarRoomMobileEmailInterrupt({
  armed,
  delayMs = WAR_ROOM_MOBILE_EMAIL_DELAY_MS,
}: {
  /** True once the visitor has interacted with the mobile globe (spin / ping). */
  armed: boolean;
  delayMs?: number;
}) {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (!armed || shown) return;
    if (readShown()) {
      setShown(true);
      return;
    }

    let cancelled = false;
    let retryId = 0;
    const tryShow = () => {
      if (cancelled) return;
      if (blockingDialogOpen()) {
        retryId = window.setTimeout(tryShow, 500);
        return;
      }
      setShown(true);
      writeShown();
      openDesktopOnlyNotice();
    };
    const id = window.setTimeout(tryShow, delayMs);
    return () => {
      cancelled = true;
      window.clearTimeout(id);
      window.clearTimeout(retryId);
    };
  }, [armed, delayMs, shown]);

  return null;
}
