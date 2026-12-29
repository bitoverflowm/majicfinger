import { SHEET_MATERIALIZE_ROW_CAP } from "./constants.js";
import { csvRowCount, rowsToCsv } from "./csv.js";
import { datasetRef, getSharedDatasetStore, hashRows, newExportId } from "./datasetStore.js";
import { continueHistoricalUntilComplete } from "./historical.js";
import { dataResult, errorResult } from "./result.js";

const SUPPORTED_FORMATS = new Set(["csv", "json"]);

async function collectRows(store, datasetId) {
  const rows = [];
  for await (const chunk of store.iterateRows(datasetId)) {
    for (const row of chunk) rows.push(row);
  }
  return rows;
}

function exportPayload(record, rows, format) {
  if (format === "json") {
    return {
      body: JSON.stringify({
        datasetId: record.datasetId,
        revision: record.revision,
        rowCount: rows.length,
        hash: record.hash,
        schema: record.schema,
        rows,
        provenance: {
          query: record.query,
          range: record.range,
          sources: record.sources,
          warnings: record.warnings,
          complete: record.complete,
        },
      }),
      contentType: "application/json",
    };
  }
  return {
    body: rowsToCsv(rows, record.schema),
    contentType: "text/csv;charset=utf-8",
  };
}

export async function exportDataset(command, deps = {}) {
  const store = deps.store || getSharedDatasetStore();
  const format = String(command.args?.format || "csv").toLowerCase();
  if (!SUPPORTED_FORMATS.has(format)) {
    return errorResult({
      capabilityId: command.capabilityId || "data.export",
      operationId: command.operationId || command.commandId || "export",
      explanation: `Format ${format} is not supported. Use csv or json.`,
      errorCode: "unsupported_format",
    });
  }

  let record = null;
  if (command.args?.datasetId) {
    const owned = await store.requireOwned(command.actor, command.args.datasetId);
    if (!owned.ok) {
      return errorResult({
        capabilityId: command.capabilityId || "data.export",
        operationId: command.operationId || command.commandId || "export",
        explanation: owned.reason === "denied" ? "This dataset belongs to another actor." : "Dataset not found.",
        errorCode: owned.reason === "denied" ? "permission_denied" : "not_found",
      });
    }
    record = owned.record;
  }

  if (command.args?.exportId) {
    const existing = await store.getExport(command.args.exportId);
    if (
      existing &&
      existing.userId === String(command.actor.userId) &&
      (!record || existing.datasetId === record.datasetId)
    ) {
      const owned = record || (await store.get(existing.datasetId));
      return dataResult({
        status: existing.complete ? "success" : "partial",
        capabilityId: command.capabilityId || "exports.download",
        operationId: command.operationId || command.commandId || "export-download",
        explanation: "Returned the existing export without refetching or charging again.",
        refs: owned ? [datasetRef(owned)] : [],
        counts: { rows: existing.rowCount, returned: existing.rowCount },
        cost: { chargedCredits: 0 },
        data: existing,
      });
    }
  }

  if (!record || (!record.complete && command.args?.continueUntilComplete !== false)) {
    const continued = await continueHistoricalUntilComplete(
      {
        ...command,
        args: {
          ...(command.args || {}),
          datasetId: record?.datasetId || command.args?.datasetId,
          cursor: record?.nextCursor || command.args?.cursor,
        },
      },
      deps,
    );
    record = continued.record;
    if (!record) return continued.result;
  }

  const rows = await collectRows(store, record.datasetId);
  const payload = exportPayload(record, rows, format);
  const exportedRows = format === "csv" ? csvRowCount(payload.body) : rows.length;
  const artifact = await store.putExport(
    {
      exportId: newExportId(),
      userId: String(command.actor.userId),
      datasetId: record.datasetId,
      revision: record.revision,
      format,
      rowCount: exportedRows,
      hash: hashRows(rows),
      complete: record.complete,
      incomplete: record.incomplete,
      sheetPreviewCap: SHEET_MATERIALIZE_ROW_CAP,
      exceededSheetPreviewCap: rows.length > SHEET_MATERIALIZE_ROW_CAP,
      contentType: payload.contentType,
      charged: false,
    },
    payload.body,
  );

  return dataResult({
    status: record.incomplete || !record.complete ? "partial" : rows.length ? "success" : "no_data",
    capabilityId: command.capabilityId || "data.export",
    operationId: command.operationId || command.commandId || "export",
    explanation: record.complete
      ? `Exported ${exportedRows} rows from the full dataset, including rows beyond the ${SHEET_MATERIALIZE_ROW_CAP}-row sheet preview cap.`
      : `Exported ${exportedRows} rows from a partial historical pull. Resume to finish.`,
    refs: [datasetRef(record)],
    revision: record.revision,
    sources: record.sources,
    counts: { rows: rows.length, returned: exportedRows },
    cost: { chargedCredits: 0 },
    data: {
      exportId: artifact.exportId,
      format,
      rowCount: exportedRows,
      hash: artifact.hash,
      complete: record.complete,
      incomplete: record.incomplete,
      exceededSheetPreviewCap: artifact.exceededSheetPreviewCap,
      preview: rows.slice(0, 25),
      body: payload.body,
    },
  });
}

export async function previewExport(command, deps = {}) {
  const store = deps.store || getSharedDatasetStore();
  const owned = await store.requireOwned(command.actor, command.args?.datasetId);
  if (!owned.ok) {
    return errorResult({
      capabilityId: command.capabilityId || "exports.preview",
      operationId: command.operationId || command.commandId || "export-preview",
      explanation: owned.reason === "denied" ? "This dataset belongs to another actor." : "Dataset not found.",
      errorCode: owned.reason === "denied" ? "permission_denied" : "not_found",
    });
  }
  const preview = await store.readPreview(owned.record.datasetId, 25);
  return dataResult({
    status: "success",
    capabilityId: command.capabilityId || "exports.preview",
    operationId: command.operationId || command.commandId || "export-preview",
    explanation: `Export preview covers ${owned.record.rowCount} stored rows. Sheet preview caps do not apply to export.`,
    refs: [datasetRef(owned.record)],
    counts: { rows: owned.record.rowCount, returned: Math.min(25, owned.record.rowCount) },
    data: {
      rowCount: owned.record.rowCount,
      hash: owned.record.hash,
      complete: owned.record.complete,
      preview,
    },
  });
}
