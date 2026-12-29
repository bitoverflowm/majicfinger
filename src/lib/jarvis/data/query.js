import { applyRefineQueryToRows } from "@/lib/sheetOperations/refineQuery";
import { aggregateBucketRows } from "@/lib/sheetOperations/aggregateBucketRows";
import { computeSummaryRow } from "@/lib/sheetOperations/computeSummaryRow";
import { evaluateColumnFormula } from "@/lib/columnFormula";
import { analyzeCalibration, analyzeHolders, analyzeTape } from "@/lib/mcp/data/stats";
import { computeBrierScore } from "@/lib/sheetOperations/quant/brierScore";
import { sanitizeRandomSampleSeed } from "@/lib/dataLake/randomSample";
import { resolveDatasetPull } from "@/lib/mcp/data/providers";
import { describeCatalogSource } from "./catalog.js";
import { datasetRef, getSharedDatasetStore, hashRows, mergeRows, newDatasetId } from "./datasetStore.js";
import { schemaFromRows } from "./missing.js";
import { dataResult, errorResult, unavailableResult } from "./result.js";
import { MODEL_PREVIEW_ROWS } from "./constants.js";

function ownedDataset(command, deps) {
  const store = deps.store || getSharedDatasetStore();
  return store.requireOwned(command.actor, command.args?.datasetId);
}

function derivedRecord(store, actor, source, rows, provenance) {
  return store.put({
    datasetId: newDatasetId(),
    userId: String(actor.userId),
    catalogId: source.catalogId,
    revision: 1,
    rows,
    schema: schemaFromRows(rows),
    query: source.query,
    range: source.range,
    complete: true,
    incomplete: false,
    warnings: [],
    sources: source.sources || [],
    hash: hashRows(rows),
    charged: false,
    provenance: {
      parentDatasetId: source.datasetId,
      parentRevision: source.revision,
      ...provenance,
    },
  });
}

function successFromDerived(command, record, explanation) {
  return dataResult({
    status: record.rows.length ? "success" : "no_data",
    capabilityId: command.capabilityId,
    operationId: command.operationId || command.commandId || command.capabilityId,
    explanation,
    refs: [datasetRef(record)],
    revision: record.revision,
    counts: { rows: record.rows.length, returned: Math.min(MODEL_PREVIEW_ROWS, record.rows.length) },
    data: {
      datasetId: record.datasetId,
      preview: record.rows.slice(0, MODEL_PREVIEW_ROWS),
      provenance: record.provenance,
      hash: record.hash,
    },
  });
}

export async function queryDataset(command, deps = {}) {
  const args = command.args || {};
  const sourceId = args.sourceId || args.dataset || args.catalogId;
  if (sourceId) {
    const described = describeCatalogSource(sourceId);
    if (!described.found || described.availability === "unavailable") {
      return unavailableResult({
        capabilityId: command.capabilityId || "data.query",
        operationId: command.operationId || command.commandId || "query",
        explanation: described.reason || `Source ${sourceId} is unavailable.`,
        data: described,
      });
    }
  }
  if (args.sql || args.rawSql) {
    return errorResult({
      capabilityId: command.capabilityId || "data.query",
      operationId: command.operationId || command.commandId || "query",
      explanation: "Arbitrary SQL is not accepted. Use a catalog dataset id and validated filters.",
      errorCode: "invalid_query",
    });
  }
  const pull = deps.resolveDatasetPull || resolveDatasetPull;
  try {
    const pulled = await pull(sourceId, args);
    const store = deps.store || getSharedDatasetStore();
    const rows = Array.isArray(pulled.rows) ? pulled.rows : [];
    const record = store.put({
      datasetId: newDatasetId(),
      userId: String(command.actor.userId),
      catalogId: sourceId,
      revision: 1,
      rows,
      schema: schemaFromRows(rows),
      complete: true,
      sources: [{ sourceId: pulled.meta?.id || sourceId, venue: pulled.meta?.venue }],
      hash: hashRows(rows),
      query: sourceId,
    });
    return dataResult({
      status: rows.length ? "success" : "no_data",
      capabilityId: command.capabilityId || "data.query",
      operationId: command.operationId || command.commandId || "query",
      explanation: `Queried ${sourceId} through the existing dataset resolver.`,
      refs: [datasetRef(record)],
      counts: { rows: rows.length, returned: Math.min(MODEL_PREVIEW_ROWS, rows.length) },
      data: { datasetId: record.datasetId, preview: rows.slice(0, MODEL_PREVIEW_ROWS), title: pulled.title },
    });
  } catch (err) {
    const message = err.message || "Query failed.";
    if (/not live yet|not pullable|Unknown dataset/i.test(message)) {
      return unavailableResult({
        capabilityId: command.capabilityId || "data.query",
        operationId: command.operationId || command.commandId || "query",
        explanation: message,
      });
    }
    return errorResult({
      capabilityId: command.capabilityId || "data.query",
      operationId: command.operationId || command.commandId || "query",
      explanation: message,
    });
  }
}

