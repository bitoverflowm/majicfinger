/**
 * Collect owned dataset identities from Lychee results so follow-ups and
 * dashboard placement bind the real preceding result.
 */

function pushDataset(out, seen, datasetId, revision) {
  const id = String(datasetId || "").trim();
  if (!id || seen.has(id)) return;
  seen.add(id);
  out.push({ datasetId: id, revision: Number(revision) > 0 ? Number(revision) : 1 });
}

function walk(value, out, seen, depth = 0) {
  if (!value || depth > 6) return;
  if (Array.isArray(value)) {
    for (const item of value) walk(item, out, seen, depth + 1);
    return;
  }
  if (typeof value !== "object") return;
  if (value.datasetId) pushDataset(out, seen, value.datasetId, value.revision);
  if (value.ref?.datasetId) pushDataset(out, seen, value.ref.datasetId, value.ref.revision || value.revision);
  for (const [key, child] of Object.entries(value)) {
    if (key === "previewRows" || key === "rows" || key === "markets") continue;
    walk(child, out, seen, depth + 1);
  }
}

export function harvestDatasetRefs(result) {
  const out = [];
  const seen = new Set();
  if (!result || typeof result !== "object") return out;
  walk(result.data, out, seen);
  walk(result.refs, out, seen);
  if (result.datasetId) pushDataset(out, seen, result.datasetId, result.revision);
  return out;
}

export function harvestDatasetIds(result) {
  return harvestDatasetRefs(result).map((row) => row.datasetId);
}
