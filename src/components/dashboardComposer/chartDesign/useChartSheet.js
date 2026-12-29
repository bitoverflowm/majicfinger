"use client";

import { useMemo } from "react";
import useSWR from "swr";
import { chartSheetSummary } from "@/lib/chartSources";

export const CHART_ROW_LIMIT = 1000;

async function fetcher(url) {
  const response = await fetch(url, { credentials: "same-origin", cache: "no-store" });
  const json = await response.json().catch(() => null);
  if (!response.ok || !json?.success) throw new Error(json?.message || "Could not load chart data.");
  return json.data;
}

export function findChartSheet(sheets, selected) {
  if (!selected || selected.kind !== "sheet") return null;
  return (sheets || []).find((sheet) =>
    String(sheet.id) === String(selected.id) && (!selected.tabId || String(sheet.tabId) === String(selected.tabId)),
  ) || null;
}

/** Resolve the selected sheet, including sheets in another project or another dashboard tab. */
export function useChartSheet(selection, pages, tables = [], projectId = "") {
  const selected = selection?.selected;
  const local = useMemo(() => {
    if (!selected || selected.kind !== "sheet" || selected.projectId) return null;
    const entries = Object.entries(pages || {});
    for (const [tabId, list] of entries) {
      if (selected.tabId && String(tabId) !== String(selected.tabId)) continue;
      if (!Array.isArray(list)) continue;
      const block = list.find((b) => b?.type === "sheet" && String(b.id) === String(selected.id));
      if (block) {
        const table = (tables || []).find((t) => t && String(t.id) === String(block.id)) || null;
        return chartSheetSummary(block, { id: tabId }, table, CHART_ROW_LIMIT);
      }
    }
    return null;
  }, [pages, selected, tables]);

  const remoteProject = selected?.kind === "sheet"
    ? selected.projectId || (!local && projectId ? projectId : "")
    : "";
  const url = remoteProject
    ? `/api/workspace-dashboards/chart-sources?project=${encodeURIComponent(remoteProject)}&full=1`
    : null;
  const { data, error, isLoading } = useSWR(url, fetcher, { revalidateOnFocus: false });
  const remote = useMemo(() => findChartSheet(data?.sheets, selected), [data, selected]);
  const sourceSheets = useMemo(() => {
    if (remoteProject) return Array.isArray(data?.sheets) ? data.sheets : [];
    const out = [];
    for (const [tabId, list] of Object.entries(pages || {})) {
      if (!Array.isArray(list)) continue;
      for (const block of list) {
        if (block?.type !== "sheet") continue;
        const table = (tables || []).find((item) => item && String(item.id) === String(block.id)) || null;
        out.push(chartSheetSummary(block, { id: tabId }, table, CHART_ROW_LIMIT));
      }
    }
    return out;
  }, [pages, tables, remoteProject, data]);
  return {
    sheet: local || remote,
    sourceSheets,
    loadingData: !!url && isLoading,
    error: url && error ? error.message : "",
  };
}
