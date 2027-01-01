/**
 * Executable operation contracts derived from the live capability schemas and
 * the operational handbook. The same records feed model-facing tools and the
 * founder-readable handbook. This module does not invent sources that the
 * product has not implemented.
 */

import { JARVIS_CAPABILITY_FAMILIES } from "./families.js";
import { capabilityContract, listCapabilityContracts } from "../core/capabilitySchemas.js";
import { POLY_VOLUME_WINDOWS, KALSHI_VOLUME_WINDOWS } from "../data/marketList.js";

export const JARVIS_OPERATION_CONTRACT_VERSION = "1.0.0";

const FAMILY_PURPOSE = Object.freeze({
  catalog: "List and describe implemented Lychee data sources. Unavailable sources stay unavailable.",
  research: "Find, list, and rank markets, events, and wallets with existing Lychee search and list operations.",
  data: "Acquire, filter, join, aggregate, derive, and export owned datasets through existing Lychee resolvers.",
  datasets: "Attach, refresh, or stop an owned live feed snapshot.",
  workspace: "Create, open, read, rename, duplicate, and undo private workspace projects.",
  tabs: "Create, rename, reorder, and remove dashboard tabs.",
  sheets: "Create and edit native dashboard sheets bound to owned datasets.",
  charts: "Create and edit native charts from bound sheets, including Liveline and presentation presets.",
  text: "Create and style dashboard text blocks.",
  blocks: "Move, copy, resize, and delete dashboard blocks.",
  terminal: "Open and control Holder Terminal, Market Terminal, Social Signals, Kalshi vs Polymarket, and War Room.",
  map: "Set War Room view, projection, filters, and supported layers.",
  alerts: "Create and manage existing product alerts.",
  publish: "Preview, publish, and unpublish with existing permissions and confirmation.",
  exports: "Preview, create, and download owned exports.",
  watch: "Create and manage durable watches.",
  pulse: "Read and write Jarvis Pulse preferences. Briefings use the same Lychee operations as ordinary research.",
  tool: "Discover capability families and expand one family without blocking later families.",
  layout: "Set dashboard tab margins.",
});

const DOWNSTREAM = Object.freeze({
  "research.rank_markets": ["data.read_preview", "sheets.create", "charts.create"],
  "research.list_markets": ["data.filter", "data.sort", "sheets.create"],
  "research.search_markets": ["research.resolve_entity", "data.materialize", "sheets.create"],
  "data.integration_query": ["data.filter", "data.sort", "data.derive", "sheets.create"],
  "data.materialize": ["data.filter", "data.aggregate", "data.derive", "sheets.create"],
  "data.filter": ["data.sort", "data.aggregate", "sheets.create"],
  "data.sort": ["sheets.create", "charts.create"],
  "data.aggregate": ["sheets.create", "charts.create"],
  "data.derive": ["sheets.create", "sheets.derive"],
  "data.join": ["sheets.create", "charts.create"],
  "sheets.create": ["charts.create", "sheets.derive", "sheets.sort"],
  "charts.create": ["charts.update_mapping", "charts.update_text", "charts.change_type"],
});

const COMPOSITION = Object.freeze({
  "research.rank_markets": [
    "Rank Polymarket by 24 hour volume, then sheets.create with the returned datasetId and placeCharts true.",
    "A six-hour volume question is not this 24 hour field. Retrieve trades for resolved markets and aggregate with data.aggregate, and label the coverage.",
  ],
  "research.list_markets": [
    "List open Polymarket markets ordered by volume24hr, then filter or sort the owned dataset.",
    "Category weather on Polymarket uses listEvents with tag_slug weather, then flatten nested markets. Gamma /markets?tag_slug ignores the tag.",
  ],
  "data.integration_query": [
    "Pull Kalshi trades for one ticker between min_ts and max_ts, then data.aggregate volume.",
    "Describe Binance or Chainlink with operation describe. Do not invent a one-shot snapshot.",
  ],
  "data.materialize": [
    "Resolve a market, materialize trades for start_utc and end_utc, then derive notional with Price * Size.",
  ],
  "sheets.create": [
    "Bind datasetId from the preceding owned result. Native placement stamps descriptor, presentation, and default charts.",
  ],
  "charts.create": [
    "Follow-up plot that binds the preceding sheet or dataset. Do not invent sample rows.",
  ],
});