export function filterDataset(command, deps = {}) {
  const store = deps.store || getSharedDatasetStore();
  const owned = ownedDataset(command, deps);
  if (!owned.ok) {
    return errorResult({
      capabilityId: command.capabilityId || "data.filter",
      operationId: command.operationId || command.commandId || "filter",
      explanation: owned.reason === "denied" ? "This dataset belongs to another actor." : "Dataset not found.",
      errorCode: owned.reason === "denied" ? "permission_denied" : "not_found",
    });
  }
  const spec = {
    selectColumns: command.args?.selectColumns,
    filters: command.args?.filters || { and: command.args?.predicates || [] },
  };
  const rows = applyRefineQueryToRows(owned.record.rows, spec);
  const record = derivedRecord(store, command.actor, owned.record, rows, {
    operation: "filter",
    spec,
  });
  return successFromDerived({ ...command, capabilityId: command.capabilityId || "data.filter" }, record, `Filtered to ${rows.length} rows.`);
}

export function aggregateDataset(command, deps = {}) {
  const store = deps.store || getSharedDatasetStore();
  const owned = ownedDataset(command, deps);
  if (!owned.ok) {
    return errorResult({
      capabilityId: command.capabilityId || "data.aggregate",
      operationId: command.operationId || command.commandId || "aggregate",
      explanation: owned.reason === "denied" ? "This dataset belongs to another actor." : "Dataset not found.",
      errorCode: owned.reason === "denied" ? "permission_denied" : "not_found",
    });
  }
  const config = command.args?.config || command.args || {};
  let rows;
  if (config.bucketColumn || config.column) {
    rows = aggregateBucketRows(owned.record.rows, config);
  } else {
    const summary = computeSummaryRow(owned.record.rows, config);
    rows = summary?.row ? [summary.row] : [];
  }
  const record = derivedRecord(store, command.actor, owned.record, rows, {
    operation: "aggregate",
    config,
  });
  return successFromDerived({ ...command, capabilityId: command.capabilityId || "data.aggregate" }, record, `Aggregated ${owned.record.rows.length} source rows.`);
}

export function transformDataset(command, deps = {}) {
  return filterDataset({ ...command, capabilityId: command.capabilityId || "data.transform" }, deps);
}

export function deriveDataset(command, deps = {}) {
  const store = deps.store || getSharedDatasetStore();
  const owned = ownedDataset(command, deps);
  if (!owned.ok) {
    return errorResult({
      capabilityId: command.capabilityId || "data.derive",
      operationId: command.operationId || command.commandId || "derive",
      explanation: owned.reason === "denied" ? "This dataset belongs to another actor." : "Dataset not found.",
      errorCode: owned.reason === "denied" ? "permission_denied" : "not_found",
    });
  }
  const formula = String(command.args?.formula || "").trim();
  const columnId = String(command.args?.columnId || command.args?.column || "derived").trim();
  if (!formula) {
    return dataResult({
      status: "needs_clarification",
      capabilityId: command.capabilityId || "data.derive",
      operationId: command.operationId || command.commandId || "derive",
      explanation: "Provide a formula for the derived column.",
    });
  }
  const columns = (owned.record.schema || []).map((col) => ({ id: col.id, title: col.id }));
  const evaluated = evaluateColumnFormula(formula, columns, owned.record.rows);
  if (evaluated.error) {
    return errorResult({
      capabilityId: command.capabilityId || "data.derive",
      operationId: command.operationId || command.commandId || "derive",
      explanation: evaluated.error,
      errorCode: "formula_error",
    });
  }
  const rows = owned.record.rows.map((row, index) => ({
    ...row,
    [columnId]: evaluated.values[index] ?? null,
  }));
  const record = derivedRecord(store, command.actor, owned.record, rows, {
    operation: "derive",
    formula,
    columnId,
    engine: "columnFormula",
  });
  return successFromDerived({ ...command, capabilityId: command.capabilityId || "data.derive" }, record, `Derived column ${columnId} with the existing formula runtime.`);
}

