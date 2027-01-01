/**
 * Dependency-aware tool routing. The first planner step sees compact family
 * descriptions plus the schemas inferred from the objective. Later steps expand
 * families that were used, discovered, or required by remaining dashboard work.
 * Selecting one family never removes discover or previously opened families.
 */

import { JARVIS_CAPABILITY_FAMILIES } from "../contract/families.js";
import { compactFamilyCatalogText, familyDescriptions } from "../contract/operations.js";

const ALWAYS_IDS = Object.freeze(["tool.discover", "catalog.list", "catalog.describe"]);

const FAMILY_HINTS = Object.freeze([
  ["research", /\b(market|markets|rank|ranked|ranking|volume|polymarket|kalshi|ticker|wallet|event|events|holder|search|list)\b/i],
  ["data", /\b(volume|trade|trades|historical|filter|sort|aggregate|formula|derive|join|dataset|preview|schema|sample|six[- ]hour|6[- ]hour|window|news|binance|chainlink|chart|sheet|rank)\b/i],
  ["datasets", /\b(live|tape|stream|subscription)\b/i],
  ["workspace", /\b(dashboard|project|workspace|sheet|chart|place|populate)\b/i],
  ["tabs", /\b(tab|tabs)\b/i],
  ["sheets", /\b(sheet|sheets|dashboard|populate|table|plot that|place)\b/i],
  ["charts", /\b(chart|charts|plot|graph|visuali[sz]e|treemap|liveline)\b/i],
  ["text", /\b(title|caption|heading|text block)\b/i],
  ["blocks", /\b(move|resize|delete block|copy block)\b/i],
  ["terminal", /\b(war room|holders|markets terminal|social signals|kalshi vs polymarket|terminal)\b/i],
  ["map", /\b(war room|map|projection|2d|3d)\b/i],
  ["alerts", /\b(alert|alerts)\b/i],
  ["watch", /\b(watch|watchlist)\b/i],
  ["publish", /\b(publish|unpublish|share)\b/i],
  ["exports", /\b(export|csv|xlsx|download)\b/i],
  ["pulse", /\b(pulse|briefing|preference)\b/i],
]);

const DASHBOARD_DEFAULT_FAMILIES = Object.freeze(["research", "data", "workspace", "sheets", "charts"]);

function familyOf(id) {
  return String(id || "").split(".")[0] || "";
}

export function inferFamiliesFromObjective({ userText = "", context = null, receipts = [], datasets = [] } = {}) {
  const text = String(userText || "");
  const families = new Set(["tool", "catalog"]);
  for (const [family, pattern] of FAMILY_HINTS) {
    if (pattern.test(text)) families.add(family);
  }
  const surface = String(context?.surface || context?.terminal?.surface || "");
  if (context?.projectId || surface === "dashboard" || /\bdashboard\b/i.test(text)) {
    for (const family of DASHBOARD_DEFAULT_FAMILIES) families.add(family);
  }
  if (surface && surface !== "dashboard" && surface !== "projects") {
    families.add("terminal");
    if (surface === "war-room") families.add("map");
  }
  if (context?.chartId) families.add("charts");
  if (context?.sheetId) families.add("sheets");
  for (const receipt of receipts || []) {
    const family = familyOf(receipt?.capabilityId);
    if (family) families.add(family);
    if (family === "research" || family === "data") {
      families.add("data");
      if (context?.projectId) {
        families.add("sheets");
        families.add("charts");
      }
    }
  }
  if ((datasets || []).length && context?.projectId) {
    families.add("sheets");
    families.add("charts");
    families.add("data");
  }
  const opened = [...families].filter((family) => family !== "tool" && family !== "catalog");
  if (!opened.length) {
    families.add("research");
    families.add("data");
  }
  return [...families];
}

export function expandFamiliesFromDiscover(receipts = [], expanded = []) {
  const next = new Set(expanded);
  for (const receipt of receipts || []) {
    if (receipt?.capabilityId !== "tool.discover") continue;
    const family = String(receipt?.data?.family || receipt?.args?.family || "").trim();
    if (family) next.add(family);
  }
  return [...next];
}

export function selectPlannerTools({
  registry,
  userText = "",
  context = null,
  receipts = [],
  datasets = [],
  expandedFamilies = [],
} = {}) {
  const inferred = inferFamiliesFromObjective({ userText, context, receipts, datasets });
  const families = new Set([...inferred, ...expandedFamilies, ...expandFamiliesFromDiscover(receipts, expandedFamilies)]);
  const all = registry.modelTools();
  const selected = all.filter((tool) => ALWAYS_IDS.includes(tool.capabilityId) || families.has(familyOf(tool.capabilityId)));
  return {
    tools: selected.length ? selected : all,
    families: [...families],
    catalogText: compactFamilyCatalogText(),
    familyDescriptions: familyDescriptions(),
  };
}

export function remainingFamilyIds(openFamilies = []) {
  const open = new Set(openFamilies);
  return JARVIS_CAPABILITY_FAMILIES.map((row) => row.id).filter((id) => !open.has(id));
}
