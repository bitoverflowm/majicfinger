import { applyRefineQueryToRows } from "@/lib/sheetOperations/refineQuery";
import { aggregateBucketRows } from "@/lib/sheetOperations/aggregateBucketRows";
import { computeSummaryRow } from "@/lib/sheetOperations/computeSummaryRow";
import { evaluateColumnFormula } from "@/lib/columnFormula";
import { analyzeCalibration, analyzeHolders, analyzeTape } from "@/lib/mcp/data/stats";
import { computeBrierScore } from "@/lib/sheetOperations/quant/brierScore";
import { sanitizeRandomSampleSeed } from "@/lib/dataLake/randomSample";
import { resolveDatasetPull } from "@/lib/mcp/data/providers";
import { describeCatalogSource } from "./catalog.js";
import { canonicalNewsSourceId, isNewsSourceId, pullNewsSource } from "./newsSources.js";
import { datasetRef, getSharedDatasetStore, hashRows, newDatasetId } from "./datasetStore.js";
import { schemaFromRows } from "./missing.js";
import { dataResult, errorResult, unavailableResult } from "./result.js";
import { MODEL_PREVIEW_ROWS } from "./constants.js";

async function ownedDataset(command, deps) {
  const store = deps.store || getSharedDatasetStore();
  const owned = await store.requireOwned(command.actor, command.args?.datasetId);
  if (!owned.ok) return owned;
  const rows = await store.readRows(owned.record.datasetId);
  return { ok: true, record: owned.record, rows, store };
}

async function derivedRecord(store, actor, source, rows, provenance) {
  return store.put({
    datasetId: newDatasetId(),
    userId: String(actor.userId),
    catalogId: source.catalogId,
    revision: 1,
    rows,
    schema: schemaFromRows(rows),
    query: source.query,
    range: source.range,
    complete: source.complete !== false && source.incomplete !== true,
    incomplete: source.incomplete === true || source.complete === false,
    warnings: source.warnings || [],
    sources: source.sources || [],
    hash: hashRows(rows),
    provenance: {
      parentDatasetId: source.datasetId,
      parentRevision: source.revision,
      ...provenance,
    },
  });
}

async function successFromDerived(store, command, record, explanation) {
  const preview = await store.readPreview(record.datasetId, MODEL_PREVIEW_ROWS);
  return dataResult({
    status: record.rowCount ? "success" : "no_data",
    capabilityId: command.capabilityId,
    operationId: command.operationId || command.commandId || command.capabilityId,
    explanation,
    refs: [datasetRef(record)],
    revision: record.revision,
    counts: { rows: record.rowCount, returned: Math.min(MODEL_PREVIEW_ROWS, record.rowCount) },
    data: {
      datasetId: record.datasetId,
      preview,
      provenance: record.provenance,
      hash: record.hash,
      complete: record.complete !== false && record.incomplete !== true,
      incomplete: record.incomplete === true || record.complete === false,
      warnings: record.warnings || [],
    },
  });
}

