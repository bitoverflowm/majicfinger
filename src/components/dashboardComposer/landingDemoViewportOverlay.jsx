"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { VIEWPORT_OVERLAY_Z_CLASS } from "@/components/dashboardComposer/viewportOverlayLayers";
import { cn } from "@/lib/utils";

export { VIEWPORT_OVERLAY_Z_CLASS } from "@/components/dashboardComposer/viewportOverlayLayers";

/**
 * Viewport-fixed modal chrome for homepage `#demo` overlays.
 * Portals to `document.body` so the panel stays centered in what the user sees,
 * not mid-stage of a tall scrollable mockup.
 *
 * Also used from the signed-in Kalshi/Polymarket build dialog for the same
 * placement and confirm prompts — those must clear the connect dialog stack.
 */
export function LandingDemoViewportOverlay({
  open = true,
  className,
  children,
  zIndexClassName = VIEWPORT_OVERLAY_Z_CLASS,
  onBackdropClick,
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  if (!open || !mounted) return null;

  return createPortal(
    <div
      className={cn(
        "fixed inset-0 flex items-center justify-center bg-black/40 p-6",
        zIndexClassName,
        className,
      )}
      onClick={onBackdropClick}
    >
      {children}
    </div>,
    document.body,
  );
}
