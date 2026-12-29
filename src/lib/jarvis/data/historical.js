import { fetchHistoricalData, publicMarket } from "@/lib/mcp/data/historical";
import { estimatePullSize } from "@/lib/mcp/data/providers";
import { MODEL_PREVIEW_ROWS, HISTORICAL_BATCH_LIMIT_MAX, EXPORT_CONTINUE_MAX_BATCHES } from "./constants.js";
import {
  datasetRef,
  getSharedDatasetStore,
  hashRows,
  mergeRows,
  newDatasetId,
} from "./datasetStore.js";
import { schemaFromRows } from "./missing.js";
import { dataResult, errorResult } from "./result.js";
import { describeCatalogSource } from "./catalog.js";

function actorOrThrow(actor) {
  if (!actor?.userId) throw new Error("Signed-in Lychee user required for historical data.");
  return actor;
}

function jobsDone(state) {
  return Boolean(state?.jobs?.every((job) => job.done));
}

function jobsIncomplete(state) {
  return Boolean(state?.jobs?.some((job) => job.incomplete));
}

function collectedRows(datasets) {
  return (datasets || []).flatMap((dataset) => dataset.rows || []);
}

function sourceDescriptors(datasets) {
  const ids = [...new Set((datasets || []).flatMap((dataset) => dataset.sources || []))];
  return ids.map((sourceId) => ({ sourceId, freshness: "historical" }));
}

function previewOf(rows) {
  return (rows || []).slice(0, MODEL_PREVIEW_ROWS);
}

function continuationToken(datasetId, batch) {
  return `jds_${datasetId}_${batch}`;
}

export async function estimateQuery(command) {
  const args = command.args || {};
  const sourceId = args.sourceId || args.datasetId;
  if (sourceId) {
    const described = describeCatalogSource(sourceId);
    if (described.availability === "unavailable") {
      return dataResult({
        status: "unavailable",
        capabilityId: command.capabilityId || "data.estimate_query",
        operationId: command.operationId || command.commandId || "estimate-query",
        explanation: described.reason,
        data: described,
      });
    }
  }
  const estimate = await estimatePullSize({
    venue: args.venue,
    query: args.query,
    rowsRequested: args.rows_requested || args.rowsRequested || 5000,
  });
  return dataResult({
    status: "success",
    capabilityId: command.capabilityId || "data.estimate_query",
    operationId: command.operationId || command.commandId || "estimate-query",
    explanation: estimate.recommendation,
    cost: { estimatedCredits: 0 },
    data: estimate,
  });
}

async function pullBatch(args, saved, deps) {
  const fetchFn = deps.fetchHistoricalData || fetchHistoricalData;
  return fetchFn(args, saved);
}

function persistBatch({ store, actor, existing, pulled, args, continuation }) {
  const rows = collectedRows(pulled.datasets);
  const merged = mergeRows(existing?.rows || [], rows);
  const datasetId = existing?.datasetId || newDatasetId();
  const record = store.put({
    datasetId,
    userId: String(actor.userId),
    catalogId: args.catalogId || "historical.trades",
    revision: (existing?.revision || 0) + 1,
    rows: merged,
    schema: schemaFromRows(merged),
    query: pulled.state?.query || args.query || args.condition_id || args.ticker || "",
    range: pulled.state?.range || null,
    historicalState: pulled.state,
    complete: jobsDone(pulled.state) && !jobsIncomplete(pulled.state),
    incomplete: jobsIncomplete(pulled.state),
    warnings: [...(existing?.warnings || []), ...(pulled.warnings || [])],
    sources: sourceDescriptors(pulled.datasets),
    markets: (pulled.datasets || []).map((dataset) => publicMarket(dataset.market)),
    hash: hashRows(merged),
    charged: existing?.charged || !continuation,
    lastCursor: existing?.lastCursor || null,
  });
  return record;
}

