"use client";

import { useEffect, useRef } from "react";
import { registerWorkspaceClientHost } from "@/lib/jarvis/ui/applyBrowserIntent";
import { readTextFormat } from "@/components/dashboardComposer/chartDesign/chartLabelFormat";
import { jarvisClientId, publishBrowserClientContext } from "@/lib/jarvis/ui/clientContext";

function selectedBlock(canvas) {
  const id = canvas?.selectedId;
  if (!id) return null;
  return (canvas.blocks || []).find((block) => block.id === id) || null;
}

export function WorkspaceJarvisHost({ canvas }) {
  const canvasRef = useRef(canvas);
  canvasRef.current = canvas;

  useEffect(() => {
    if (!canvas) return undefined;
    const clientId = jarvisClientId();
    const host = {
      clientId,
      read() {
        const current = canvasRef.current;
        const block = selectedBlock(current);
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
      },
      applyChart({ chartId, chartDesign }) {
        const current = canvasRef.current;
        if (!current?.updateBlock) return { ok: false, error: "editor_unavailable" };
        const id = chartId || current.selectedId;
        if (!id) return { ok: false, error: "no_chart" };
        current.updateBlock(id, { chartDesign, title: chartDesign?.options?.title || undefined });
        current.setSelectedId?.(id);
        return { ok: true };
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
        surface: "dashboard",
      });
    };
    publish();
    return unregister;
  }, [canvas, canvas?.selectedId, canvas?.pageId, canvas?.chartProjectId, canvas?.blocks]);

  return null;
}
