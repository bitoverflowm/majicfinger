/**
 * Decide which records land on a sheet block during live commits vs stop/hydrate.
 *
 * Live preview must not replace persisted history. Ordinary ticks only update
 * metadata (rowCount / datasetId); Stop / hydrate write a fresh store snapshot
 * capped by SAVED_SHEET_ROWS.
 */

import { SAVED_SHEET_ROWS } from "@/components/dashboardComposer/sheetRecordCache";

/**
 * @param {{
 *   existingRecords?: object[] | null,
 *   incomingRecords?: object[] | null,
 *   datasetId?: string,
 *   persistHistory?: boolean,
 *   maxHistory?: number,
 * }} args
 * @returns {{ records: object[] | undefined, wroteHistory: boolean, keptExisting: boolean }}
 */
export function resolveLiveSheetRecords({
  existingRecords = null,
  incomingRecords = null,
  datasetId = "",
  persistHistory = false,
  maxHistory = SAVED_SHEET_ROWS,
} = {}) {
  const id = String(datasetId || "").trim();
  if (!id) {
    return {
      records: Array.isArray(incomingRecords) ? incomingRecords : undefined,
      wroteHistory: Array.isArray(incomingRecords),
      keptExisting: false,
    };
  }
  if (!persistHistory) {
    // Live tick: leave prior saved/held records alone (preview stays out of persistence).
    return {
      records: undefined,
      wroteHistory: false,
      keptExisting: true,
    };
  }
  const src = Array.isArray(incomingRecords)
    ? incomingRecords
    : Array.isArray(existingRecords)
      ? existingRecords
      : [];
  const cap = Math.max(1, Math.floor(Number(maxHistory) || SAVED_SHEET_ROWS));
  return {
    records: src.slice(0, cap),
    wroteHistory: true,
    keptExisting: false,
  };
}
