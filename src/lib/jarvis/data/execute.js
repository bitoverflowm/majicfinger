import { catalogDescribe, catalogList } from "./catalog.js";
import { resolveEntity, searchEvents, searchMarkets, searchWallets } from "./identity.js";
import { listMarkets, rankMarkets } from "./marketList.js";
import { attachPersistedRankDatasets } from "./rankPersist.js";
import { queryIntegration } from "./integrationQuery.js";
import {
  continueHistoricalUntilComplete,
  estimateQuery,
  materializeHistorical,
  readDatasetPreview,
  readDatasetSchema,
} from "./historical.js";
import { exportDataset, previewExport } from "./exportData.js";
import {
  aggregateDataset,
  analyzeDataset,
  deriveDataset,
  filterDataset,
  sortDataset,
  joinDatasets,
  queryDataset,
  sampleDataset,
  transformDataset,
} from "./query.js";
import { attachLive, refreshLive, stopLive } from "./live.js";
import { errorResult } from "./result.js";

export async function executeDataCapability(command, deps = {}) {
  const id = command?.capabilityId;
  switch (id) {
    case "catalog.list":
      return catalogList(command);
    case "catalog.describe":
      return catalogDescribe(command);
    case "research.resolve_entity":
      return resolveEntity(command, deps);
    case "research.search_events":
      return searchEvents(command, deps);
    case "research.search_markets":
      return searchMarkets(command, deps);
    case "research.list_markets":
      return listMarkets(command, deps);
    case "research.rank_markets": {
      const ranked = await rankMarkets(command, deps);
      return attachPersistedRankDatasets(command, ranked, deps);
    }
    case "research.search_wallets":
      return searchWallets(command, deps);
    case "data.estimate_query":
      return estimateQuery(command);
    case "data.query":
      return queryDataset(command, deps);
    case "data.integration_query":
      return queryIntegration(command, deps);
    case "data.materialize":
      return materializeHistorical(command, deps);
    case "data.continue":
      return materializeHistorical(command, deps);
    case "data.read_preview":
      return readDatasetPreview(command, deps);
    case "data.read_schema":
      return readDatasetSchema(command, deps);
    case "data.sample":
      return sampleDataset(command, deps);
    case "data.filter":
      return filterDataset(command, deps);
    case "data.sort":
      return sortDataset(command, deps);
    case "data.join":
      return joinDatasets(command, deps);
    case "data.aggregate":
      return aggregateDataset(command, deps);
    case "data.transform":
      return command.args?.kind ? analyzeDataset(command, deps) : transformDataset(command, deps);
    case "data.derive":
      return deriveDataset(command, deps);
    case "data.export":
    case "exports.create":
    case "exports.download":
      return exportDataset(command, deps);
    case "exports.preview":
      return previewExport(command, deps);
    case "datasets.attach_live":
      return attachLive(command, deps);
    case "datasets.stop":
      return stopLive(command);
    case "datasets.refresh":
      return refreshLive(command, deps);
    default:
      return errorResult({
        capabilityId: id || "data.query",
        operationId: command?.operationId || command?.commandId || "unknown",
        explanation: `Data adapter does not own capability ${id}.`,
        errorCode: "unsupported_capability",
      });
  }
}

export { continueHistoricalUntilComplete };
