import { readDocumentRevision } from "../../lib/workspaceRevision.js";

/**
 * Apply a chart patch the server already saved.
 * A revision older than the open page is rejected before any block changes.
 * The target is the chart id, not the selected chart.
 */
export function applyPersistedChartPatchState(state, id, patch, revision) {
  const page = state?.pageId;
  const prev = state?.blocksByPage || {};
  const list = Array.isArray(prev[page]) ? prev[page] : [];
  const target = list.find((block) => block?.id === id) || null;
  if (!id || !target) {
    return { ok: false, error: "no_chart", state };
  }
  if (revision != null && revision !== "") {
    const incoming = readDocumentRevision({ document_revision: revision });
    if (incoming < Number(state?.revision || 0)) {
      return { ok: false, error: "stale_revision", state, chartDesign: target.chartDesign || null };
    }
  }
  const nextList = list.map((block) => (block.id === id ? { ...block, ...patch } : block));
  const nextBlocks = { ...prev, [page]: nextList };
  let nextRevision = state?.revision;
  let dirty = Boolean(state?.dirty);
  let adoptClean = false;
  if (revision != null && revision !== "") {
    nextRevision = readDocumentRevision({ document_revision: revision });
    if (!state?.dirty || state?.cleanBefore) {
      adoptClean = true;
      dirty = false;
    }
  }
  return {
    ok: true,
    chartDesign: nextList.find((block) => block.id === id)?.chartDesign || null,
    state: {
      ...state,
      blocksByPage: nextBlocks,
      revision: nextRevision,
      dirty,
      adoptClean,
    },
  };
}