function resultFromRecord(command, record, { continuation = false, pulled = null } = {}) {
  const remaining = record.historicalState && !jobsDone(record.historicalState);
  const status = record.complete
    ? record.rows.length
      ? "success"
      : "no_data"
    : record.incomplete
      ? "partial"
      : remaining
        ? "partial"
        : pulled?.datasets?.some((d) => d.error)
          ? "error"
          : "partial";
  const nextCursor = remaining ? continuationToken(record.datasetId, record.historicalState.batch) : null;
  return dataResult({
    status,
    capabilityId: command.capabilityId || (continuation ? "data.continue" : "data.materialize"),
    operationId: command.operationId || command.commandId || "historical-pull",
    explanation: record.complete
      ? `Historical pull complete with ${record.rows.length} rows.`
      : `Historical pull stored ${record.rows.length} rows so far. Continue with the dataset cursor.`,
    refs: [datasetRef(record)],
    revision: record.revision,
    sources: record.sources,
    counts: { rows: record.rows.length, returned: Math.min(MODEL_PREVIEW_ROWS, record.rows.length) },
    cost: {
      chargedCredits: 0,
      estimatedCredits: 0,
    },
    data: {
      datasetId: record.datasetId,
      complete: record.complete,
      incomplete: record.incomplete,
      continuation,
      charged: Boolean(record.charged) && !continuation,
      next_cursor: nextCursor,
      preview: previewOf(record.rows),
      hash: record.hash,
      warnings: record.warnings,
      markets: record.markets,
      sheetPreviewCap: 5000,
      rowCount: record.rows.length,
    },
    ...(nextCursor ? { followUp: "Continue this historical pull with the returned cursor." } : {}),
  });
}

export async function materializeHistorical(command, deps = {}) {
  const actor = actorOrThrow(command.actor);
  const store = deps.store || getSharedDatasetStore();
  const args = { ...(command.args || {}) };
  const cursor = args.cursor || args.next_cursor || null;
  const continuation = Boolean(cursor || args.datasetId);

  if (cursor) {
    const existingByCursor = [...store.list()].find(
      (row) =>
        row.userId === String(actor.userId) &&
        Array.isArray(row.consumedCursors) &&
        row.consumedCursors.includes(cursor),
    );
    if (existingByCursor) {
      const replay = store.readCursor(existingByCursor.datasetId, cursor);
      if (replay) {
        return dataResult({
          ...replay,
          cost: { chargedCredits: 0, estimatedCredits: 0 },
          data: { ...(replay.data || {}), continuation: true, charged: false, duplicateCursor: true },
        });
      }
    }
  }

  let existing = null;
  if (args.datasetId) {
    const owned = store.requireOwned(actor, args.datasetId);
    if (!owned.ok) {
      return errorResult({
        capabilityId: command.capabilityId || "data.continue",
        operationId: command.operationId || command.commandId || "historical-continue",
        explanation: owned.reason === "denied" ? "This dataset belongs to another actor." : "Dataset not found.",
        errorCode: owned.reason === "denied" ? "permission_denied" : "not_found",
      });
    }
    existing = owned.record;
    if (cursor && existing.lastCursor && existing.lastCursor !== cursor && existing.nextCursor !== cursor) {
      return errorResult({
        capabilityId: command.capabilityId || "data.continue",
        operationId: command.operationId || command.commandId || "historical-continue",
        explanation: "Historical continuation cursor does not match this dataset.",
        errorCode: "invalid_cursor",
      });
    }
  }

  const limit = Math.min(HISTORICAL_BATCH_LIMIT_MAX, Math.max(1, Math.floor(Number(args.limit) || 2000)));
  let pulled;
  try {
    pulled = await pullBatch(
      {
        query: args.query,
        condition_id: args.condition_id,
        ticker: args.ticker,
        venue: args.venue,
        data_type: args.data_type || "trades",
        start_utc: args.start_utc,
        end_utc: args.end_utc,
        limit,
        markets_per_venue: args.markets_per_venue,
      },
      existing?.historicalState ? structuredClone(existing.historicalState) : null,
      deps,
    );
  } catch (err) {
    return errorResult({
      capabilityId: command.capabilityId || (continuation ? "data.continue" : "data.materialize"),
      operationId: command.operationId || command.commandId || "historical-pull",
      explanation: err.message || "Historical pull failed.",
      errorCode: "historical_pull_failed",
    });
  }

  const record = persistBatch({ store, actor, existing, pulled, args, continuation });
  const remaining = record.historicalState && !jobsDone(record.historicalState);
  record.nextCursor = remaining ? continuationToken(record.datasetId, record.historicalState.batch) : null;
  record.lastCursor = cursor || null;
  record.consumedCursors = [...(existing?.consumedCursors || [])];
  if (cursor && !record.consumedCursors.includes(cursor)) record.consumedCursors.push(cursor);
  store.put(record);

  const result = resultFromRecord(command, record, { continuation, pulled });
  if (cursor) store.rememberCursor(record.datasetId, cursor, result);
  return result;
}

