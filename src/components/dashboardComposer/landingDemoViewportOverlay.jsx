"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import {
  CONTAINED_OVERLAY_Z_CLASS,
  VIEWPORT_OVERLAY_Z_CLASS,
} from "@/components/dashboardComposer/viewportOverlayLayers";
import { cn } from "@/lib/utils";

export {
  CONTAINED_OVERLAY_Z_CLASS,
  VIEWPORT_OVERLAY_Z_CLASS,
} from "@/components/dashboardComposer/viewportOverlayLayers";

/**
 * Modal chrome for confirm prompts.
 *
 * - `portal` (default): fixed to the viewport via `document.body`. Used on
 *   homepage `#demo` so the panel stays centered in what the user sees.
 * - `portal={false}`: absolute fill of the nearest `relative` ancestor. Use
 *   inside IntegrationConnectDialog / IntegrationBuildWorkspace so placement
 *   prompts cover EnrichStep for every integration without racing the dialog
 *   stacking context.
 *
 * Body portals set `pointer-events-auto` because Radix Dialog sets
 * `pointer-events: none` on `document.body` while the connect modal is open.
 */
export function LandingDemoViewportOverlay({
  open = true,
  className,
  children,
  zIndexClassName,
  onBackdropClick,
  portal = true,
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  if (!open) return null;
  if (portal && !mounted) return null;

  const node = (
    <div
      className={cn(
        "pointer-events-auto flex items-center justify-center bg-black/40 p-6",
        portal ? "fixed inset-0" : "absolute inset-0",
        zIndexClassName ?? (portal ? VIEWPORT_OVERLAY_Z_CLASS : CONTAINED_OVERLAY_Z_CLASS),
        className,
      )}
      onClick={onBackdropClick}
    >
      {children}
    </div>
  );

  if (!portal) return node;
  return createPortal(node, document.body);
}
