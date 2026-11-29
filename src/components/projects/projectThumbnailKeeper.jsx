"use client";

import { useEffect, useRef } from "react";
import { useWorkspaceCanvas } from "@/components/dashboardComposer/workspaceCanvas";
import { useWorkspaceProject } from "@/components/projects/workspaceProjectContext";
import { useMyStateV2 } from "@/context/stateContextV2";
import { captureProjectThumbnail, PROJECT_THUMBNAIL_BLOCKED } from "@/lib/projectThumbnail";

const SETTLE_MS = 15_000;
const STALE_MS = 30 * 60_000;

/** Views that cover the canvas with a non-project surface (must not drive settle capture timing alone). */
const OVERLAY_VIEWS = new Set(["manageAccount", "pricing", "profilePage"]);

/**
 * Pictures the open project once per visit, after it settles, when its card has no picture or an old one.
 * "Back to files" takes a fresh one on the way out.
 */
export function ProjectThumbnailKeeper() {
  const canvas = useWorkspaceCanvas();
  const project = useWorkspaceProject();
  const viewing = useMyStateV2()?.viewing;
  const doneRef = useRef("");
  const ready = !!canvas?.ready && !canvas?.readOnly;
  const projectId = project?.id || "";
  const thumbnailAt = project?.thumbnailAt ? new Date(project.thumbnailAt).getTime() : 0;
  const update = project?.update;
  const overlayOpen = OVERLAY_VIEWS.has(viewing);

  useEffect(() => {
    if (!ready || !projectId || doneRef.current === projectId) return undefined;
    if (thumbnailAt && Date.now() - thumbnailAt < STALE_MS) return undefined;
    // Wait until Billing/profile are closed so settle capture runs against the live canvas layout.
    if (overlayOpen) return undefined;
    const timer = window.setTimeout(() => {
      if (document.visibilityState !== "visible") return;
      if (document.querySelector(`[${PROJECT_THUMBNAIL_BLOCKED}]`)) return;
      doneRef.current = projectId;
      void captureProjectThumbnail(projectId).then((result) => {
        if (result.ok) update?.({ thumbnailAt: result.thumbnailAt });
      });
    }, SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [projectId, ready, thumbnailAt, update, overlayOpen]);

  return null;
}