export async function continueHistoricalUntilComplete(command, deps = {}) {
  const actor = actorOrThrow(command.actor);
  const store = deps.store || getSharedDatasetStore();
  let result = command.args?.datasetId || command.args?.cursor
    ? await materializeHistorical({ ...command, capabilityId: "data.continue" }, deps)
    : await materializeHistorical(command, deps);

  let batches = 1;
  while (result.status === "partial" && result.data?.next_cursor && !result.data?.incomplete && batches < EXPORT_CONTINUE_MAX_BATCHES) {
    result = await materializeHistorical(
      {
        ...command,
        capabilityId: "data.continue",
        args: {
          datasetId: result.data.datasetId,
          cursor: result.data.next_cursor,
          limit: command.args?.limit,
        },
      },
      deps,
    );
    batches += 1;
  }
  const owned = store.requireOwned(actor, result.data?.datasetId);
  return { result, record: owned.ok ? owned.record : null, batches };
}

export function readDatasetPreview(command, deps = {}) {
  const store = deps.store || getSharedDatasetStore();
  const owned = store.requireOwned(command.actor, command.args?.datasetId);
  if (!owned.ok) {
    return errorResult({
      capabilityId: command.capabilityId || "data.read_preview",
      operationId: command.operationId || command.commandId || "read-preview",
      explanation: owned.reason === "denied" ? "This dataset belongs to another actor." : "Dataset not found.",
      errorCode: owned.reason === "denied" ? "permission_denied" : "not_found",
    });
  }
  const record = owned.record;
  return dataResult({
    status: record.rows.length ? "success" : "no_data",
    capabilityId: command.capabilityId || "data.read_preview",
    operationId: command.operationId || command.commandId || "read-preview",
    explanation: `Preview of ${Math.min(MODEL_PREVIEW_ROWS, record.rows.length)} of ${record.rows.length} rows.`,
    refs: [datasetRef(record)],
    revision: record.revision,
    counts: { rows: record.rows.length, returned: Math.min(MODEL_PREVIEW_ROWS, record.rows.length) },
    data: { preview: previewOf(record.rows), complete: record.complete, hash: record.hash },
  });
}

export function readDatasetSchema(command, deps = {}) {
  const store = deps.store || getSharedDatasetStore();
  const owned = store.requireOwned(command.actor, command.args?.datasetId);
  if (!owned.ok) {
    return errorResult({
      capabilityId: command.capabilityId || "data.read_schema",
      operationId: command.operationId || command.commandId || "read-schema",
      explanation: owned.reason === "denied" ? "This dataset belongs to another actor." : "Dataset not found.",
      errorCode: owned.reason === "denied" ? "permission_denied" : "not_found",
    });
  }
  return dataResult({
    status: "success",
    capabilityId: command.capabilityId || "data.read_schema",
    operationId: command.operationId || command.commandId || "read-schema",
    explanation: `Schema for dataset ${owned.record.datasetId}.`,
    refs: [datasetRef(owned.record)],
    revision: owned.record.revision,
    data: { schema: owned.record.schema, rowCount: owned.record.rows.length },
  });
}
