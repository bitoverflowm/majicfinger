import { createHash, randomBytes } from "node:crypto";
import { schemaFromRows } from "./missing.js";

const stores = new Map();

export function createDatasetStore() {
  const datasets = new Map();
  const exportsById = new Map();
  const seenCursors = new Map();

  return {
    put(record) {
      const next = {
        ...record,
        revision: record.revision ?? 1,
        rows: Array.isArray(record.rows) ? record.rows : [],
        schema: record.schema || schemaFromRows(record.rows),
        updatedAt: new Date().toISOString(),
      };
      datasets.set(next.datasetId, next);
      return next;
    },
    get(datasetId) {
      return datasets.get(String(datasetId || "")) || null;
    },
    requireOwned(actor, datasetId) {
      const record = datasets.get(String(datasetId || ""));
      if (!record) return { ok: false, reason: "missing" };
      if (String(record.userId) !== String(actor?.userId || "")) return { ok: false, reason: "denied" };
      return { ok: true, record };
    },
    rememberCursor(datasetId, cursor, snapshot) {
      const key = `${datasetId}:${cursor}`;
      seenCursors.set(key, snapshot);
    },
    readCursor(datasetId, cursor) {
      return seenCursors.get(`${datasetId}:${cursor}`) || null;
    },
    putExport(artifact) {
      exportsById.set(artifact.exportId, artifact);
      return artifact;
    },
    getExport(exportId) {
      return exportsById.get(String(exportId || "")) || null;
    },
    list() {
      return [...datasets.values()];
    },
    clear() {
      datasets.clear();
      exportsById.clear();
      seenCursors.clear();
    },
  };
}

export function getSharedDatasetStore() {
  if (!stores.has("shared")) stores.set("shared", createDatasetStore());
  return stores.get("shared");
}

export function resetSharedDatasetStore() {
  getSharedDatasetStore().clear();
}

export function newDatasetId() {
  return `ds_${randomBytes(8).toString("hex")}`;
}

export function newExportId() {
  return `ex_${randomBytes(8).toString("hex")}`;
}

export function rowIdentity(row) {
  if (!row || typeof row !== "object") return null;
  if (row.venue === "kalshi" && row.trade_id) return `kalshi:${row.trade_id}`;
  if (row.trade_id) return `trade:${row.trade_id}`;
  const parts = [
    row.venue || "",
    row.condition_id || row.ticker || "",
    row.timestamp || row.t || "",
    row.token_id || "",
    row.price ?? row.p ?? "",
    row.size ?? "",
    row.proxy_wallet || "",
    row.transaction_hash || "",
    row.side || "",
    row.outcome || "",
  ];
  if (parts.every((part) => part === "" || part == null)) return null;
  return parts.join("|");
}

export function mergeRows(existing, incoming) {
  const out = Array.isArray(existing) ? [...existing] : [];
  const seen = new Set(out.map(rowIdentity).filter(Boolean));
  for (const row of Array.isArray(incoming) ? incoming : []) {
    const id = rowIdentity(row);
    if (id && seen.has(id)) continue;
    if (id) seen.add(id);
    out.push(row);
  }
  return out;
}

export function hashRows(rows) {
  const hash = createHash("sha256");
  for (const row of Array.isArray(rows) ? rows : []) {
    hash.update(rowIdentity(row) || JSON.stringify(row));
    hash.update("\n");
  }
  return hash.digest("hex");
}

export function datasetRef(record) {
  return {
    kind: "dataset",
    datasetId: record.datasetId,
    revision: record.revision,
    ...(record.catalogId ? { catalogId: record.catalogId } : {}),
  };
}