const LIMITATIONS = Object.freeze({
  "research.rank_markets": `Supported Polymarket volume windows: lifetime, ${Object.keys(POLY_VOLUME_WINDOWS).join(", ")} hours. Kalshi: lifetime and 24 hours on a featured or capped scan, not exchange-wide. An unsupported hour window is not replaced with 24 hour volume.`,
  "research.search_markets": "Requires a keyword, ticker, or name. Listing, ranking, and filtering without a keyword use list_markets or rank_markets.",
  "research.list_markets": "Date filters are market schedule bounds, not traded volume. A full Gamma page is not the exchange universe.",
  "data.query": "Catalog preview does not apply start_utc or end_utc, except news sources which filter publication timestamps. Live matched headlines use lychee.newsPulse. Keyword headline search uses news.archive and a query.",
  "data.materialize": "Requires a resolved market identity. This is not an exchange-wide ranking.",
  "data.sort": "Sorting a retrieved page keeps the source coverage. It is not an exchange-wide ranking.",
  "catalog.describe": "NOAA, SPC, rain radar, Novig, OSINT, coinGecko, twitter, geckoDex, and wallStreetBets are not implemented sources.",
  "publish.configure_domain": "Custom domain hosting is not implemented.",
});

const UNITS = Object.freeze({
  "research.rank_markets": "Polymarket Gamma volume is USD volume. Kalshi volume_fp and volume_24h_fp are fixed-point contract volume.",
});

const DEFAULTS = Object.freeze({
  "research.rank_markets": { metric: "window_volume", limit: 5, venue: "both" },
  "research.list_markets": { limit: 20 },
  "sheets.create": { placeCharts: true },
});

const PRECONDITIONS = Object.freeze({
  "research.search_markets": ["query"],
  "research.list_markets": ["venue"],
  "data.filter": ["datasetId"],
  "data.sort": ["datasetId"],
  "data.aggregate": ["datasetId"],
  "data.derive": ["datasetId"],
  "sheets.create": ["authorized project"],
  "charts.create": ["bound sheet or dataset with rows"],
});

function familyOf(id) {
  return String(id || "").split(".")[0] || "";
}

function parameterList(schema) {
  return Object.entries(schema?.properties || {}).map(([name, spec]) => ({
    name,
    type: spec?.type || "unknown",
    enum: spec?.enum || null,
    required: Array.isArray(schema?.required) && schema.required.includes(name),
  }));
}

export function familyDescriptions() {
  return JARVIS_CAPABILITY_FAMILIES.map((family) => ({
    id: family.id,
    purpose: FAMILY_PURPOSE[family.id] || `Lychee ${family.id} operations.`,
    operations: family.operations.map((operation) => `${family.id}.${operation}`),
  }));
}

