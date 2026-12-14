/**
 * Decide which records land on a sheet block during live commits vs stop/hydrate.
 *
 * Live preview must not replace persisted history. Ordinary ticks only update
 * metadata (rowCount / datasetId). Stop / hydrate write a fresh store snapshot
 * onto the block so IndexedDB (`rememberSheetRecords`) can retain the full
 * history the browser previously kept; server save caps stay in
 * `savedBlocksByPage` / `SAVED_SHEET_ROWS` unchanged.
 */

/**
 * @param {{
 *   existingRecords?: object[] | null,
 *   incomingRecords?: object[] | null,
 *   datasetId?: string,
 *   persistHistory?: boolean,
 * }} args
 * @returns {{ records: object[] | undefined, wroteHistory: boolean, keptExisting: boolean }}
 */
export function resolveLiveSheetRecords({
  existingRecords = null,
  incomingRecords = null,
  datasetId = "",
  persistHistory = false,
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
  // Do not slice here — browser cache retains what the block holds; server limits apply later.
  const src = Array.isArray(incomingRecords)
    ? incomingRecords
    : Array.isArray(existingRecords)
      ? existingRecords
      : [];
  return {
    records: src,
    wroteHistory: true,
    keptExisting: false,
  };
}
