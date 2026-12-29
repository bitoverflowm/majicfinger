import { fetchHistoricalData, publicMarket } from "@/lib/mcp/data/historical";
import { estimatePullSize } from "@/lib/mcp/data/providers";
import { MODEL_PREVIEW_ROWS, HISTORICAL_BATCH_LIMIT_MAX, EXPORT_CONTINUE_MAX_BATCHES } from "./constants.js";
import { datasetRef, getSharedDatasetStore, newDatasetId } from "./datasetStore.js";
import { meterHistoricalPull, quoteDataCredits } from "./meter.js";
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

function budgetResult(command, meter) {
  return dataResult({
    status: "budget_exhausted",
    capabilityId: command.capabilityId || "data.materialize",
    operationId: command.operationId || command.commandId || "historical-pull",
    explanation: meter.message || "Not enough credits for this historical pull.",
    errorCode: meter.code || "credits_exhausted",
    cost: { estimatedCredits: meter.estimatedCredits || 0, chargedCredits: 0 },
  });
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
  const rowsRequested = args.rows_requested || args.rowsRequested || 5000;
  const estimate = await estimatePullSize({
    venue: args.venue,
    query: args.query,
    rowsRequested,
  });
  const estimatedCredits = await quoteDataCredits("materialize", { rows: rowsRequested });
  return dataResult({
    status: "success",
    capabilityId: command.capabilityId || "data.estimate_query",
    operationId: command.operationId || command.commandId || "estimate-query",
    explanation: estimate.recommendation,
    cost: { estimatedCredits },
    data: estimate,
  });
}

async function pullBatch(args, saved, deps) {
  const fetchFn = deps.fetchHistoricalData || fetchHistoricalData;
  return fetchFn(args, saved);
}

async function persistBatch({ store, actor, existing, pulled, args }) {
  const rows = collectedRows(pulled.datasets);
  const datasetId = existing?.datasetId || newDatasetId();
  if (!existing) {
    await store.put({
      datasetId,
      userId: String(actor.userId),
      catalogId: args.catalogId || "historical.trades",
      revision: 1,
      query: pulled.state?.query || args.query || args.condition_id || args.ticker || "",
      range: pulled.state?.range || null,
      complete: false,
      incomplete: false,
      warnings: [],
      sources: [],
      markets: [],
      charge: existing?.charge || null,
    });
  }
  const appended = await store.appendRows(datasetId, rows);
  const complete = jobsDone(pulled.state) && !jobsIncomplete(pulled.state);
  const incomplete = jobsIncomplete(pulled.state);
  const remaining = pulled.state && !jobsDone(pulled.state);
  const nextCursor = remaining ? await store.saveHistoricalCursor(actor.userId, pulled.state) : null;
  return store.put({
    ...appended,
    catalogId: args.catalogId || appended.catalogId || "historical.trades",
    query: pulled.state?.query || args.query || args.condition_id || args.ticker || appended.query || "",
    range: pulled.state?.range || appended.range || null,
    complete,
    incomplete,
    warnings: [...(existing?.warnings || []), ...(pulled.warnings || [])],
    sources: sourceDescriptors(pulled.datasets),
    markets: (pulled.datasets || []).map((dataset) => publicMarket(dataset.market)),
    nextCursor,
    charge: existing?.charge || appended.charge || null,
    consumedCursors: existing?.consumedCursors || appended.consumedCursors || [],
    cursorReplays: existing?.cursorReplays || appended.cursorReplays || {},
  });
}

async function resultFromRecord(store, command, record, { continuation = false, meter = null, pulled = null } = {}) {
  const remaining = Boolean(record.nextCursor);
  const status = record.complete
    ? record.rowCount
      ? "success"
      : "no_data"
    : record.incomplete
      ? "partial"
      : remaining
        ? "partial"
        : pulled?.datasets?.some((d) => d.error)
          ? "error"
          : "partial";
  const preview = await store.readPreview(record.datasetId, MODEL_PREVIEW_ROWS);
  return dataResult({
    status,
    capabilityId: command.capabilityId || (continuation ? "data.continue" : "data.materialize"),
    operationId: command.operationId || command.commandId || "historical-pull",
    explanation: record.complete
      ? `Historical pull complete with ${record.rowCount} rows.`
      : `Historical pull stored ${record.rowCount} rows so far. Continue with the dataset cursor.`,
    refs: [datasetRef(record)],
    revision: record.revision,
    sources: record.sources,
    counts: { rows: record.rowCount, returned: Math.min(MODEL_PREVIEW_ROWS, record.rowCount) },
    cost: {
      chargedCredits: meter?.chargedCredits ?? 0,
      estimatedCredits: meter?.estimatedCredits ?? 0,
      ...(meter?.receiptId ? { receiptId: meter.receiptId } : {}),
    },
    data: {
      datasetId: record.datasetId,
      complete: record.complete,
      incomplete: record.incomplete,
      continuation,
      charged: Boolean(meter?.chargedCredits),
      next_cursor: record.nextCursor,
      preview,
      hash: record.hash,
      warnings: record.warnings,
      markets: record.markets,
      sheetPreviewCap: 5000,
      rowCount: record.rowCount,
    },
    ...(record.nextCursor ? { followUp: "Continue this historical pull with the returned cursor." } : {}),
  });
}