export function buildOperationContract(id) {
  const schema = capabilityContract(id);
  const family = familyOf(id);
  return {
    contractVersion: JARVIS_OPERATION_CONTRACT_VERSION,
    id,
    family,
    purpose: schema.description,
    examples: schema.examples || [],
    inputSchema: schema.inputSchema,
    parameters: parameterList(schema.inputSchema),
    units: UNITS[id] || "",
    defaults: DEFAULTS[id] || {},
    preconditions: PRECONDITIONS[id] || [],
    coverage: LIMITATIONS[id] || "Coverage is the coverage of the underlying Lychee source and any later filter.",
    limitations: LIMITATIONS[id] || "",
    errors: ["SCHEMA_INVALID", "needs_clarification", "unavailable", "permission_required"],
    sideEffects: family === "publish" ? "public" : family === "workspace" || family === "sheets" || family === "charts" || family === "tabs" || family === "text" || family === "blocks" ? "workspace" : "read",
    permissions: family === "workspace" || family === "sheets" || family === "charts" ? ["workspace.write"] : ["data.read"],
    downstream: DOWNSTREAM[id] || [],
    presentation: id.startsWith("sheets.") || id.startsWith("charts.")
      ? "Use native descriptors, presets, charts, Liveline, stats, and War Room views. Do not invent a second chart mapping."
      : "",
    compositionExamples: COMPOSITION[id] || schema.examples || [],
    outputSchema: schema.outputSchema || { type: "object", additionalProperties: true },
    parameterMeanings: parameterList(schema.inputSchema).map((param) => ({
      name: param.name,
      meaning: param.required ? `${param.name} is required.` : `${param.name} is optional.`,
    })),
    supportedWindows: id === "research.rank_markets"
      ? { polymarket: POLY_VOLUME_WINDOWS, kalshi: KALSHI_VOLUME_WINDOWS }
      : {},
  };
}

export function listOperationContracts() {
  return Object.keys(listCapabilityContracts()).map((id) => buildOperationContract(id));
}

export function compactFamilyCatalogText() {
  return familyDescriptions()
    .map((family) => `${family.id}: ${family.purpose} Operations: ${family.operations.join(", ")}.`)
    .join(" ");
}

export function modelFacingDescription(id, fallback = "") {
  const contract = buildOperationContract(id);
  const parts = [
    contract.purpose || fallback,
    contract.examples.length ? `Examples: ${contract.examples.join("; ")}.` : "",
    contract.limitations ? `Limits: ${contract.limitations}` : "",
    contract.units ? `Units: ${contract.units}` : "",
    contract.downstream.length ? `Then: ${contract.downstream.join(", ")}.` : "",
    contract.compositionExamples[0] ? `Compose: ${contract.compositionExamples[0]}` : "",
  ].filter(Boolean);
  return parts.join(" ").slice(0, 1000);
}

export function renderFounderHandbookMarkdown() {
  const families = familyDescriptions();
  const contracts = listOperationContracts();
  const lines = [
    "# Jarvis operation handbook",
    "",
    "Generated from the same operation contracts the planner uses. Jarvis reasons. Lychee executes.",
    "",
    `Contract version: ${JARVIS_OPERATION_CONTRACT_VERSION}.`,
    "",
    "Unimplemented sources stay unimplemented: NOAA, SPC, rain radar, Novig, OSINT, and other catalog-unavailable integrations.",
    "",
    "## Families",
    "",
  ];
  for (const family of families) {
    lines.push(`### ${family.id}`, "", family.purpose, "", `Operations: ${family.operations.join(", ")}`, "");
  }
  lines.push("## Operations", "");
  for (const contract of contracts) {
    lines.push(`### ${contract.id}`, "");
    lines.push(contract.purpose, "");
    if (contract.examples.length) lines.push(`Examples: ${contract.examples.join("; ")}`, "");
    if (contract.parameters.length) {
      lines.push("Parameters:", "");
      for (const param of contract.parameters) {
        const extra = [param.type, param.required ? "required" : "optional", param.enum ? `enum ${param.enum.join("|")}` : ""]
          .filter(Boolean)
          .join(", ");
        lines.push(`- \`${param.name}\` (${extra})`);
      }
      lines.push("");
    }
    if (contract.defaults && Object.keys(contract.defaults).length) {
      lines.push(`Defaults: ${JSON.stringify(contract.defaults)}`, "");
    }
    if (contract.units) lines.push(`Units: ${contract.units}`, "");
    if (contract.limitations) lines.push(`Limitations: ${contract.limitations}`, "");
    if (contract.downstream.length) lines.push(`Downstream: ${contract.downstream.join(", ")}`, "");
    if (contract.compositionExamples.length) {
      lines.push("Composition:", "");
      for (const example of contract.compositionExamples) lines.push(`- ${example}`);
      lines.push("");
    }
  }
  return `${lines.join("\n")}\n`;
}
