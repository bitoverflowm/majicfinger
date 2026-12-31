"use client";

import { useEffect, useRef } from "react";
import { registerWorkspaceClientHost } from "@/lib/jarvis/ui/applyBrowserIntent";
import { readTextFormat } from "@/components/dashboardComposer/chartDesign/chartLabelFormat";
import { jarvisClientId, markJarvisAction, publishBrowserClientContext } from "@/lib/jarvis/ui/clientContext";
import { pageIdForTab } from "@/lib/workspaceDashboardDocument";

function blockById(canvas, id) {
  if (!id) return null;
  if (typeof canvas?.getLiveBlock === "function") {
    const live = canvas.getLiveBlock(id);
    if (live) return live;
  }
  return (canvas.blocks || []).find((block) => block.id === id) || null;
}

function selectedBlock(canvas) {
  return blockById(canvas, canvas?.selectedId);
}

function chartSnapshot(current, block) {
  return {
    projectId: current?.chartProjectId || "",
    tabId: current?.pageId || "",
    chartId: block?.type === "chart" ? block.id : "",
    sheetId: block?.type === "sheet" ? block.id : block?.sourceSheetId || "",
    datasetId: block?.datasetId || "",
    revision:
      typeof current?.getDocumentRevision === "function"
        ? current.getDocumentRevision()
        : current?.revision || null,
    dirty:
      (typeof current?.isDocumentDirty === "function" ? current.isDocumentDirty() : Boolean(current?.dirty)) ||
      Boolean(current?.formulaSession) ||
      Boolean(current?.renameId),
    chartDesign: block?.chartDesign || null,
    titleFontSize:
      block?.type === "chart"
        ? readTextFormat(block.chartDesign?.options || {}, "title").fontSize
        : null,
    blockId: block?.id || "",
  };
}

export function WorkspaceJarvisHost({ canvas }) {
  const canvasRef = useRef(canvas);
  const publishRef = useRef(null);
  canvasRef.current = canvas;

  useEffect(() => {
    if (!canvas?.ready) return undefined;
    const clientId = jarvisClientId();
    const host = {
      clientId,
      read() {
        const current = canvasRef.current;
        return chartSnapshot(current, selectedBlock(current));
      },
      readTarget(chartId) {
        const current = canvasRef.current;
        return chartSnapshot(current, blockById(current, chartId));
      },
      applyChart({ chartId, chartDesign, expectedRevision }) {
        const current = canvasRef.current;
        const id = chartId || current?.selectedId;
        if (!id) return { ok: false, error: "no_chart" };
        const patch = { chartDesign };
        if (chartDesign?.options?.title) patch.title = chartDesign.options.title;
        if (typeof current?.applyPersistedChartPatch === "function") {
          const applied = current.applyPersistedChartPatch(id, patch, expectedRevision);
          if (applied?.ok) current.setSelectedId?.(id);
          if (applied?.ok) publish();
          return applied?.ok ? { ok: true } : { ok: false, error: applied?.error || "editor_unavailable" };
        }
        if (!current?.updateBlock) return { ok: false, error: "editor_unavailable" };
        current.updateBlock(id, patch);
        current.setSelectedId?.(id);
        return { ok: true };
      },
      applyWorkspaceMutation({ mutation, expectedRevision }) {
        const current = canvasRef.current;
        if (typeof current?.applyPersistedWorkspaceMutation !== "function") {
          return { ok: false, error: "editor_unavailable" };
        }
        if (
          mutation?.projectId &&
          current?.chartProjectId &&
          String(mutation.projectId) !== String(current.chartProjectId)
        ) {
          return { ok: false, error: "project_mismatch" };
        }
        const applied = current.applyPersistedWorkspaceMutation(mutation, expectedRevision);
        if (applied?.ok) {
          markJarvisAction(20000);
          const touched = applied.readback?.blocks || [];
          const focus = touched[0];
          if (mutation?.activeTabId && typeof current?.requestTab === "function") {
            current.requestTab(mutation.activeTabId, focus?.blockId || undefined);
          } else if (focus?.blockId && typeof current?.revealBlock === "function") {
            current.revealBlock(focus.blockId, pageIdForTab(focus.tabId || mutation?.activeTabId || "welcome"));
          }
        }
        if (applied?.ok) publish();
        return applied;
      },
      readWorkspace() {
        const current = canvasRef.current;
        return chartSnapshot(current, selectedBlock(current));
      },
    };
    const unregister = registerWorkspaceClientHost(host);

    const publish = () => {
      const snap = host.read();
      const block = selectedBlock(canvasRef.current);
      publishBrowserClientContext({
        clientId,
        route: typeof window !== "undefined" ? window.location.pathname : "",
        projectId: snap.projectId,
        tabId: snap.tabId,
        blockId: snap.blockId,
        blockType: block?.type || "",
        chartId: snap.chartId,
        sheetId: snap.sheetId,
        datasetId: snap.datasetId,
        revision: snap.revision,
        dirty: snap.dirty,
        selectedLabel: block?.chartDesign?.options?.title || block?.title || "",
        titleFontSize: snap.titleFontSize,
      });
    };
    publishRef.current = publish;
    publish();
    const onFlush = () => publish();
    window.addEventListener("lychee-jarvis-flush-context", onFlush);
    return () => {
      window.removeEventListener("lychee-jarvis-flush-context", onFlush);
      publishRef.current = null;
      unregister();
    };
  }, [canvas?.chartProjectId, canvas?.ready]);

  useEffect(() => {
    publishRef.current?.();
  }, [canvas?.selectedId, canvas?.pageId, canvas?.revision, canvas?.blocks]);

  return null;
}