export async function materializeHistorical(command, deps = {}) {
  const actor = actorOrThrow(command.actor);
  const store = deps.store || getSharedDatasetStore();
  const args = { ...(command.args || {}) };
  const cursor = args.cursor || args.next_cursor || null;
  const continuation = Boolean(cursor || args.datasetId);

  if (cursor) {
    const existingByCursor = await store.findByCursor(actor, cursor);
    if (existingByCursor?.consumedCursors?.includes(cursor)) {
      const replay = await store.readCursor(existingByCursor.datasetId, cursor);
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
    const owned = await store.requireOwned(actor, args.datasetId);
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
  } else if (cursor) {
    existing = await store.findByCursor(actor, cursor);
    if (!existing) {
      return errorResult({
        capabilityId: command.capabilityId || "data.continue",
        operationId: command.operationId || command.commandId || "historical-continue",
        explanation: "Historical continuation cursor is invalid or expired. Start a new historical pull.",
        errorCode: "invalid_cursor",
      });
    }
  }

  let saved = null;
  if (cursor) {
    saved = await store.loadHistoricalCursor(actor.userId, cursor);
    if (!saved) {
      return errorResult({
        capabilityId: command.capabilityId || "data.continue",
        operationId: command.operationId || command.commandId || "historical-continue",
        explanation: "Historical continuation cursor is invalid or expired. Start a new historical pull.",
        errorCode: "invalid_cursor",
      });
    }
  }

  const limit = Math.min(HISTORICAL_BATCH_LIMIT_MAX, Math.max(1, Math.floor(Number(args.limit) || 2000)));
  const meter = await meterHistoricalPull({
    actor,
    continuation,
    originalCharged: Boolean(existing?.charge?.charged),
    rows: existing?.rowCount || limit,
    operationId: command.operationId || command.commandId || "historical-pull",
    tool: continuation ? "data.continue" : "data.materialize",
    meteredByCore: deps.meteredByCore === true,
  });
  if (!meter.ok) return budgetResult(command, meter);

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
      saved,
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

  let record = await persistBatch({ store, actor, existing, pulled, args });
  record = await store.put({
    ...record,
    lastCursor: cursor || null,
    charge: existing?.charge?.charged
      ? existing.charge
      : {
          charged: true,
          credits: meter.chargedCredits,
          receiptId: meter.receiptId,
          operationId: command.operationId || command.commandId || "historical-pull",
        },
  });

  const result = await resultFromRecord(store, command, record, { continuation, meter, pulled });
  if (cursor) await store.rememberCursor(record.datasetId, cursor, result);
  return result;
}

export async function continueHistoricalUntilComplete(command, deps = {}) {
  const actor = actorOrThrow(command.actor);
  const store = deps.store || getSharedDatasetStore();
  let result =
    command.args?.datasetId || command.args?.cursor
      ? await materializeHistorical({ ...command, capabilityId: "data.continue" }, deps)
      : await materializeHistorical(command, deps);

  let batches = 1;
  while (
    result.status === "partial" &&
    result.data?.next_cursor &&
    !result.data?.incomplete &&
    batches < EXPORT_CONTINUE_MAX_BATCHES
  ) {
    result = await materializeHistorical(
      {
        ...command,
        capabilityId: "data.continue",
        operationId: `${command.operationId || command.commandId || "historical-pull"}-c${batches}`,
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
  const owned = await store.requireOwned(actor, result.data?.datasetId);
  return { result, record: owned.ok ? owned.record : null, batches };
}

export async function readDatasetPreview(command, deps = {}) {
  const store = deps.store || getSharedDatasetStore();
  const owned = await store.requireOwned(command.actor, command.args?.datasetId);
  if (!owned.ok) {
    return errorResult({
      capabilityId: command.capabilityId || "data.read_preview",
      operationId: command.operationId || command.commandId || "read-preview",
      explanation: owned.reason === "denied" ? "This dataset belongs to another actor." : "Dataset not found.",
      errorCode: owned.reason === "denied" ? "permission_denied" : "not_found",
    });
  }
  const record = owned.record;
  const preview = await store.readPreview(record.datasetId, MODEL_PREVIEW_ROWS);
  return dataResult({
    status: record.rowCount ? "success" : "no_data",
    capabilityId: command.capabilityId || "data.read_preview",
    operationId: command.operationId || command.commandId || "read-preview",
    explanation: `Preview of ${Math.min(MODEL_PREVIEW_ROWS, record.rowCount)} of ${record.rowCount} rows.`,
    refs: [datasetRef(record)],
    revision: record.revision,
    counts: { rows: record.rowCount, returned: Math.min(MODEL_PREVIEW_ROWS, record.rowCount) },
    data: { preview, complete: record.complete, hash: record.hash },
  });
}

export async function readDatasetSchema(command, deps = {}) {
  const store = deps.store || getSharedDatasetStore();
  const owned = await store.requireOwned(command.actor, command.args?.datasetId);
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
    data: { schema: owned.record.schema, rowCount: owned.record.rowCount },
  });
}