export function sampleDataset(command, deps = {}) {
  const store = deps.store || getSharedDatasetStore();
  const owned = ownedDataset(command, deps);
  if (!owned.ok) {
    return errorResult({
      capabilityId: command.capabilityId || "data.sample",
      operationId: command.operationId || command.commandId || "sample",
      explanation: owned.reason === "denied" ? "This dataset belongs to another actor." : "Dataset not found.",
      errorCode: owned.reason === "denied" ? "permission_denied" : "not_found",
    });
  }
  const size = Math.max(1, Math.floor(Number(command.args?.size) || 5));
  const seed = sanitizeRandomSampleSeed(command.args?.seed) || "s_jarvis_sample";
  const groupKey = command.args?.groupBy || "condition_id";
  const groups = new Map();
  for (const row of owned.record.rows) {
    const key = String(row?.[groupKey] ?? row?.ticker ?? row?.event ?? row?.market_title ?? "ungrouped");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const ranked = [...groups.entries()]
    .map(([key, rows]) => ({ key, rows, rank: seededRank(seed, key) }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, size);
  const rows = ranked.flatMap((group) => group.rows);
  const record = derivedRecord(store, command.actor, owned.record, rows, {
    operation: "sample",
    seed,
    size,
    groupBy: groupKey,
    frame: groups.size,
    note: "Sample is grouped by market or parent event. It is not the population.",
  });
  return successFromDerived(
    { ...command, capabilityId: command.capabilityId || "data.sample" },
    record,
    `Seeded sample of ${ranked.length} groups from ${groups.size} eligible groups. This is not the full population.`,
  );
}

function seededRank(seed, key) {
  let hash = 2166136261;
  const text = `${seed}:${key}`;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function joinDatasets(command, deps = {}) {
  if (command.args?.sql || command.args?.rawSql) {
    return errorResult({
      capabilityId: command.capabilityId || "data.join",
      operationId: command.operationId || command.commandId || "join",
      explanation: "Joins require validated dataset ids and column ids, not free-text SQL.",
      errorCode: "invalid_join",
    });
  }
  const store = deps.store || getSharedDatasetStore();
  const left = store.requireOwned(command.actor, command.args?.leftDatasetId);
  const right = store.requireOwned(command.actor, command.args?.rightDatasetId);
  if (!left.ok || !right.ok) {
    return errorResult({
      capabilityId: command.capabilityId || "data.join",
      operationId: command.operationId || command.commandId || "join",
      explanation: "Both join datasets must exist and belong to the actor.",
      errorCode: "not_found",
    });
  }
  const leftKey = String(command.args?.leftKey || "").trim();
  const rightKey = String(command.args?.rightKey || leftKey).trim();
  if (!leftKey || !rightKey) {
    return dataResult({
      status: "needs_clarification",
      capabilityId: command.capabilityId || "data.join",
      operationId: command.operationId || command.commandId || "join",
      explanation: "Provide leftKey and rightKey column ids.",
    });
  }
  const index = new Map();
  for (const row of right.record.rows) {
    const key = String(row?.[rightKey] ?? "");
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(row);
  }
  const rows = [];
  for (const leftRow of left.record.rows) {
    const matches = index.get(String(leftRow?.[leftKey] ?? "")) || [];
    if (!matches.length) {
      rows.push({ ...leftRow });
      continue;
    }
    for (const rightRow of matches) rows.push({ ...leftRow, ...rightRow });
  }
  const record = derivedRecord(store, command.actor, left.record, rows, {
    operation: "join",
    rightDatasetId: right.record.datasetId,
    leftKey,
    rightKey,
  });
  return successFromDerived({ ...command, capabilityId: command.capabilityId || "data.join" }, record, `Joined ${rows.length} rows on validated column ids.`);
}

export function analyzeDataset(command, deps = {}) {
  const owned = ownedDataset(command, deps);
  if (!owned.ok) {
    return errorResult({
      capabilityId: command.capabilityId || "data.transform",
      operationId: command.operationId || command.commandId || "stats",
      explanation: owned.reason === "denied" ? "This dataset belongs to another actor." : "Dataset not found.",
      errorCode: owned.reason === "denied" ? "permission_denied" : "not_found",
    });
  }
  const kind = command.args?.kind || "tape";
  try {
    let stats;
    if (kind === "holders") stats = analyzeHolders(owned.record.rows, command.args || {});
    else if (kind === "calibration") stats = analyzeCalibration(owned.record.rows, command.args || {});
    else if (kind === "brier") stats = computeBrierScore(owned.record.rows, command.args || {});
    else stats = analyzeTape(owned.record.rows, command.args || {});
    return dataResult({
      status: "success",
      capabilityId: command.capabilityId || "data.transform",
      operationId: command.operationId || command.commandId || "stats",
      explanation: `Computed ${kind} statistics from dataset ${owned.record.datasetId} revision ${owned.record.revision}.`,
      refs: [datasetRef(owned.record)],
      revision: owned.record.revision,
      counts: { rows: owned.record.rows.length },
      data: {
        kind,
        stats,
        provenance: {
          datasetId: owned.record.datasetId,
          revision: owned.record.revision,
          hash: owned.record.hash,
          engine: kind === "brier" ? "sheetOperations.quant.brierScore" : "mcp.data.stats",
        },
      },
    });
  } catch (err) {
    return errorResult({
      capabilityId: command.capabilityId || "data.transform",
      operationId: command.operationId || command.commandId || "stats",
      explanation: err.message,
      errorCode: "stats_failed",
    });
  }
}

