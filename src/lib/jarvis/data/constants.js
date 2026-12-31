/** Caps that already exist in product code. Export must not inherit them. */
export const SHEET_MATERIALIZE_ROW_CAP = 5000;
export const MODEL_PREVIEW_ROWS = 25;
export const HISTORICAL_BATCH_LIMIT_MAX = 5000;
export const EXPORT_CONTINUE_MAX_BATCHES = 200;

export const DATA_CAPABILITY_IDS = Object.freeze([
  "catalog.list",
  "catalog.describe",
  "research.resolve_entity",
  "research.search_events",
  "research.search_markets",
  "research.list_markets",
  "research.rank_markets",
  "research.search_wallets",
  "data.estimate_query",
  "data.query",
  "data.integration_query",
  "data.materialize",
  "data.continue",
  "data.read_preview",
  "data.read_schema",
  "data.sample",
  "data.filter",
  "data.sort",
  "data.join",
  "data.aggregate",
  "data.transform",
  "data.derive",
  "data.export",
  "datasets.attach_live",
  "datasets.stop",
  "datasets.refresh",
  "exports.preview",
  "exports.create",
  "exports.download",
]);
