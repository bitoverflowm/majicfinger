import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { JARVIS_FULL_PLATFORM_DEFAULT, JARVIS_FULL_PLATFORM_FLAG } from "../contract/version.js";
import { buildCapabilityInventory } from "../inventory/buildInventory.js";
import { mcpDocAccess } from "../../mcp/access.js";
import { xJarvisAutoRepliesPaused } from "../../mcp/xJarvis/replyPause.js";
import { emptyOverlaySelection } from "../../warRoom/overlayLayers.ts";
import { projectLookup, validProjectId } from "../../server/workspaceProjects.js";
import { csvField } from "../../sheetExportTable.js";
import { fail, pass } from "./status.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../../..");

function readRepo(rel) {
  return readFileSync(join(ROOT, rel), "utf8");
}

export function evaluateProductRegressions() {
  const rows = [];

  rows.push({
    id: "product.feature-flag-default-off",
    ...(JARVIS_FULL_PLATFORM_DEFAULT === false && JARVIS_FULL_PLATFORM_FLAG === "JARVIS_FULL_PLATFORM_ENABLED"
      ? pass("JARVIS_FULL_PLATFORM_ENABLED defaults false")
      : fail("Jarvis full platform flag default is not off")),
  });

  const inventory = buildCapabilityInventory();
  const implemented = inventory.items.filter(
    (item) => item.jarvisStatus === "implemented" || item.jarvisStatus === "done",
  );
  const falseImplemented = implemented.filter((item) => {
    if (item.jarvisStatus === "done") return true;
    if (item.kind === "registered_capability") return item.availability !== "jarvis_wired" || !item.executor;
    return item.binding?.availability !== "jarvis_wired" || !item.binding?.executor;
  });
  rows.push({
    id: "product.inventory-not-implemented",
    ...(falseImplemented.length === 0
      ? pass("Implemented inventory rows have wired executors and nothing is marked done")
      : fail(`Inventory marked implemented without a wired executor: ${falseImplemented.map((item) => item.id).join(", ")}`)),
  });

  const rain = inventory.items.find((item) => item.id === "warroom.overlay.weather.rain");
  rows.push({
    id: "product.rain-radar-unavailable",
    ...(rain?.productStatus === "unavailable"
      ? pass("Rain radar overlay remains unavailable")
      : fail("Rain radar overlay is not marked unavailable")),
  });

  const overlays = emptyOverlaySelection();
  rows.push({
    id: "product.overlay-selection-empty",
    ...(Object.keys(overlays).length === 0
      ? pass("emptyOverlaySelection enables no future overlays")
      : fail("emptyOverlaySelection enabled overlay keys")),
  });

  rows.push({
    id: "product.mcp-signed-out-denied",
    ...(mcpDocAccess(null).ok === false
      ? pass("Signed-out MCP docs access is denied")
      : fail("Signed-out MCP docs access was allowed")),
  });

  const confirmSource = readRepo("src/lib/mcp/confirm.js");
  rows.push({
    id: "product.export-and-publish-need-confirm",
    ...(confirmSource.includes("MCP_ACTION_CLASSES.publish") &&
    confirmSource.includes("MCP_ACTION_CLASSES.export") &&
    confirmSource.includes("MCP_ACTION_CLASSES.materialize") &&
    confirmSource.includes("return true")
      ? pass("Existing MCP confirmation source requires export, publish, and materialize")
      : fail("MCP confirmation source does not require export/publish/materialize")),
  });

  const prev = process.env.X_JARVIS_AUTO_REPLIES;
  delete process.env.X_JARVIS_AUTO_REPLIES;
  const paused = xJarvisAutoRepliesPaused();
  if (prev === undefined) delete process.env.X_JARVIS_AUTO_REPLIES;
  else process.env.X_JARVIS_AUTO_REPLIES = prev;
  rows.push({
    id: "product.x-replies-paused",
    ...(paused ? pass("X Jarvis auto-replies stay paused by default") : fail("X Jarvis auto-replies are not paused")),
  });

  const projectId = "64b0f0f0f0f0f0f0f0f0f0f0";
  const lookup = projectLookup("fixture-user-a", projectId);
  rows.push({
    id: "product.project-lookup-scoped-to-session-user",
    ...(validProjectId(projectId) === projectId &&
    lookup.filter.user_id === "fixture-user-a" &&
    String(lookup.filter._id) === projectId
      ? pass("Project lookup binds project id to the session user id")
      : fail("Project lookup is not scoped to the session user")),
  });

  const dashboardHandler = readRepo("src/pages/api/workspace-dashboards/[id].js");
  rows.push({
    id: "product.dashboard-handler-uses-session-user",
    ...(dashboardHandler.includes("sessionUserId(req)") &&
    dashboardHandler.includes("user_id: userId") &&
    !dashboardHandler.includes("body.userId") &&
    !dashboardHandler.includes("body.user_id")
      ? pass("Workspace dashboard handler authorizes with sessionUserId and user_id")
      : fail("Workspace dashboard handler does not clearly bind to session user")),
  });

  const publishHandler = readRepo("src/pages/api/workspace-dashboards/publish/[id].js");
  rows.push({
    id: "product.publish-handler-uses-session-user",
    ...(publishHandler.includes("sessionUserId(req)") && publishHandler.includes("user_id: userId")
      ? pass("Publish handler authorizes with sessionUserId and user_id")
      : fail("Publish handler does not clearly bind to session user")),
  });

  const csvSource = readRepo("src/lib/sheetExportTable.js");
  const csvEscapesFormula =
    csvSource.includes("CSV_FORMULA_PREFIX") &&
    csvField("=1+1") === "'=1+1" &&
    csvField("+cmd") === "'+cmd" &&
    csvField("@sum") === "'@sum" &&
    csvField("-1.5") === "-1.5";
  rows.push({
    id: "product.csv-formula-escape-observation",
    ...(csvEscapesFormula
      ? pass("Sheet csvField neutralizes leading =,+,-,@ and leaves numeric cells unchanged")
      : fail("Sheet csvField still writes unescaped formula cells")),
  });

  return rows;
}
