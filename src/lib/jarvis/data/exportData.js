import { SHEET_MATERIALIZE_ROW_CAP } from "./constants.js";
import { csvRowCount, rowsToCsv } from "./csv.js";
import { datasetRef, getSharedDatasetStore, hashRows, newExportId } from "./datasetStore.js";
import { continueHistoricalUntilComplete } from "./historical.js";
import { dataResult, errorResult } from "./result.js";

const SUPPORTED_FORMATS = new Set(["csv", "json"]);

function exportPayload(record, format) {
  if (format === "json") {
    return {
      body: JSON.stringify({
        datasetId: record.datasetId,
        revision: record.revision,
        rowCount: record.rows.length,
        hash: record.hash,
        schema: record.schema,
        rows: record.rows,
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
    body: rowsToCsv(record.rows, record.schema),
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
    const owned = store.requireOwned(command.actor, command.args.datasetId);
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

  if (command.args?.exportId) {
    const existing = store.getExport(command.args.exportId);
    if (existing && existing.userId === String(command.actor.userId) && existing.datasetId === record.datasetId) {
      return dataResult({
        status: record.complete ? "success" : "partial",
        capabilityId: command.capabilityId || "exports.download",
        operationId: command.operationId || command.commandId || "export-download",
        explanation: "Returned the existing export without refetching or charging again.",
        refs: [datasetRef(record)],
        counts: { rows: existing.rowCount, returned: existing.rowCount },
        cost: { chargedCredits: 0 },
        data: existing,
      });
    }
  }

  const payload = exportPayload(record, format);
  const exportedRows = format === "csv" ? csvRowCount(payload.body) : record.rows.length;
  const artifact = store.putExport({
    exportId: newExportId(),
    userId: String(command.actor.userId),
    datasetId: record.datasetId,
    revision: record.revision,
    format,
    rowCount: exportedRows,
    hash: hashRows(record.rows),
    complete: record.complete,
    incomplete: record.incomplete,
    sheetPreviewCap: SHEET_MATERIALIZE_ROW_CAP,
    exceededSheetPreviewCap: record.rows.length > SHEET_MATERIALIZE_ROW_CAP,
    contentType: payload.contentType,
    body: payload.body,
    createdAt: new Date().toISOString(),
    charged: false,
  });

  return dataResult({
    status: record.incomplete || !record.complete ? "partial" : record.rows.length ? "success" : "no_data",
    capabilityId: command.capabilityId || "data.export",
    operationId: command.operationId || command.commandId || "export",
    explanation: record.complete
      ? `Exported ${exportedRows} rows from the full dataset, including rows beyond the ${SHEET_MATERIALIZE_ROW_CAP}-row sheet preview cap.`
      : `Exported ${exportedRows} rows from a partial historical pull. Resume to finish.`,
    refs: [datasetRef(record)],
    revision: record.revision,
    sources: record.sources,
    counts: { rows: record.rows.length, returned: exportedRows },
    cost: { chargedCredits: 0 },
    data: {
      exportId: artifact.exportId,
      format,
      rowCount: exportedRows,
      hash: artifact.hash,
      complete: record.complete,
      incomplete: record.incomplete,
      exceededSheetPreviewCap: artifact.exceededSheetPreviewCap,
      preview: record.rows.slice(0, 25),
      body: payload.body,
    },
  });
}

export function previewExport(command, deps = {}) {
  const store = deps.store || getSharedDatasetStore();
  const owned = store.requireOwned(command.actor, command.args?.datasetId);
  if (!owned.ok) {
    return errorResult({
      capabilityId: command.capabilityId || "exports.preview",
      operationId: command.operationId || command.commandId || "export-preview",
      explanation: owned.reason === "denied" ? "This dataset belongs to another actor." : "Dataset not found.",
      errorCode: owned.reason === "denied" ? "permission_denied" : "not_found",
    });
  }
  return dataResult({
    status: "success",
    capabilityId: command.capabilityId || "exports.preview",
    operationId: command.operationId || command.commandId || "export-preview",
    explanation: `Export preview covers ${owned.record.rows.length} stored rows. Sheet preview caps do not apply to export.`,
    refs: [datasetRef(owned.record)],
    counts: { rows: owned.record.rows.length, returned: Math.min(25, owned.record.rows.length) },
    data: {
      rowCount: owned.record.rows.length,
      hash: owned.record.hash,
      complete: owned.record.complete,
      preview: owned.record.rows.slice(0, 25),
    },
  });
}