export async function queryDataset(command, deps = {}) {
  const args = command.args || {};
  const requestedSourceId = args.sourceId || args.dataset || args.catalogId;
  const sourceId = canonicalNewsSourceId(requestedSourceId) || requestedSourceId;
  const newsSource = isNewsSourceId(sourceId);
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
  if ((args.start_utc || args.end_utc) && !newsSource) {
    return unavailableResult({
      capabilityId: command.capabilityId || "data.query",
      operationId: command.operationId || command.commandId || "query",
      explanation: "data.query is a capped catalog preview. Time-bounded trade history uses data.materialize or data.integration_query with trade observation bounds.",
      errorCode: "time_window_not_applied",
    });
  }
  if (args.sql || args.rawSql) {
    return errorResult({
      capabilityId: command.capabilityId || "data.query",
      operationId: command.operationId || command.commandId || "query",
      explanation: "Arbitrary SQL is not accepted. Use a catalog dataset id and validated filters.",
      errorCode: "invalid_query",
    });
  }
  const pull = newsSource
    ? (deps.pullNewsSource || pullNewsSource)
    : (deps.resolveDatasetPull || resolveDatasetPull);
  try {
    const pulled = await pull(sourceId, args, deps);
    const store = deps.store || getSharedDatasetStore();
    const rows = Array.isArray(pulled.rows) ? pulled.rows : [];
    const record = await store.put({
      datasetId: newDatasetId(),
      userId: String(command.actor.userId),
      catalogId: sourceId,
      revision: 1,
      rows,
      schema: schemaFromRows(rows),
      complete: true,
      sources: [{ sourceId: pulled.meta?.id || sourceId, venue: pulled.meta?.venue }],
      hash: hashRows(rows),
      query: {
        sourceId,
        condition_id: args.condition_id || null,
        ticker: args.ticker || null,
        proxy_wallet: args.proxy_wallet || null,
        interval: args.interval || null,
        limit: args.limit || null,
      },
    });
    return dataResult({
      status: rows.length ? "success" : "no_data",
      capabilityId: command.capabilityId || "data.query",
      operationId: command.operationId || command.commandId || "query",
      explanation: `Queried ${sourceId} through the existing dataset resolver.`,
      refs: [datasetRef(record)],
      counts: { rows: rows.length, returned: Math.min(MODEL_PREVIEW_ROWS, rows.length) },
      data: { datasetId: record.datasetId, preview: rows.slice(0, MODEL_PREVIEW_ROWS), title: pulled.title, sourceId },
    });
  } catch (err) {
    const message = err.message || "Query failed.";
    if (err?.code === "needs_clarification") {
      return dataResult({
        status: "needs_clarification",
        capabilityId: command.capabilityId || "data.query",
        operationId: command.operationId || command.commandId || "query",
        explanation: message,
      });
    }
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

export async function filterDataset(command, deps = {}) {
  const owned = await ownedDataset(command, deps);
  if (!owned.ok) {
    return errorResult({
      capabilityId: command.capabilityId || "data.filter",
      operationId: command.operationId || command.commandId || "filter",
      explanation: owned.reason === "denied" ? "This dataset belongs to another actor." : "Dataset not found.",
      errorCode: owned.reason === "denied" ? "permission_denied" : "not_found",
    });
  }
  const predicates = Array.isArray(command.args?.predicates)
    ? command.args.predicates
    : command.args?.columnId
      ? [{ column: command.args.columnId, op: command.args.op || "eq", value: command.args.value }]
      : [];
  const spec = {
    selectColumns: command.args?.selectColumns,
    filters: command.args?.filters || { and: predicates },
  };
  const rows = applyRefineQueryToRows(owned.rows, spec);
  const record = await derivedRecord(owned.store, command.actor, owned.record, rows, {
    operation: "filter",
    spec,
  });
  const coverage = record.incomplete
    ? " Filtered rows come from an incomplete source dataset. This is not a complete exchange-wide result."
    : "";
  return successFromDerived(
    owned.store,
    { ...command, capabilityId: command.capabilityId || "data.filter" },
    record,
    `Filtered to ${rows.length} rows.${coverage}`,
  );
}

export async function aggregateDataset(command, deps = {}) {
  const owned = await ownedDataset(command, deps);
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
    rows = aggregateBucketRows(owned.rows, config);
  } else {
    const summary = computeSummaryRow(owned.rows, config);
    rows = summary?.row ? [summary.row] : [];
  }
  const record = await derivedRecord(owned.store, command.actor, owned.record, rows, {
    operation: "aggregate",
    config,
  });
  return successFromDerived(owned.store, { ...command, capabilityId: command.capabilityId || "data.aggregate" }, record, `Aggregated ${owned.rows.length} source rows.`);
}

export function transformDataset(command, deps = {}) {
  return filterDataset({ ...command, capabilityId: command.capabilityId || "data.transform" }, deps);
}

export async function sortDataset(command, deps = {}) {
  const owned = await ownedDataset(command, deps);
  if (!owned.ok) {
    return errorResult({
      capabilityId: command.capabilityId || "data.sort",
      operationId: command.operationId || command.commandId || "sort",
      explanation: owned.reason === "denied" ? "This dataset belongs to another actor." : "Dataset not found.",
      errorCode: owned.reason === "denied" ? "permission_denied" : "not_found",
    });
  }
  const columnId = String(command.args?.columnId || "").trim();
  if (!columnId) {
    return dataResult({
      status: "needs_clarification",
      capabilityId: command.capabilityId || "data.sort",
      operationId: command.operationId || command.commandId || "sort",
      explanation: "Sort needs an exact column id.",
    });
  }
  const direction = command.args?.direction === "asc" ? "asc" : "desc";
  const limit = Number(command.args?.limit);
  const rows = [...owned.rows].sort((left, right) => {
    const a = left?.[columnId];
    const b = right?.[columnId];
    const an = Number(a);
    const bn = Number(b);
    const cmp = Number.isFinite(an) && Number.isFinite(bn) ? an - bn : String(a ?? "").localeCompare(String(b ?? ""));
    return direction === "asc" ? cmp : -cmp;
  });
  const limited = Number.isFinite(limit) && limit > 0 ? rows.slice(0, Math.floor(limit)) : rows;
  const record = await derivedRecord(owned.store, command.actor, owned.record, limited, {
    operation: "sort",
    columnId,
    direction,
    limit: Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : null,
    coverageNote: owned.record.incomplete || owned.record.complete === false
      ? "Sorted rows come from an incomplete source dataset. This is not a complete exchange-wide ranking."
      : "Sorted the retrieved dataset. Coverage is only as complete as the source pull.",
  });
  return successFromDerived(
    owned.store,
    { ...command, capabilityId: command.capabilityId || "data.sort" },
    record,
    record.provenance?.coverageNote || `Sorted by ${columnId}.`,
  );
}

export async function deriveDataset(command, deps = {}) {
  const owned = await ownedDataset(command, deps);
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
  const columns = (owned.record.schema || []).map((col) => ({
    id: col.id,
    title: col.title || col.id,
    type: col.type === "number" || col.type === "datetime" ? "number" : col.type || "text",
  }));
  const evaluated = evaluateColumnFormula(formula, columns, owned.rows);
  if (evaluated.error) {
    return errorResult({
      capabilityId: command.capabilityId || "data.derive",
      operationId: command.operationId || command.commandId || "derive",
      explanation: evaluated.error,
      errorCode: "formula_error",
    });
  }
  const rows = owned.rows.map((row, index) => ({
    ...row,
    [columnId]: evaluated.values[index] ?? null,
  }));
  const record = await derivedRecord(owned.store, command.actor, owned.record, rows, {
    operation: "derive",
    formula,
    columnId,
    engine: "columnFormula",
  });
  return successFromDerived(owned.store, { ...command, capabilityId: command.capabilityId || "data.derive" }, record, `Derived column ${columnId} with the existing formula runtime.`);
}

export async function sampleDataset(command, deps = {}) {
  const owned = await ownedDataset(command, deps);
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
  for (const row of owned.rows) {
    const key = String(row?.[groupKey] ?? row?.ticker ?? row?.event ?? row?.market_title ?? "ungrouped");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const ranked = [...groups.entries()]
    .map(([key, rows]) => ({ key, rows, rank: seededRank(seed, key) }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, size);
  const rows = ranked.flatMap((group) => group.rows);
  const record = await derivedRecord(owned.store, command.actor, owned.record, rows, {
    operation: "sample",
    seed,
    size,
    groupBy: groupKey,
    frame: groups.size,
    note: "Sample is grouped by market or parent event. It is not the population.",
  });
  return successFromDerived(
    owned.store,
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

export async function joinDatasets(command, deps = {}) {
  if (command.args?.sql || command.args?.rawSql) {
    return errorResult({
      capabilityId: command.capabilityId || "data.join",
      operationId: command.operationId || command.commandId || "join",
      explanation: "Joins require validated dataset ids and column ids, not free-text SQL.",
      errorCode: "invalid_join",
    });
  }
  const store = deps.store || getSharedDatasetStore();
  const left = await store.requireOwned(command.actor, command.args?.leftDatasetId);
  const right = await store.requireOwned(command.actor, command.args?.rightDatasetId);
  if (!left.ok || !right.ok) {
    return errorResult({
      capabilityId: command.capabilityId || "data.join",
      operationId: command.operationId || command.commandId || "join",
      explanation: "Both join datasets must exist and belong to the actor.",
      errorCode: "not_found",
    });
  }
  const leftRows = await store.readRows(left.record.datasetId);
  const rightRows = await store.readRows(right.record.datasetId);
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
  for (const row of rightRows) {
    const key = String(row?.[rightKey] ?? "");
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(row);
  }
  const rows = [];
  for (const leftRow of leftRows) {
    const matches = index.get(String(leftRow?.[leftKey] ?? "")) || [];
    if (!matches.length) {
      rows.push({ ...leftRow });
      continue;
    }
    for (const rightRow of matches) rows.push({ ...leftRow, ...rightRow });
  }
  const record = await derivedRecord(store, command.actor, left.record, rows, {
    operation: "join",
    rightDatasetId: right.record.datasetId,
    leftKey,
    rightKey,
  });
  return successFromDerived(store, { ...command, capabilityId: command.capabilityId || "data.join" }, record, `Joined ${rows.length} rows on validated column ids.`);
}

export async function analyzeDataset(command, deps = {}) {
  const owned = await ownedDataset(command, deps);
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
    if (kind === "holders") stats = analyzeHolders(owned.rows, command.args || {});
    else if (kind === "calibration") stats = analyzeCalibration(owned.rows, command.args || {});
    else if (kind === "brier") stats = computeBrierScore(owned.rows, command.args || {});
    else stats = analyzeTape(owned.rows, command.args || {});
    return dataResult({
      status: "success",
      capabilityId: command.capabilityId || "data.transform",
      operationId: command.operationId || command.commandId || "stats",
      explanation: `Computed ${kind} statistics from dataset ${owned.record.datasetId} revision ${owned.record.revision}.`,
      refs: [datasetRef(owned.record)],
      revision: owned.record.revision,
      counts: { rows: owned.rows.length },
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

