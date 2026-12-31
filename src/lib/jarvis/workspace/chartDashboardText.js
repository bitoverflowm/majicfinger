/**
 * Typed ChartDashboard free-text commands.
 * Rows live on ChartDashboard layout documents saved through the chart-dashboard write path.
 */

import { DASHBOARD_FREE_TEXT_PLACEHOLDER } from "@/lib/dashboardFreeTextTheme";
import { TEXT_THEME_KEYS, mergeTextTheme, sanitizeTextTheme, textThemePatchProblem, textVariantOf } from "@/lib/textBlockFormat";
import { cloneJson, newWorkspaceId } from "./ids.js";
import { errorResult, workspaceResult } from "./results.js";
import { safePlainText } from "./safeText.js";

export const CHART_DASHBOARD_TEXT_CAPABILITY_IDS = Object.freeze([
  "chart_dashboard.text_create",
  "chart_dashboard.text_update",
  "chart_dashboard.text_style",
]);

function dashboardIdOf(command) {
  return String(command.args?.dashboardId || command.target?.projectId || "");
}

function layoutRows(document) {
  const layout = document?.layout && typeof document.layout === "object" ? document.layout : { version: 1, rows: [] };
  const rows = cloneJson(Array.isArray(layout.rows) ? layout.rows : []);
  return { layout: { ...layout, version: layout.version || 1, rows }, rows };
}

function findTextRow(rows, rowId) {
  const id = String(rowId || "");
  return rows.find((row) => row && row.type === "text" && String(row.id) === id) || null;
}

function ok(command, row, explanation, data) {
  return workspaceResult({
    status: "success",
    capabilityId: command.capabilityId,
    operationId: command.commandId,
    explanation,
    revision: row.revision,
    refs: [],
    data,
  });
}

async function loadOwned(store, command) {
  const dashboardId = dashboardIdOf(command);
  if (!dashboardId) {
    return { error: errorResult(command, "A chart dashboard id is required.", "DASHBOARD_REQUIRED", { status: "needs_clarification" }) };
  }
  if (typeof store.getChartDashboard !== "function") {
    return { error: errorResult(command, "Chart dashboard storage is unavailable.", "UNAVAILABLE", { status: "unavailable" }) };
  }
  const row = await store.getChartDashboard(dashboardId);
  if (!row) return { error: errorResult(command, "Chart dashboard not found.", "NOT_FOUND") };
  if (row.userId !== command.actor.userId && !command.actor.isOwner) {
    return { error: errorResult(command, "This chart dashboard is not available to the signed-in user.", "PERMISSION", { status: "permission_required" }) };
  }
  return { dashboardId, row };
}

async function saveLayout(store, command, row, layout) {
  try {
    return await store.saveChartDashboardLayout(row.dashboardId, command.expectedRevision ?? row.revision, layout, {
      commandId: command.commandId,
      capabilityId: command.capabilityId,
    });
  } catch (error) {
    if (error.code === "REVISION_CONFLICT") {
      return {
        conflict: errorResult(command, "The chart dashboard changed since this command was prepared. Reload and retry.", "REVISION_CONFLICT", {
          revision: error.currentRevision,
          followUp: "Read the chart dashboard again and reapply only the intended text row.",
        }),
      };
    }
    throw error;
  }
}

export async function handleChartDashboardText(store, command) {
  const gate = await loadOwned(store, command);
  if (gate.error) return gate.error;
  const { row } = gate;
  const args = command.args || {};
  const next = layoutRows(row.document);

  if (command.capabilityId === "chart_dashboard.text_create") {
    const variant = textVariantOf(args.textVariant);
    const format = args.textTheme || args.format || Object.fromEntries(
      Object.entries(args).filter(([key]) => TEXT_THEME_KEYS.includes(key)),
    );
    const textRow = {
      id: newWorkspaceId("row"),
      type: "text",
      textVariant: variant,
      body: safePlainText(args.body || args.text || DASHBOARD_FREE_TEXT_PLACEHOLDER, 4000),
      textTheme: sanitizeTextTheme(format, variant),
    };
    next.layout.rows = [...next.rows, textRow];
    const saved = await saveLayout(store, command, row, next.layout);
    if (saved.conflict) return saved.conflict;
    const persisted = findTextRow(saved.document.layout?.rows || [], textRow.id) || textRow;
    return ok(command, saved, "Created a chart-dashboard free-text row.", {
      dashboardId: saved.dashboardId,
      rowId: persisted.id,
      body: persisted.body,
      textVariant: persisted.textVariant,
      textTheme: persisted.textTheme,
    });
  }

  const found = findTextRow(next.rows, args.rowId || args.blockId);
  if (!found) return errorResult(command, "Free-text row not found.", "TEXT_NOT_FOUND");

  if (command.capabilityId === "chart_dashboard.text_update") {
    if (args.body != null || args.text != null) found.body = safePlainText(args.body ?? args.text, 4000);
    next.layout.rows = next.rows;
    const saved = await saveLayout(store, command, row, next.layout);
    if (saved.conflict) return saved.conflict;
    const persisted = findTextRow(saved.document.layout?.rows || [], found.id) || found;
    return ok(command, saved, "Updated the chart-dashboard free-text row.", {
      dashboardId: saved.dashboardId,
      rowId: persisted.id,
      body: persisted.body,
      textVariant: persisted.textVariant,
      textTheme: persisted.textTheme,
    });
  }

  if (command.capabilityId === "chart_dashboard.text_style") {
    const partial = args.textTheme || args.format || Object.fromEntries(
      Object.entries(args).filter(([key]) => TEXT_THEME_KEYS.includes(key) || key === "textVariant"),
    );
    const problem = textThemePatchProblem(partial);
    if (problem) return errorResult(command, problem, "TEXT_STYLE_INVALID");
    if (partial.textVariant) found.textVariant = textVariantOf(partial.textVariant);
    found.textVariant = textVariantOf(found.textVariant);
    found.textTheme = mergeTextTheme(found.textTheme, partial, found.textVariant);
    next.layout.rows = next.rows;
    const saved = await saveLayout(store, command, row, next.layout);
    if (saved.conflict) return saved.conflict;
    const persisted = findTextRow(saved.document.layout?.rows || [], found.id) || found;
    return ok(command, saved, "Updated the chart-dashboard free-text format.", {
      dashboardId: saved.dashboardId,
      rowId: persisted.id,
      textVariant: persisted.textVariant,
      textTheme: persisted.textTheme,
    });
  }

  return errorResult(command, `Unsupported chart dashboard capability ${command.capabilityId}`, "UNSUPPORTED");
}
