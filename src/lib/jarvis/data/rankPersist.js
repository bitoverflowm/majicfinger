import { datasetRef, getSharedDatasetStore, hashRows, newDatasetId } from "./datasetStore.js";
import { schemaFromRows } from "./missing.js";

function rankingRows(block) {
  return Array.isArray(block?.rows) ? block.rows : [];
}

async function persistVenueRank(store, actor, block, meta) {
  const rows = rankingRows(block);
  if (!rows.length || !actor?.userId) return null;
  const record = await store.put({
    datasetId: newDatasetId(),
    userId: String(actor.userId),
    catalogId: `research.rank_markets.${block.venue || "unknown"}`,
    revision: 1,
    rows,
    schema: schemaFromRows(rows),
    complete: block.coverage?.complete !== false,
    incomplete: block.coverage?.complete === false,
    warnings: [
      block.warning,
      block.coverage?.note,
      meta?.limitationNote,
    ].filter(Boolean),
    sources: block.source ? [{ sourceId: block.source, venue: block.venue }] : [],
    hash: hashRows(rows),
    query: {
      capabilityId: "research.rank_markets",
      venue: block.venue,
      field: block.field,
      unit: block.unit,
      label: block.label,
      metric: meta.metric,
      windowHours: meta.windowHours,
      requestedWindowHours: block.requestedWindowHours ?? meta.requestedWindowHours ?? null,
      measuredWindowHours: block.measuredWindowHours ?? meta.windowHours,
      qualified: Boolean(block.qualified),
      exactForField: Boolean(block.exactForField),
      timeZone: meta.timeZone,
      window: meta.window,
    },
    provenance: {
      kind: "research.rank_markets",
      venue: block.venue,
      unit: block.unit,
      coverage: block.coverage,
    },
  });
  return {
    datasetId: record.datasetId,
    rowCount: record.rowCount,
    ref: datasetRef(record),
    complete: record.complete !== false && record.incomplete !== true,
  };
}

/**
 * Attach owned dataset ids to rank_markets venue blocks so planners can bind sheets.create.
 */
export async function attachPersistedRankDatasets(command, result, deps = {}) {
  const data = result?.data;
  if (!data || !command?.actor?.userId) return result;
  const store = deps.store || getSharedDatasetStore();
  const meta = {
    metric: data.requested?.metric,
    windowHours: data.requested?.windowHours,
    requestedWindowHours: data.requested?.windowHours,
    timeZone: data.window?.timeZone || command.actor?.timezone || "UTC",
    window: data.window,
    limitationNote:
      data.limitations?.length && !data.exact?.length
        ? "Exact window unavailable; qualified alternatives use different measurement fields."
        : "",
  };
  const exact = [];
  for (const block of data.exact || []) {
    const persisted = await persistVenueRank(store, command.actor, block, meta);
    exact.push(persisted ? { ...block, ...persisted } : block);
  }
  const qualifiedAlternatives = [];
  for (const block of data.qualifiedAlternatives || []) {
    const persisted = await persistVenueRank(store, command.actor, { ...block, qualified: true }, meta);
    qualifiedAlternatives.push(persisted ? { ...block, ...persisted } : block);
  }
  const refs = [...exact, ...qualifiedAlternatives]
    .map((block) => block.ref)
    .filter(Boolean);
  return {
    ...result,
    refs: refs.length ? [...(result.refs || []), ...refs] : result.refs,
    data: {
      ...data,
      exact,
      qualifiedAlternatives,
    },
  };
}