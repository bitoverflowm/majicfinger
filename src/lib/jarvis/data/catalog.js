import { DATASETS, RESEARCH_FLOWS, findDataset, findFlow, getFlowsCatalog } from "@/lib/mcp/data/flowsCatalog";
import { catalogRealtimeFeeds } from "@/lib/mcp/data/realtime";
import { lakeConfigured } from "@/lib/mcp/data/historicalLake";
import { resolveCentaurRestConfig } from "@/lib/centaur/config";
import { WAR_ROOM_OVERLAY_GROUPS } from "@/lib/warRoom/overlayLayers.ts";
import { extractIntegrationsFromConfig } from "../parity/parseSource.js";
import { readRepoFile } from "../parity/repo.js";
import { dataResult, unavailableResult } from "./result.js";
import { canonicalNewsSourceId, NEWS_PULSE_SOURCE_ID } from "./newsSources.js";

function listUiIntegrations() {
  return extractIntegrationsFromConfig(
    readRepoFile("src/components/integrationsView/integrationsConfig.js"),
  ).map((integration) => ({
    id: integration.id,
    live: Boolean(integration.live),
    source: "src/components/integrationsView/integrationsConfig.js",
  }));
}

const FUTURE_SOURCE_IDS = Object.freeze([
  { id: "noaa", reason: "NOAA/SPC weather integrations are not implemented." },
  { id: "spc", reason: "NOAA/SPC weather integrations are not implemented." },
  { id: "rain_radar", reason: "Rain radar is not connected." },
  { id: "novig", reason: "Novig is not an approved integration." },
  { id: "osint", reason: "OSINT feeds are not implemented." },
]);

function datasetAvailability(dataset) {
  if (!dataset) return { availability: "unavailable", reason: "Unknown dataset." };
  if (dataset.status === "next") {
    return { availability: "unavailable", reason: `Catalog marks ${dataset.id} as next; it is not live.` };
  }
  if (dataset.id.startsWith("lake.") && !lakeConfigured(dataset.id.includes("kalshi") ? "kalshi" : "polymarket")) {
    return {
      availability: "unavailable",
      reason: "Historical archive query is not configured in this environment.",
    };
  }
  if (dataset.status === "partial") {
    return { availability: "partial", reason: "Catalog marks this dataset partial." };
  }
  return { availability: "available", reason: null };
}

function overlaySources() {
  return WAR_ROOM_OVERLAY_GROUPS.flatMap((group) =>
    group.layers.map((layer) => ({
      id: `war-room.overlay.${layer.id}`,
      family: "overlay",
      label: layer.label,
      availability: "unavailable",
      reason: "overlayLayers.ts keeps future groups gated; emptyOverlaySelection enables none.",
    })),
  );
}

export function listCatalogSources() {
  const centaur = resolveCentaurRestConfig();
  const realtime = catalogRealtimeFeeds();
  const datasets = DATASETS.map((dataset) => {
    const status = datasetAvailability(dataset);
    return {
      id: dataset.id,
      family: "dataset",
      venue: dataset.venue,
      table: dataset.table,
      catalogStatus: dataset.status,
      availability: status.availability,
      reason: status.reason,
      tools: dataset.tools,
    };
  });
  const flows = RESEARCH_FLOWS.map((flow) => ({
    id: flow.id,
    family: "flow",
    title: flow.title,
    catalogStatus: flow.status,
    availability: flow.status === "live" ? "available" : flow.status === "partial" ? "partial" : "unavailable",
    reason: flow.status === "live" ? null : `Catalog marks this flow ${flow.status}.`,
    tools: flow.tools,
  }));
  const integrations = listUiIntegrations().map((integration) => ({
    id: `integration.${integration.id}`,
    family: "integration",
    availability: integration.live ? "available" : "unavailable",
    reason: integration.live ? null : "integrationsConfig marks this integration live:false or coming soon.",
    source: integration.source,
  }));
  const feeds = (realtime.feeds || []).map((feed) => ({
    id: feed.id,
    family: "realtime",
    venue: feed.venue,
    availability: "available",
    transport: feed.transport || null,
    note: feed.note || "",
  }));
  const extras = [
    {
      id: "social.centaur",
      family: "social",
      availability: centaur.configured ? "available" : "unavailable",
      reason: centaur.configured ? null : "Centaur REST is not configured.",
    },
    {
      id: "news.archive",
      family: "news",
      availability: "available",
      reason: null,
    },
    {
      id: NEWS_PULSE_SOURCE_ID,
      family: "news",
      availability: "available",
      reason: null,
    },
    ...FUTURE_SOURCE_IDS.map((item) => ({
      id: item.id,
      family: "future",
      availability: "unavailable",
      reason: item.reason,
    })),
    ...overlaySources(),
  ];
  return {
    datasets,
    flows,
    integrations,
    feeds,
    extras,
    sources: [...datasets, ...flows, ...integrations, ...feeds, ...extras],
    catalog: getFlowsCatalog(),
  };
}

export function describeCatalogSource(sourceId) {
  const requested = String(sourceId || "").trim();
  if (!requested) return { found: false, availability: "unavailable", reason: "source id required" };
  const id = canonicalNewsSourceId(requested) || requested;
  const listed = listCatalogSources().sources.find((row) => row.id === id);
  if (listed) return { found: true, ...listed };
  const dataset = findDataset(id);
  if (dataset) {
    const status = datasetAvailability(dataset);
    return { found: true, id: dataset.id, family: "dataset", ...status, catalogStatus: dataset.status };
  }
  const flow = findFlow(id);
  if (flow) {
    return {
      found: true,
      id: flow.id,
      family: "flow",
      availability: flow.status === "live" ? "available" : "unavailable",
      reason: flow.status === "live" ? null : `Catalog marks this flow ${flow.status}.`,
    };
  }
  return { found: false, id, availability: "unavailable", reason: `Source ${id} is not in the Lychee catalog.` };
}

export function catalogList(command) {
  const listed = listCatalogSources();
  return dataResult({
    status: "success",
    capabilityId: command.capabilityId || "catalog.list",
    operationId: command.operationId || command.commandId || "catalog-list",
    explanation: `Listed ${listed.sources.length} catalog sources from existing Lychee catalogs. Unavailable items stay marked unavailable.`,
    counts: { matched: listed.sources.length, returned: listed.sources.length },
    data: {
      datasets: listed.datasets,
      flows: listed.flows,
      integrations: listed.integrations,
      feeds: listed.feeds,
      extras: listed.extras,
    },
  });
}

export function catalogDescribe(command) {
  const sourceId = command.args?.sourceId || command.args?.id || command.args?.datasetId;
  const described = describeCatalogSource(sourceId);
  if (!described.found || described.availability === "unavailable") {
    return unavailableResult({
      capabilityId: command.capabilityId || "catalog.describe",
      operationId: command.operationId || command.commandId || "catalog-describe",
      explanation: described.reason || `Source ${sourceId} is unavailable.`,
      data: described,
    });
  }
  return dataResult({
    status: described.availability === "partial" ? "partial" : "success",
    capabilityId: command.capabilityId || "catalog.describe",
    operationId: command.operationId || command.commandId || "catalog-describe",
    explanation: `Described ${described.id} from the existing catalog.`,
    data: described,
  });
}
