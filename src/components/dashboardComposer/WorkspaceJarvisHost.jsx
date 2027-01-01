"use client";

import { useEffect, useRef } from "react";
import { registerWorkspaceClientHost } from "@/lib/jarvis/ui/applyBrowserIntent";
import { readTextFormat } from "@/components/dashboardComposer/chartDesign/chartLabelFormat";
import { jarvisActionActive, jarvisClientId, markJarvisAction, publishBrowserClientContext } from "@/lib/jarvis/ui/clientContext";
import { pageIdForTab, tabIdFromPage } from "@/lib/workspaceDashboardDocument";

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
    if (!canvas?.ready) {
      if (typeof document !== "undefined") delete document.documentElement.dataset.workspaceCanvasReady;
      return undefined;
    }
    document.documentElement.dataset.workspaceCanvasReady = "1";
    document.documentElement.dataset.workspaceProjectId = canvas?.chartProjectId || "";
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
      async applyWorkspaceMutation({ mutation, expectedRevision }) {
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
        let applied = null;
        try {
          applied = current.applyPersistedWorkspaceMutation(mutation, expectedRevision);
        } catch (error) {
          applied = { ok: false, error: error?.message || "workspace_apply_failed" };
        }
        // Autosave can adopt a newer server revision before this intent arrives.
        // Catch up from the canonical document instead of dropping blocks the page already saved.
        if (!applied?.ok && typeof current.mergeMissingServerBlocks === "function") {
          const tabIds = [...new Set([
            mutation?.activeTabId,
            ...((mutation?.tabPatches || []).map((patch) => patch?.tabId)),
          ].filter(Boolean))];
          for (const tabId of tabIds) {
            await current.mergeMissingServerBlocks(tabId);
          }
          const latest = canvasRef.current;
          const blocks = [];
          const removed = [];
          let missing = false;
          for (const patch of mutation?.tabPatches || []) {
            const list = typeof latest?.blocksForTab === "function" ? latest.blocksForTab(patch.tabId) : [];
            for (const blockId of patch.removeBlockIds || []) {
              if ((list || []).some((block) => String(block.id) === String(blockId))) missing = true;
              else removed.push(String(blockId));
            }
            for (const block of patch.upsertBlocks || []) {
              const live = (list || []).find((row) => String(row.id) === String(block.id));
              if (!live) missing = true;
              else {
                blocks.push({
                  tabId: patch.tabId,
                  blockId: live.id,
                  blockType: live.type,
                  title: live.title || "",
                  rowCount: Array.isArray(live.records) ? live.records.length : Number(live.rowCount || 0),
                  datasetId: live.datasetId || "",
                });
              }
            }
          }
          if (!missing) {
            applied = {
              ok: true,
              readback: {
                revision: typeof latest?.getDocumentRevision === "function" ? latest.getDocumentRevision() : null,
                activeTabId: mutation?.activeTabId || null,
                blocks,
                removed,
                conflicts: [],
              },
            };
          }
        }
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
        tabId: tabIdFromPage(snap.tabId),
        blockId: snap.blockId,
        blockType: block?.type || "",
        chartId: snap.chartId,
        sheetId: snap.sheetId,
        datasetId: snap.datasetId,
        revision: snap.revision,
        dirty: snap.dirty,
        selectedLabel: block?.chartDesign?.options?.title || block?.title || "",
        titleFontSize: snap.titleFontSize,
        projectName: canvasRef.current?.dashboardName || "",
        tabName: String(snap.tabId || "").includes("welcome") ? "Welcome" : (canvasRef.current?.activeTabName || "Current tab"),
      });
    };
    publishRef.current = publish;
    publish();
    const onFlush = () => publish();
    const onReveal = (event) => {
      const blockId = event?.detail?.blockId;
      const tabId = event?.detail?.tabId;
      if (blockId && typeof canvasRef.current?.revealBlock === "function") {
        canvasRef.current.revealBlock(blockId, pageIdForTab(tabId || "welcome"));
      }
    };
    window.addEventListener("lychee-jarvis-flush-context", onFlush);
    window.addEventListener("lychee-jarvis-reveal-block", onReveal);
    return () => {
      window.removeEventListener("lychee-jarvis-flush-context", onFlush);
      window.removeEventListener("lychee-jarvis-reveal-block", onReveal);
      publishRef.current = null;
      unregister();
      delete document.documentElement.dataset.workspaceCanvasReady;
      delete document.documentElement.dataset.workspaceProjectId;
    };
  }, [canvas?.chartProjectId, canvas?.ready]);

  useEffect(() => {
    publishRef.current?.();
  }, [canvas?.selectedId, canvas?.pageId, canvas?.revision, canvas?.blocks]);

  useEffect(() => {
    if (!canvas?.ready || typeof canvas.mergeMissingServerBlocks !== "function") return undefined;
    let stopped = false;
    const catchUp = async () => {
      const current = canvasRef.current;
      if (stopped || typeof current?.mergeMissingServerBlocks !== "function") return;
      const tabId = tabIdFromPage(current.pageId || current.getPageId?.() || "welcome");
      if (!tabId) return;
      await current.mergeMissingServerBlocks(tabId);
    };
    void catchUp();
    const timer = window.setInterval(() => {
      if (!jarvisActionActive()) return;
      void catchUp();
    }, 2000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [canvas?.ready, canvas?.chartProjectId, canvas?.pageId]);

  return null;
}
