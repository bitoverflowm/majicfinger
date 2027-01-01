/**
 * Workspace and visualization command adapters.
 * Mutations go through the store contract with revision checks.
 * The default production caller passes the Mongo store; tests pass the memory double.
 */

import { emptyWorkspaceDashboard } from "@/lib/workspaceDashboardDocument";
import { evaluateCellFormula } from "@/lib/columnFormula";
import { applyFunctionColumn, recomputeFunctionColumn } from "@/lib/sheetFunctionColumn";
import { getSharedDatasetStore } from "../data/datasetStore.js";
import { FORMULA_RECALC_SNAPSHOT } from "@/lib/sheetFormulaRuntime/formulaModes";
import { applyRefineQueryToRows, inferRefineColumnKind } from "@/lib/sheetOperations/refineQuery";
import { aggregateBucketRows } from "@/lib/sheetOperations/aggregateBucketRows";
import { formulaHasWhereSugar } from "@/lib/sheetFormulaRuntime/formulaModes";
import { sanitizeTabMargins } from "@/lib/workspaceTabMargins";
import { CHART_CREATION_SOURCE } from "@/lib/chartSources";
import { chartDesignForSheet, isMarketCardSheet } from "@/lib/visualizations/sheetCharts";
import {
  draftSheetFromDataset,
  editorChartFromNativeSheet,
  identityFromDatasetRecord,
  placeNativeSheets,
} from "@/lib/visualizations/nativePlacement";
import { stampDataset } from "@/lib/visualizations/datasetDescriptor";
import { TEXT_THEME_KEYS, mergeTextTheme, sanitizeTextTheme, textThemePatchProblem, textVariantOf } from "@/lib/textBlockFormat";
import { parseJarvisCommand } from "../contract/command.js";
import { assertServerActor } from "../contract/actor.js";
import { familyCapabilityIds } from "../contract/families.js";
import { arbitraryPatchProblem } from "./rejectPatch.js";
import { errorResult, workspaceResult } from "./results.js";
import { cloneDocument, columnIndex, findBlock, findSheet, findSheetByDatasetId, findTab, makeSheetBlock, nextBlockPlacement, recordsOf, sheetAsChartSource, sheetHasRealRows, storedTabId, tabBlocks, textBlockPlacement, writeRecords } from "./document.js";
import { newWorkspaceId } from "./ids.js";
import { safeLinkHref, safePlainText } from "./safeText.js";
import {
  applyChartAnnotationPatch,
  applyChartCitationPatch,
  applyChartMappingPatch,
  rebindChartAnnotationsAfterMapping,
  applyChartOptionPatch,
  colorOptionPatchesFromMappingArgs,
  applyChartOverlayPatch,
  applyChartTextPatch,
  changeChartStyle,
  changeChartType,
  defaultDesignForSheet,
  readResolvedChart,
} from "./chartPatch.js";
import { getClientContext } from "../ui/clientContextStore.js";
import { deliverClientIntent } from "../ui/clientIntentBus.js";
import { attachWorkspaceClientSync, workspaceMutationWarrantsClientSync } from "./clientSync.js";
import { expandChartSpeechArgs, resolveChartTarget } from "../ui/referenceResolve.js";
import { applyCanonicalPublish, previewPublication, publicPublicationView, unpublishPublication } from "./publish.js";
import { CHART_DASHBOARD_TEXT_CAPABILITY_IDS, handleChartDashboardText } from "./chartDashboardText.js";
import {
  BROWSER_CHART_FORMATS,
  BROWSER_SHEET_FORMATS,
  CHART_EXPORT_FORMATS,
  SERVER_SHEET_FORMATS,
  SHEET_EXPORT_FORMATS,
  chartExportDescriptor,
  clientExportCommand,
  createExportRecord,
  sheetExportPayload,
} from "./exports.js";

export const WORKSPACE_CAPABILITY_IDS = Object.freeze([
  ...familyCapabilityIds().filter((id) =>
    /^(workspace|tabs|sheets|charts|text|blocks|publish|exports)\./.test(id),
  ),
  "workspace.undo",
  "layout.set_margins",
  ...CHART_DASHBOARD_TEXT_CAPABILITY_IDS,
]);

const READ_IDS = new Set([
  "workspace.list",
  "workspace.open",
  "workspace.read",
  "sheets.read",
  "charts.read",
  "publish.preview",
  "exports.preview",
  "exports.download",
]);

const CONFIRM_IDS = new Set([
  "tabs.remove",
  "blocks.delete",
  "publish.publish",
  "publish.unpublish",
]);

function projectIdOf(command) {
  return command.target?.projectId || command.args?.projectId || command.clientContext?.projectId || "";
}

async function requireProject(store, command) {
  const projectId = String(projectIdOf(command) || "");
  if (!projectId) {
    return {
      error: errorResult(
        command,
        "Open the project you want to change. I will not guess from the first available project.",
        "PROJECT_REQUIRED",
        { status: "needs_clarification" },
      ),
    };
  }
  if (!(await store.owned(command.actor, projectId)) && command.capabilityId !== "workspace.create") {
    return { error: errorResult(command, "This project is not available to the signed-in user.", "PERMISSION", { status: "permission_required" }) };
  }
  const row = await store.get(projectId);
  if (!row && command.capabilityId !== "workspace.list" && command.capabilityId !== "workspace.create") {
    return { error: errorResult(command, "Project not found.", "NOT_FOUND") };
  }
  return { projectId, row };
}

async function mutate(store, command, row, nextDocument) {
  try {
    return await store.replace(row.projectId, command.expectedRevision ?? row.revision, nextDocument, {
      commandId: command.commandId,
      capabilityId: command.capabilityId,
    });
  } catch (error) {
    if (error.code === "REVISION_CONFLICT") {
      return {
        conflict: errorResult(command, "The workspace changed since this command was prepared. Reload and retry.", "REVISION_CONFLICT", {
          revision: error.currentRevision,
          followUp: "Read the workspace again and reapply only the intended field.",
        }),
      };
    }
    throw error;
  }
}

function ok(command, row, explanation, data, extra = {}) {
  return workspaceResult({
    status: extra.status || "success",
    capabilityId: command.capabilityId,
    operationId: command.commandId,
    explanation,
    revision: row?.revision,
    refs: extra.refs || (row ? [{ kind: "workspace", projectId: row.projectId, revision: row.revision }] : []),
    data,
    followUp: extra.followUp,
    counts: extra.counts,
    sources: extra.sources,
  });
}

function typedPatches(args) {
  if (Array.isArray(args.fields) && args.fields.every((item) => item && typeof item === "object" && (item.field || item.key))) {
    return args.fields.map((item) => ({ field: item.field || item.key, value: item.value }));
  }
  if (args.field || args.key) return [{ field: args.field || args.key, value: args.value }];
  return [];
}

async function handleWorkspace(store, command) {
  const args = command.args || {};
  if (command.capabilityId === "workspace.list") {
    const items = await store.list(command.actor);
    return ok(command, null, `Listed ${items.length} projects.`, { items }, { counts: { returned: items.length, matched: items.length } });
  }
  if (command.capabilityId === "workspace.create") {
    const document = emptyWorkspaceDashboard();
    if (args.name) document.name = safePlainText(args.name, 120);
    const row = await store.insert({
      actor: command.actor,
      document,
      projectId: args.projectId,
    });
    command.actor.authorizedProjectIds = [...new Set([...(command.actor.authorizedProjectIds || []), row.projectId])];
    return ok(command, row, `Created project ${row.document.name}.`, { projectId: row.projectId, document: row.document });
  }
  const gate = await requireProject(store, command);
  if (gate.error) return gate.error;
  const { row } = gate;

  if (command.capabilityId === "workspace.open" || command.capabilityId === "workspace.read") {
    return ok(command, row, `Read project ${row.document.name}.`, {
      projectId: row.projectId,
      revision: row.revision,
      document: row.document,
    });
  }
  if (command.capabilityId === "workspace.rename") {
    const next = cloneDocument(row.document);
    next.name = safePlainText(args.name, 120) || next.name;
    const saved = await mutate(store, command, row, next);
    if (saved.conflict) return saved.conflict;
    return ok(command, saved, `Renamed the project to ${saved.document.name}.`, { name: saved.document.name });
  }
  if (command.capabilityId === "workspace.duplicate") {
    const copy = cloneDocument(row.document);
    copy.name = safePlainText(args.name || `${row.document.name} copy`, 120);
    const created = await store.insert({ actor: command.actor, document: copy });
    command.actor.authorizedProjectIds = [...new Set([...(command.actor.authorizedProjectIds || []), created.projectId])];
    return ok(command, created, `Duplicated the project as ${created.document.name}.`, { projectId: created.projectId });
  }
  if (command.capabilityId === "workspace.undo") {
    try {
      const saved = await store.undo(row.projectId, command.expectedRevision ?? row.revision);
      return ok(command, saved, "Undid the last workspace mutation.", { document: saved.document });
    } catch (error) {
      if (error.code === "REVISION_CONFLICT") {
        return errorResult(command, "The workspace changed since this undo was prepared.", "REVISION_CONFLICT", { revision: error.currentRevision });
      }
      return errorResult(command, error.message, error.code || "UNDO_FAILED");
    }
  }
  return errorResult(command, `Unsupported workspace capability ${command.capabilityId}`, "UNSUPPORTED");
}

async function handleTabs(store, command) {
  const gate = await requireProject(store, command);
  if (gate.error) return gate.error;
  const { row } = gate;
  const args = command.args || {};
  const next = cloneDocument(row.document);

  if (command.capabilityId === "tabs.create") {
    if (next.tabs.length >= 30) return errorResult(command, "This project already has the maximum number of tabs.", "TAB_LIMIT");
    const id = safePlainText(args.tabId || newWorkspaceId("tab"), 80);
    if (next.tabs.some((tab) => tab.id === id)) return errorResult(command, "That tab id already exists.", "TAB_EXISTS");
    const tab = { id, name: safePlainText(args.name || "Untitled", 80) || "Untitled", blank: true };
    if (args.margins) {
      const margins = sanitizeTabMargins(args.margins);
      if (margins) tab.margins = margins;
    }
    next.tabs.push(tab);
    next.blocks[id] = [];
    if (args.active) next.active_tab_id = id;
    const saved = await mutate(store, command, row, next);
    if (saved.conflict) return saved.conflict;
    const base = ok(command, saved, `Created tab ${tab.name}.`, { tab }, {
      refs: [{ kind: "tab", projectId: row.projectId, tabId: id, revision: saved.revision }],
    });
    return attachWorkspaceClientSync(command, saved, base, {
      tabId: id,
      activeTabId: args.active ? id : undefined,
      tabs: saved.document.tabs,
    });
  }

  const tab = findTab(next, args.tabId);
  if (!tab && command.capabilityId !== "tabs.reorder") {
    return errorResult(command, "Tab not found.", "TAB_NOT_FOUND");
  }

  if (command.capabilityId === "tabs.rename") {
    tab.name = safePlainText(args.name, 80) || tab.name;
    const saved = await mutate(store, command, row, next);
    if (saved.conflict) return saved.conflict;
    return ok(command, saved, `Renamed the tab to ${tab.name}.`, { tab });
  }
  if (command.capabilityId === "tabs.reorder") {
    const order = Array.isArray(args.tabIds) ? args.tabIds.map(String) : [];
    if (!order.length) return errorResult(command, "tabs.reorder needs tabIds.", "ARGS");
    const byId = new Map(next.tabs.map((item) => [item.id, item]));
    if (order.some((id) => !byId.has(id)) || order.length !== next.tabs.length) {
      return errorResult(command, "tabIds must list every current tab once.", "TAB_ORDER");
    }
    next.tabs = order.map((id) => byId.get(id));
    const saved = await mutate(store, command, row, next);
    if (saved.conflict) return saved.conflict;
    return ok(command, saved, "Reordered tabs.", { tabs: saved.document.tabs });
  }
  if (command.capabilityId === "tabs.remove") {
    if (next.tabs.length <= 1) return errorResult(command, "A project needs at least one tab.", "LAST_TAB");
    next.tabs = next.tabs.filter((item) => item.id !== tab.id);
    delete next.blocks[tab.id];
    if (next.active_tab_id === tab.id) next.active_tab_id = next.tabs[0].id;
    const saved = await mutate(store, command, row, next);
    if (saved.conflict) return saved.conflict;
    return ok(command, saved, `Removed tab ${tab.name}.`, { tabId: tab.id });
  }
  return errorResult(command, `Unsupported tabs capability ${command.capabilityId}`, "UNSUPPORTED");
}

async function handleLayout(store, command) {
  const gate = await requireProject(store, command);
  if (gate.error) return gate.error;
  const { row } = gate;
  const next = cloneDocument(row.document);
  const tab = findTab(next, command.args?.tabId);
  if (!tab) return errorResult(command, "Tab not found.", "TAB_NOT_FOUND");
  const margins = sanitizeTabMargins(command.args?.margins);
  if (!margins) return errorResult(command, "margins must include left, right, top, and bottom.", "ARGS");
  tab.margins = margins;
  const saved = await mutate(store, command, row, next);
  if (saved.conflict) return saved.conflict;
  return ok(command, saved, "Updated tab margins.", { tabId: tab.id, margins });
}

function resolveTabId(document, args) {
  const raw = String(args.tabId || document.active_tab_id || "");
  return storedTabId(document, raw) || raw;
}

async function handleSheets(store, command) {
  const gate = await requireProject(store, command);
  if (gate.error) return gate.error;
  const { row } = gate;
  const args = command.args || {};
  const next = cloneDocument(row.document);
  const tabId = resolveTabId(next, args);

  if (command.capabilityId === "sheets.create") {
    const list = tabBlocks(next, tabId);
    let records = Array.isArray(args.records) ? args.records : undefined;
    let columns = args.columns;
    let ownedRecord = null;
    if (args.datasetId) {
      const owned = await getSharedDatasetStore().requireOwned(command.actor, args.datasetId);
      if (!owned.ok && !records) return errorResult(command, "Dataset not found or not owned.", "DATASET_NOT_FOUND");
      if (owned.ok) {
        ownedRecord = owned.record;
        if (!records) records = await getSharedDatasetStore().readRows(owned.record.datasetId);
        if (!columns?.length) {
          columns = (owned.record.schema || []).map((column) => ({
            id: column.id,
            title: column.id,
            width: 120,
            type: column.type || "text",
          }));
        }
      }
    }
    const identity = ownedRecord
      ? identityFromDatasetRecord(ownedRecord)
      : { integrationId: args.integrationId || "", table: args.table || "", pull: null };
    const useNative = Boolean(identity.table || args.table || args.integrationId);
    const placeCharts = args.placeCharts !== false;
    let block;
    let chartBlocks = [];
    if (useNative) {
      const draft = draftSheetFromDataset({
        record: ownedRecord || {
          schema: columns,
          catalogId: identity.integrationId && identity.table ? `${identity.integrationId}.${identity.table}` : "",
          query: args.query || null,
          provenance: args.provenance || null,
        },
        rows: records || [],
        title: safePlainText(args.title || "Sheet", 200),
        datasetId: args.datasetId,
      });
      if (args.integrationId) draft.integrationId = String(args.integrationId);
      if (args.table) draft.table = String(args.table);
      if (args.role === "calculation") draft.role = "calculation";
      const placed = placeNativeSheets([draft], {
        existing: list,
        ownerScope: command.actor.userId,
        chartsFirst: Boolean(args.chartsFirst),
      });
      block = placed.sheets[0];
      chartBlocks = placeCharts ? placed.charts : [];
      if (args.role === "calculation") block.role = "calculation";
      list.push(block, ...chartBlocks);
    } else {
      block = makeSheetBlock({
        title: safePlainText(args.title || "Sheet", 200),
        columns,
        records,
        role: args.role,
      });
      Object.assign(block, nextBlockPlacement(list), { w: 640, h: 360 });
      if (args.datasetId) block.datasetId = String(args.datasetId).slice(0, 240);
      if (args.integrationId) block.integrationId = String(args.integrationId);
      if (args.table) block.table = String(args.table);
      const stamped = stampDataset(block);
      Object.assign(block, stamped);
      list.push(block);
    }
    const saved = await mutate(store, command, row, next);
    if (saved.conflict) return saved.conflict;
    const persisted = findBlock(saved.document, block.id, tabId)?.block || block;
    const rowCount = recordsOf(persisted).length;
    if (args.datasetId && rowCount === 0) {
      return errorResult(
        command,
        "The sheet was saved but has no rows from the bound dataset. Use a datasetId from research.rank_markets or data.integration_query with rows.",
        "SHEET_EMPTY",
        { status: "no_data", data: { datasetId: args.datasetId, rowCount } },
      );
    }
    const chartIds = chartBlocks.map((chart) => chart.id);
    const base = ok(
      command,
      saved,
      `Created sheet ${block.title} with ${rowCount} row${rowCount === 1 ? "" : "s"}${chartIds.length ? ` and ${chartIds.length} native chart${chartIds.length === 1 ? "" : "s"}` : ""}.`,
      {
        sheetId: block.id,
        tabId,
        datasetId: persisted.datasetId || "",
        rowCount,
        chartIds,
        presentation: persisted.presentation || "",
        table: persisted.table || "",
        integrationId: persisted.integrationId || "",
        dataset: persisted.dataset || null,
      },
      {
        refs: [
          { kind: "block", projectId: row.projectId, tabId, blockId: block.id, blockType: "sheet", revision: saved.revision },
          ...chartIds.map((chartId) => ({ kind: "block", projectId: row.projectId, tabId, blockId: chartId, blockType: "chart", revision: saved.revision })),
        ],
        counts: { rows: rowCount, returned: rowCount },
      },
    );
    return attachWorkspaceClientSync(command, saved, base, {
      tabId,
      blockIds: [block.id, ...chartIds],
      activeTabId: tabId,
    });
  }

  const found = findSheet(next, args.sheetId || command.target?.blockId, args.tabId);
  if (!found) return errorResult(command, "Sheet not found.", "SHEET_NOT_FOUND");
  const sheet = found.block;

  if (command.capabilityId === "sheets.read") {
    return ok(command, row, `Read sheet ${sheet.title}.`, {
      sheetId: sheet.id,
      tabId: found.tabId,
      columns: sheet.columns,
      records: recordsOf(sheet),
      rowCount: Math.max(recordsOf(sheet).length, Number(sheet.rowCount) || 0),
      datasetId: sheet.datasetId || "",
      query: sheet.query || null,
      enrichment: sheet.enrichment || null,
      provenance: sheet.provenance || null,
      formulaModes: sheet.formulaModes || null,
    }, { counts: { rows: recordsOf(sheet).length, returned: recordsOf(sheet).length } });
  }

  if (command.capabilityId === "sheets.mutate") {
    if (args.title) sheet.title = safePlainText(args.title, 200);
    if (args.renameColumn?.columnId && args.renameColumn?.title) {
      const index = columnIndex(sheet, args.renameColumn.columnId);
      if (index < 0) return errorResult(command, "Column id was not found.", "COLUMN_NOT_FOUND");
      sheet.columns[index] = { ...sheet.columns[index], title: safePlainText(args.renameColumn.title, 120) };
    }
    if (args.addColumn?.id && args.addColumn?.title) {
      sheet.columns = [...(sheet.columns || []), {
        id: safePlainText(args.addColumn.id, 80),
        title: safePlainText(args.addColumn.title, 120),
        width: 120,
        type: args.addColumn.type === "number" ? "number" : "text",
      }];
    }
    if (args.cell) {
      const col = Number.isInteger(args.cell.col) ? args.cell.col : columnIndex(sheet, args.cell.columnId);
      const recs = recordsOf(sheet);
      const rowIndex = Number(args.cell.row);
      if (col < 0 || !Number.isInteger(rowIndex) || rowIndex < 0) return errorResult(command, "Cell needs a column id and row.", "ARGS");
      while (recs.length <= rowIndex) recs.push({});
      const columnId = sheet.columns[col]?.id;
      recs[rowIndex][columnId] = args.cell.value;
      writeRecords(sheet, recs);
      const recomputed = recomputeFunctionColumn(sheet);
      if (recomputed !== sheet) {
        sheet.columns = recomputed.columns;
        writeRecords(sheet, recomputed.records);
      }
    }
    const saved = await mutate(store, command, row, next);
    if (saved.conflict) return saved.conflict;
    return ok(command, saved, `Updated sheet ${sheet.title}.`, { sheetId: sheet.id });
  }

  if (command.capabilityId === "sheets.sort") {
    const columnId = String(args.columnId || "");
    if (columnIndex(sheet, columnId) < 0) return errorResult(command, "Sort needs an exact column id.", "COLUMN_NOT_FOUND");
    const direction = args.direction === "desc" ? "desc" : "asc";
    const recs = recordsOf(sheet);
    recs.sort((a, b) => {
      const left = a?.[columnId];
      const right = b?.[columnId];
      const ln = Number(left);
      const rn = Number(right);
      const cmp = Number.isFinite(ln) && Number.isFinite(rn) ? ln - rn : String(left ?? "").localeCompare(String(right ?? ""));
      return direction === "desc" ? -cmp : cmp;
    });
    writeRecords(sheet, recs);
    sheet.query = { ...(sheet.query || {}), sortKeys: [{ columnId, direction }] };
    const saved = await mutate(store, command, row, next);
    if (saved.conflict) return saved.conflict;
    return ok(command, saved, `Sorted ${sheet.title} by ${columnId}.`, { sheetId: sheet.id, direction });
  }

  if (command.capabilityId === "sheets.filter") {
    const columnId = String(args.columnId || "");
    if (columnIndex(sheet, columnId) < 0) return errorResult(command, "Filter needs an exact column id.", "COLUMN_NOT_FOUND");
    const recs = recordsOf(sheet);
    const kind = inferRefineColumnKind(columnId, Object.fromEntries((sheet.columns || []).map((column) => [column.id, column.type])), recs);
    const filtered = applyRefineQueryToRows(recs, {
      filters: { and: [{ column: columnId, op: args.op || "eq", kind, value: args.value }] },
    });
    const list = tabBlocks(next, found.tabId);
    const derived = makeSheetBlock({
      title: safePlainText(args.title || `${sheet.title} filter`, 200),
      columns: sheet.columns,
      records: filtered,
    });
    derived.provenance = { kind: "enrichment", operation: "filter", parentSheetId: sheet.id, summary: `Filtered ${columnId}` };
    Object.assign(derived, nextBlockPlacement(list));
    list.push(derived);
    const saved = await mutate(store, command, row, next);
    if (saved.conflict) return saved.conflict;
    return ok(command, saved, `Created filtered sheet ${derived.title} with ${filtered.length} rows.`, {
      sheetId: derived.id,
      sourceSheetId: sheet.id,
      rowCount: filtered.length,
    }, { counts: { rows: filtered.length, returned: filtered.length } });
  }

  if (command.capabilityId === "sheets.bucket") {
    const recs = recordsOf(sheet);
    const bucketed = aggregateBucketRows(recs, {
      bucketColumn: args.bucketColumn,
      bucketOutputColumn: args.bucketOutputColumn || args.bucketColumn,
      bucketMode: args.bucketMode || "category",
      aggregations: args.aggregations || [{ column: args.valueColumn, op: args.op || "sum", as: args.as || "value" }],
    });
    const columns = Object.keys(bucketed[0] || { [args.bucketColumn || "bucket"]: "" }).map((id) => ({
      id,
      title: id,
      width: 120,
      type: id === (args.bucketOutputColumn || args.bucketColumn) ? "text" : "number",
    }));
    const list = tabBlocks(next, found.tabId);
    const derived = makeSheetBlock({
      title: safePlainText(args.title || `${sheet.title} buckets`, 200),
      columns,
      records: bucketed,
    });
    derived.provenance = { kind: "enrichment", operation: "bucket", parentSheetId: sheet.id };
    Object.assign(derived, nextBlockPlacement(list));
    list.push(derived);
    const saved = await mutate(store, command, row, next);
    if (saved.conflict) return saved.conflict;
    return ok(command, saved, `Created bucket sheet ${derived.title}.`, { sheetId: derived.id, rowCount: bucketed.length });
  }

  if (command.capabilityId === "sheets.derive") {
    const formula = String(args.formula || "").trim();
    const columnId = String(args.columnId || "derived");
    if (!formula) return errorResult(command, "Derive needs a formula.", "ARGS");
    const placement = args.placement === "column" || args.placement === "tab" ? args.placement : "sheet";
    const recs = recordsOf(sheet);
    const applied = applyFunctionColumn({
      columns: sheet.columns,
      rows: recs,
      formula,
      columnId,
      title: args.title || columnId,
      sheets: [{ id: sheet.id, title: sheet.title, columns: sheet.columns, rows: recs }],
      sheetId: sheet.id,
    });
    if (applied.error) return errorResult(command, applied.error, "FORMULA_ERROR");
    const enrichment = {
      operation: "function",
      detail: {
        formula,
        columnId,
        placement,
        recalc: FORMULA_RECALC_SNAPSHOT,
        parentSheetId: sheet.id,
      },
    };
    let targetTabId = found.tabId;
    if (placement === "tab") {
      if (next.tabs.length >= 30) return errorResult(command, "This project already has the maximum number of tabs.", "TAB_LIMIT");
      targetTabId = newWorkspaceId("tab");
      next.tabs.push({ id: targetTabId, name: safePlainText(args.tabName || `${sheet.title} analysis`, 80), blank: true });
      next.blocks[targetTabId] = [];
    }
    let target = sheet;
    if (placement === "column") {
      sheet.columns = applied.columns;
      writeRecords(sheet, applied.rows);
      sheet.enrichment = enrichment;
      sheet.provenance = {
        kind: "enrichment",
        operation: "function",
        parentSheetId: sheet.id,
        detail: enrichment.detail,
      };
    } else {
      const list = tabBlocks(next, targetTabId);
      target = makeSheetBlock({
        title: safePlainText(args.sheetTitle || `${sheet.title} derived`, 200),
        columns: applied.columns,
        records: applied.rows,
      });
      target.enrichment = enrichment;
      target.provenance = {
        kind: "enrichment",
        operation: "function",
        parentSheetId: sheet.id,
        detail: enrichment.detail,
      };
      if (sheet.datasetId) target.datasetId = sheet.datasetId;
      Object.assign(target, nextBlockPlacement(list));
      list.push(target);
    }
    const saved = await mutate(store, command, row, next);
    if (saved.conflict) return saved.conflict;
    const persisted = findSheet(saved.document, target.id, targetTabId)?.block;
    return ok(command, saved, `Saved function column ${columnId} with formula ${formula}. Values are a snapshot until a source cell on this sheet changes.`, {
      sheetId: target.id,
      sourceSheetId: sheet.id,
      columnId,
      formula: persisted?.enrichment?.detail?.formula || formula,
      placement,
      recalc: FORMULA_RECALC_SNAPSHOT,
      values: applied.values,
      references: applied.references,
      tabId: targetTabId,
    });
  }

  if (command.capabilityId === "sheets.formula") {
    const formulaRaw = String(args.formula ?? "").trim();
    if (!formulaRaw) return errorResult(command, "formula is required.", "ARGS");
    const formula = formulaRaw.startsWith("=") ? formulaRaw : `=${formulaRaw}`;
    if (formulaHasWhereSugar(formula)) {
      return errorResult(command, "WHERE sugar stays on the column formula path. Use SUMIF or FILTER-style formulas.", "FORMULA_UNSUPPORTED");
    }
    const col = Number.isInteger(args.col) ? args.col : columnIndex(sheet, args.columnId);
    const rowIndex = Number(args.row);
    if (col < 0 || !Number.isInteger(rowIndex) || rowIndex < 0) return errorResult(command, "Formula needs column and row.", "ARGS");
    const recs = recordsOf(sheet);
    while (recs.length <= rowIndex) recs.push({});
    recs[rowIndex][sheet.columns[col].id] = formula;
    writeRecords(sheet, recs);
    const evaluated = evaluateCellFormula(formula, {
      columns: sheet.columns,
      rows: recs,
      sheets: [{ id: sheet.id, title: sheet.title, columns: sheet.columns, rows: recs }],
      sheetId: sheet.id,
    });
    if (evaluated.error) {
      return errorResult(command, evaluated.error, "FORMULA_ERROR", { data: { formula, error: evaluated.error } });
    }
    const saved = await mutate(store, command, row, next);
    if (saved.conflict) return saved.conflict;
    return ok(command, saved, `Set formula on ${sheet.title}.`, {
      sheetId: sheet.id,
      col,
      row: rowIndex,
      formula,
      value: evaluated.value,
    });
  }

  return errorResult(command, `Unsupported sheets capability ${command.capabilityId}`, "UNSUPPORTED");
}

function boundSheetForChart(document, chart, args) {
  const tabId = args.tabId || chart?.chartData?.selected?.tabId;
  const sheetId = args.sheetId || chart?.sourceSheetId || chart?.chartData?.selected?.id;
  let found = sheetId ? findSheet(document, sheetId, tabId) : null;
  if (!found && args.datasetId) {
    const byDataset = findSheetByDatasetId(document, args.datasetId, tabId);
    if (byDataset?.ambiguous) {
      const error = new Error("More than one sheet uses that dataset id. Send the sheet id.");
      error.code = "SHEET_AMBIGUOUS";
      throw error;
    }
    found = byDataset;
  }
  if (!found) return null;
  const table = (document.tables || []).find((item) => item.id === found.block.id) || null;
  const summary = {
    ...sheetAsChartSource(found.block, found.tabId, table),
    datasetId: found.block.datasetId || "",
  };
  return { found, summary };
}

async function handleCharts(store, command) {
  const gate = await requireProject(store, command);
  if (gate.error) return gate.error;
  const { row } = gate;
  const args = command.args || {};
  const next = cloneDocument(row.document);
  const tabId = resolveTabId(next, args);

  if (command.capabilityId === "charts.create") {
    let bound;
    try {
      bound = boundSheetForChart(next, null, args);
    } catch (error) {
      return errorResult(command, error.message, error.code || "CHART_PATCH_INVALID");
    }
    if (!bound) return errorResult(command, "Create a chart from a real sheet. No source sheet was found.", "CHART_NO_DATA", { status: "no_data" });
    if (!sheetHasRealRows(bound.found.block) || !(bound.summary.rows || []).length) {
      return errorResult(command, "The selected sheet has no rows. Real charts do not fall back to sample data.", "CHART_NO_DATA", { status: "no_data" });
    }
    const sourceSheet = bound.found.block;
    if (!args.type && isMarketCardSheet(sourceSheet)) {
      return ok(command, row, `${sourceSheet.title} is a native market-summary card. No extra chart is required.`, {
        sheetId: sourceSheet.id,
        presentation: "market-card",
        chartId: "",
        sample: false,
        datasetId: sourceSheet.datasetId || "",
      });
    }
    const native = !args.type ? editorChartFromNativeSheet(sourceSheet, args) : null;
    let design;
    try {
      if (native?.design && !args.style) {
        design = {
          ...native.design,
          options: {
            ...(native.design.options || {}),
            title: safePlainText(args.title || native.spec.title || sourceSheet.title || "Chart", 200),
          },
        };
      } else {
        const fallbackType = args.type || chartDesignForSheet(sourceSheet).type || "bar";
        design = defaultDesignForSheet(fallbackType, args.style, bound.summary, args.title || bound.found.block.title);
      }
    } catch (error) {
      return errorResult(command, error.message, error.code || "CHART_PATCH_INVALID", { followUp: error.followUp, data: error.data });
    }
    const list = tabBlocks(next, tabId);
    const nativeView = native?.spec?.chartView || "";
    const block = {
      id: nativeView ? `chart-${sourceSheet.id}-${nativeView}` : newWorkspaceId("chart"),
      type: "chart",
      source: nativeView ? "sheet-chart" : CHART_CREATION_SOURCE,
      sourceSheetId: bound.found.block.id,
      ...(bound.found.block.datasetId ? { datasetId: bound.found.block.datasetId } : {}),
      ...(nativeView ? { chartView: nativeView } : {}),
      title: safePlainText(args.title || native?.spec?.title || bound.found.block.title || "Chart", 200),
      body: "",
      ...nextBlockPlacement(list),
      w: Number(args.width) > 0 ? Number(args.width) : native?.spec?.w || 540,
      h: Number(args.height) > 0 ? Number(args.height) : native?.spec?.h || 360,
      chartDesign: design,
      chartData: {
        projects: [],
        selected: { kind: "sheet", id: bound.found.block.id, tabId: bound.found.tabId },
        picked: [{ kind: "sheet", id: bound.found.block.id, tabId: bound.found.tabId }],
        columns: (bound.summary.columns || []).map((_, index) => index),
        rows: [],
      },
    };
    if (list.some((item) => item.id === block.id)) {
      block.id = newWorkspaceId("chart");
    }
    list.push(block);
    const saved = await mutate(store, command, row, next);
    if (saved.conflict) return saved.conflict;
    const persisted = findBlock(saved.document, block.id);
    if (!persisted?.block?.chartDesign) {
      return errorResult(command, "Chart design did not persist on the canonical document.", "CHART_PERSIST");
    }
    const base = ok(command, saved, `Created a ${design.type} chart from ${bound.found.block.title}.`, {
      chartId: block.id,
      chartDesign: persisted.block.chartDesign,
      sample: false,
      datasetId: bound.found.block.datasetId || "",
    }, { refs: [{ kind: "block", projectId: row.projectId, tabId, blockId: block.id, blockType: "chart", revision: saved.revision }] });
    return attachWorkspaceClientSync(command, saved, base, {
      tabId,
      blockIds: [block.id],
      activeTabId: tabId,
    });
  }

  const chartsOnTab = tabBlocks(next, tabId).filter((block) => block.type === "chart");
  const resolvedChart = resolveChartTarget({
    args: { ...args, chartId: args.chartId || command.target?.blockId },
    context: command.clientContext,
    charts: chartsOnTab,
  });
  if (!resolvedChart.ok && command.capabilityId !== "charts.create") {
    return errorResult(command, resolvedChart.explanation, "CHART_REQUIRED", { status: "needs_clarification" });
  }
  const found = findBlock(next, resolvedChart.chartId || args.chartId || command.target?.blockId, args.tabId || command.clientContext?.tabId);
  if (!found || found.block.type !== "chart") return errorResult(command, "Chart not found.", "CHART_NOT_FOUND");
  const chart = found.block;
  if (!chart.chartDesign && chart.sourceSheetId) {
    const bound = boundSheetForChart(next, chart, args);
    if (bound?.found?.block) chart.chartDesign = chartDesignForSheet(bound.found.block, chart.chartView);
  }
  const previousOptions = { ...(chart.chartDesign?.options || {}) };
  const previousMapping = { ...(chart.chartDesign?.mapping || {}) };

  if (command.capabilityId === "charts.read") {
    const resolved = readResolvedChart(chart.chartDesign);
    return ok(command, row, `Read chart ${chart.title}.`, {
      chartId: chart.id,
      chartDesign: chart.chartDesign || null,
      resolved,
      chartData: chart.chartData || null,
      sourceSheetId: chart.sourceSheetId || "",
      w: chart.w,
      h: chart.h,
      sample: false,
    });
  }

  const patchChart = (apply) => {
    try {
      const result = apply();
      chart.chartDesign = result.design;
      if (result.design.options?.title) chart.title = result.design.options.title;
      return result;
    } catch (error) {
      return { error };
    }
  };

  if (["charts.update_config", "charts.update_style"].includes(command.capabilityId)) {
    if (command.capabilityId === "charts.update_style" && args.style && !args.field && !args.fields) {
      const result = patchChart(() => changeChartStyle(chart.chartDesign, args.style));
      if (result.error) return errorResult(command, result.error.message, result.error.code);
    } else {
      const spoken = expandChartSpeechArgs({ args, design: chart.chartDesign });
      const patches = typedPatches(spoken);
      if (!patches.length) return errorResult(command, "Send typed field patches such as { field, value }.", "TYPED_PATCH_REQUIRED");
      const bound = boundSheetForChart(next, chart, args);
      const result = patchChart(() => {
        let design = chart.chartDesign;
        const remaining = [];
        for (const patch of patches) {
          if (patch.field === "annotations") {
            const applied = applyChartAnnotationPatch(design, patch.value, bound?.summary);
            design = applied.design;
          } else if (patch.field === "overlays") {
            const applied = applyChartOverlayPatch(design, patch.value, bound?.summary);
            design = applied.design;
          } else {
            remaining.push(patch);
          }
        }
        if (remaining.length) return applyChartOptionPatch(design, remaining);
        return { design, changed: patches.map((patch) => patch.field) };
      });
      if (result.error) return errorResult(command, result.error.message, result.error.code, { followUp: result.error.followUp });
    }
  } else if (command.capabilityId === "charts.update_text") {
    const spoken = expandChartSpeechArgs({ args, design: chart.chartDesign });
    if (spoken.citation) {
      const cited = patchChart(() => applyChartCitationPatch(chart.chartDesign, spoken.citation));
      if (cited.error) return errorResult(command, cited.error.message, cited.error.code);
    } else {
      const result = patchChart(() => applyChartTextPatch(chart.chartDesign, spoken));
      if (result.error) return errorResult(command, result.error.message, result.error.code);
    }
  } else if (command.capabilityId === "charts.update_mapping") {
    const spoken = expandChartSpeechArgs({ args, design: chart.chartDesign });
    const colorPatches = colorOptionPatchesFromMappingArgs(chart.chartDesign, spoken);
    if (colorPatches) {
      const result = patchChart(() => applyChartOptionPatch(chart.chartDesign, colorPatches));
      if (result.error) return errorResult(command, result.error.message, result.error.code, { followUp: result.error.followUp });
    } else {
      const bound = boundSheetForChart(next, chart, args);
      if (!bound) return errorResult(command, "Chart mapping needs the bound sheet.", "CHART_NO_DATA", { status: "no_data" });
      const result = patchChart(() => {
        const mapped = applyChartMappingPatch(chart.chartDesign, spoken, bound.summary);
        const rebound = rebindChartAnnotationsAfterMapping(mapped.design, bound.summary);
        chart.annotationBinding = rebound;
        return { design: rebound.design, changed: mapped.changed };
      });
      if (result.error) {
        return errorResult(command, result.error.message, result.error.code, {
          status: result.error.status,
          followUp: result.error.followUp,
          data: result.error.data,
        });
      }
    }
  } else if (command.capabilityId === "charts.change_type") {
    const result = patchChart(() => changeChartType(chart.chartDesign, args.type, args.style));
    if (result.error) return errorResult(command, result.error.message, result.error.code);
  } else if (command.capabilityId === "charts.resize") {
    if (args.width != null) chart.w = Math.max(120, Number(args.width) || chart.w);
    if (args.height != null) chart.h = Math.max(72, Number(args.height) || chart.h);
    if (args.chartHeight != null && chart.chartDesign) {
      const result = patchChart(() => applyChartOptionPatch(chart.chartDesign, [{ field: "height", value: args.chartHeight }]));
      if (result.error) return errorResult(command, result.error.message, result.error.code);
    }
  } else if (command.capabilityId === "charts.move") {
    if (args.x != null) chart.x = Number(args.x);
    if (args.y != null) chart.y = Number(args.y);
  }

  if (
    command.clientContext?.dirty &&
    command.clientContext.revision != null &&
    Number(command.clientContext.revision) !== Number(row.revision)
  ) {
    return errorResult(
      command,
      "The chart editor has unsaved changes on a different revision. Save or reload before applying this command.",
      "REVISION_CONFLICT",
      { revision: row.revision, followUp: "Save the open chart, then retry the same patch." },
    );
  }
  const saved = await mutate(store, command, row, next);
  if (saved.conflict) return saved.conflict;
  const persisted = findBlock(saved.document, chart.id);
  const nextDesign = persisted?.block?.chartDesign || chart.chartDesign;
  const changedOptions = Object.keys({ ...previousOptions, ...(nextDesign?.options || {}) }).filter(
    (key) => JSON.stringify(previousOptions[key]) !== JSON.stringify(nextDesign?.options?.[key]),
  );
  const payload = {
    chartId: chart.id,
    chartDesign: nextDesign,
    changedOptions,
    mappingChanged: JSON.stringify(previousMapping) !== JSON.stringify(nextDesign?.mapping || {}),
    w: persisted?.block?.w,
    h: persisted?.block?.h,
    x: persisted?.block?.x,
    y: persisted?.block?.y,
  };
  const clientId = command.actor?.clientId;
  if (clientId && command.actor?.userId) {
    const delivered = await deliverClientIntent(
      {
        userId: command.actor.userId,
        clientId,
        kind: "chart.patch",
        target: { projectId: row.projectId, tabId: found.tabId, chartId: chart.id },
        expectedRevision: saved.revision,
        payload,
      },
      { requireLive: true, timeoutMs: 2500 },
    );
    payload.clientApplied = Boolean(delivered.ok);
    payload.clientReadback = delivered.readback || null;
    if (!delivered.ok) {
      return ok(command, saved, chartUpdateExplanation(chart, " on the saved project. The open editor did not confirm the change."), payload, {
        status: "partial",
        followUp: "Keep the chart editor open so the visible chart can apply the same patch.",
      });
    }
  }
  return ok(command, saved, chartUpdateExplanation(chart, "."), payload);
}

function chartUpdateExplanation(chart, suffix) {
  const unmatched = chart?.annotationBinding?.unmatched || [];
  const rebound = chart?.annotationBinding?.rebound || [];
  let text = `Updated chart ${chart.id}${suffix}`;
  if (rebound.length) {
    text += ` Rebound ${rebound.map((item) => item.label || item.seriesId).join(", ")} to the plotted series.`;
  }
  if (unmatched.length) {
    text += ` These annotations no longer match a plotted series: ${unmatched.map((item) => `${item.label || "annotation"} at ${item.x || "an unknown time"}`).join(", ")}.`;
  }
  return text;
}

async function handleText(store, command) {
  const gate = await requireProject(store, command);
  if (gate.error) return gate.error;
  const { row } = gate;
  const args = command.args || {};
  const next = cloneDocument(row.document);
  const tabId = resolveTabId(next, args);

  if (command.capabilityId === "text.create") {
    const list = tabBlocks(next, tabId);
    const variant = textVariantOf(args.textVariant);
    const block = {
      id: newWorkspaceId("text"),
      type: "text",
      title: safePlainText(args.title || "", 200),
      body: safePlainText(args.body || args.text || "", 4000),
      textVariant: variant,
      textTheme: sanitizeTextTheme(
        args.textTheme || args.format || (variant === "heading" ? { fontSize: "lg", bold: true } : { fontSize: "sm" }),
        variant,
      ),
      ...textBlockPlacement(list, `${args.title || ""}\n${args.body || args.text || ""}`),
    };
    if (variant === "heading") block.h = Math.max(block.h, 72);
    list.push(block);
    const saved = await mutate(store, command, row, next);
    if (saved.conflict) return saved.conflict;
    const persisted = findBlock(saved.document, block.id)?.block;
    const base = ok(command, saved, "Created a text block.", {
      blockId: block.id,
      body: persisted?.body || block.body,
      textVariant: persisted?.textVariant || block.textVariant,
      textTheme: persisted?.textTheme || block.textTheme,
    });
    return attachWorkspaceClientSync(command, saved, base, {
      tabId,
      blockIds: [block.id],
      activeTabId: tabId,
    });
  }

  const found = findBlock(next, args.blockId || command.target?.blockId, args.tabId);
  if (!found || found.block.type !== "text") return errorResult(command, "Text block not found.", "TEXT_NOT_FOUND");

  if (command.capabilityId === "text.update") {
    if (args.title != null) found.block.title = safePlainText(args.title, 200);
    if (args.body != null || args.text != null) found.block.body = safePlainText(args.body ?? args.text, 4000);
    if (args.href) {
      const href = safeLinkHref(args.href);
      if (!href) return errorResult(command, "Links must be http(s) or a local path.", "UNSAFE_LINK");
      found.block.body = `${found.block.body} ${href}`.trim();
    }
    const saved = await mutate(store, command, row, next);
    if (saved.conflict) return saved.conflict;
    return ok(command, saved, "Updated the text block.", { blockId: found.block.id, body: found.block.body });
  }

  if (command.capabilityId === "text.style") {
    const partial = args.textTheme || args.format || Object.fromEntries(
      Object.entries(args).filter(([key]) => TEXT_THEME_KEYS.includes(key) || key === "textVariant"),
    );
    const problem = textThemePatchProblem(partial);
    if (problem) return errorResult(command, problem, "TEXT_STYLE_INVALID");
    if (partial.textVariant) found.block.textVariant = textVariantOf(partial.textVariant);
    found.block.textVariant = textVariantOf(found.block.textVariant);
    found.block.textTheme = mergeTextTheme(found.block.textTheme, partial, found.block.textVariant);
    const saved = await mutate(store, command, row, next);
    if (saved.conflict) return saved.conflict;
    const persisted = findBlock(saved.document, found.block.id)?.block;
    return ok(command, saved, "Updated the text block format.", {
      blockId: found.block.id,
      textVariant: persisted?.textVariant,
      textTheme: persisted?.textTheme,
    });
  }
  return errorResult(command, `Unsupported text capability ${command.capabilityId}`, "UNSUPPORTED");
}

async function handleBlocks(store, command) {
  const gate = await requireProject(store, command);
  if (gate.error) return gate.error;
  const { row } = gate;
  const args = command.args || {};
  const next = cloneDocument(row.document);
  const found = findBlock(next, args.blockId || command.target?.blockId, args.tabId);
  if (!found) return errorResult(command, "Block not found.", "BLOCK_NOT_FOUND");

  if (command.capabilityId === "blocks.move") {
    if (args.x != null) found.block.x = Number(args.x);
    if (args.y != null) found.block.y = Number(args.y);
    if (args.tabId && args.toTabId && args.toTabId !== found.tabId) {
      tabBlocks(next, found.tabId).splice(found.index, 1);
      tabBlocks(next, args.toTabId).push(found.block);
    }
  } else if (command.capabilityId === "blocks.resize") {
    if (args.w != null || args.width != null) found.block.w = Math.max(120, Number(args.w ?? args.width));
    if (args.h != null || args.height != null) found.block.h = Math.max(72, Number(args.h ?? args.height));
  } else if (command.capabilityId === "blocks.copy") {
    const copy = cloneDocument({ blocks: { t: [found.block] } }).blocks.t[0];
    copy.id = newWorkspaceId(found.block.type || "block");
    copy.x = (found.block.x || 0) + 24;
    copy.y = (found.block.y || 0) + 24;
    tabBlocks(next, args.toTabId || found.tabId).push(copy);
  } else if (command.capabilityId === "blocks.delete") {
    tabBlocks(next, found.tabId).splice(found.index, 1);
  }

  const saved = await mutate(store, command, row, next);
  if (saved.conflict) return saved.conflict;
  return ok(command, saved, `Applied ${command.capabilityId} to ${found.block.id}.`, { blockId: found.block.id });
}

async function handlePublish(store, command) {
  if (command.capabilityId === "publish.configure_domain") {
    return errorResult(
      command,
      "Custom domain hosting is not implemented on this product. Publishing still uses the Lychee handle and slug.",
      "DOMAIN_UNAVAILABLE",
      { status: "unavailable" },
    );
  }
  const gate = await requireProject(store, command);
  if (gate.error) return gate.error;
  const { row } = gate;
  const existing = await store.getPublication(row.projectId);
  const project = { ...row.document, projectId: row.projectId };

  if (command.capabilityId === "publish.preview") {
    const preview = previewPublication({ project, existing, args: command.args || {}, handle: command.args?.handle || "fixture" });
    if (preview.error) return errorResult(command, preview.error, preview.code);
    return ok(command, row, "Previewed the canonical publication settings.", preview);
  }
  if (command.capabilityId === "publish.publish") {
    const built = applyCanonicalPublish({ project, existing, args: command.args || {}, handle: command.args?.handle || "fixture" });
    if (built.error) return errorResult(command, built.error, built.code);
    const saved = await store.setPublication(row.projectId, built.set);
    return ok(command, row, "Published with canonical settings. Existing password fields were preserved unless the command changed them.", {
      publication: publicPublicationView(saved, existing),
    });
  }
  if (command.capabilityId === "publish.unpublish") {
    const next = unpublishPublication(existing);
    if (!next) return errorResult(command, "This project is not published.", "NOT_PUBLISHED");
    await store.setPublication(row.projectId, next);
    return ok(command, row, "Unpublished the project.", { publication: publicPublicationView(next, existing) });
  }
  return errorResult(command, `Unsupported publish capability ${command.capabilityId}`, "UNSUPPORTED");
}

async function handleExports(store, command) {
  const gate = await requireProject(store, command);
  if (gate.error) return gate.error;
  const { row } = gate;
  const args = command.args || {};

  if (command.capabilityId === "exports.download") {
    const record = await store.getExport(args.exportId);
    if (!record || record.userId !== command.actor.userId) {
      return errorResult(command, "Export not found for this user.", "EXPORT_NOT_FOUND", { status: "permission_required" });
    }
    return ok(command, row, "Returned the prepared export payload. No new file was created.", record);
  }

  const found = findBlock(row.document, args.blockId || args.sheetId || args.chartId || command.target?.blockId, args.tabId);
  if (!found) return errorResult(command, "Export target not found.", "BLOCK_NOT_FOUND");

  if (found.block.type === "sheet") {
    const format = SHEET_EXPORT_FORMATS.includes(args.format) ? args.format : "csv";
    const payload = sheetExportPayload(found.block, format);
    const clientCommand = clientExportCommand({
      projectId: row.projectId,
      blockId: found.block.id,
      format,
      kind: "sheet",
    });
    if (command.capabilityId === "exports.preview") {
      return ok(command, row, `Previewed ${payload.rowCount} sheet rows for ${format} export.`, {
        format,
        rowCount: payload.rowCount,
        headers: payload.headers,
        sample: false,
        fileCreated: false,
      }, { counts: { rows: payload.rowCount, returned: Math.min(payload.rowCount, 20) } });
    }
    if (BROWSER_SHEET_FORMATS.includes(format)) {
      return ok(
        command,
        row,
        `The ${format} sheet export is produced in the browser by blockExport.exportSheet. No file was created.`,
        { format, rowCount: payload.rowCount, fileCreated: false, clientCommand },
        { status: "partial", followUp: "Run the returned client command in the browser export path." },
      );
    }
    const record = await store.saveExport(createExportRecord({
      actor: command.actor,
      projectId: row.projectId,
      blockId: found.block.id,
      payload,
    }));
    return ok(
      command,
      row,
      `Prepared a ${format} export of ${payload.rowCount} rows from the saved sheet. No file was written.`,
      {
        exportId: record.exportId,
        rowCount: payload.rowCount,
        format,
        fileCreated: false,
        payload,
        clientCommand,
      },
    );
  }

  if (found.block.type === "chart") {
    const format = CHART_EXPORT_FORMATS.includes(args.format) ? args.format : "png";
    const width = args.width || (args.preset === "x-portrait" ? 1080 : found.block.w);
    const height = args.height || (args.preset === "x-portrait" ? 1350 : found.block.h);
    const descriptor = chartExportDescriptor(found.block, { format, width, height });
    if (!descriptor.chartDesign) {
      return errorResult(command, "This chart has no saved design to export.", "CHART_NO_DESIGN");
    }
    const clientCommand = clientExportCommand({
      projectId: row.projectId,
      blockId: found.block.id,
      format,
      width,
      height,
      kind: "chart",
    });
    if (command.capabilityId === "exports.preview") {
      return ok(command, row, `Previewed a ${width}x${height} ${format} chart export from the current design. The file is produced in the browser.`, {
        ...descriptor,
        clientCommand,
      });
    }
    if (BROWSER_CHART_FORMATS.includes(format)) {
      return ok(
        command,
        row,
        `The ${format} chart export is produced in the browser by ${descriptor.renderer}. No file was created.`,
        { ...descriptor, clientCommand },
        { status: "partial", followUp: "Run the returned client command in the browser export path." },
      );
    }
  }

  return errorResult(command, "Only sheets and charts can be exported.", "EXPORT_UNSUPPORTED");
}

export async function executeWorkspaceCommand(input, store) {
  const command = parseJarvisCommand(input);
  const actor = assertServerActor(command.actor);
  command.actor = actor;
  command.clientContext =
    getClientContext(actor.userId, actor.clientId) ||
    input.clientContext ||
    input.workingContext?.clientContext ||
    null;
  if (command.clientContext?.projectId && !command.target?.projectId && !command.args?.projectId) {
    command.target = { ...(command.target || {}), kind: command.target?.kind || "workspace", projectId: command.clientContext.projectId };
  }

  const replay = await store.readIdempotency(actor, command.idempotencyKey);
  if (replay) return replay;

  if (!WORKSPACE_CAPABILITY_IDS.includes(command.capabilityId) && command.capabilityId !== "workspace.undo") {
    return errorResult(command, `Capability ${command.capabilityId} is not a workspace adapter.`, "UNSUPPORTED");
  }

  const patchProblem = arbitraryPatchProblem(command.args);
  if (patchProblem) return errorResult(command, patchProblem, "ARBITRARY_PATCH");

  if (CONFIRM_IDS.has(command.capabilityId) && !command.confirmationToken) {
    return workspaceResult({
      status: "needs_confirmation",
      capabilityId: command.capabilityId,
      operationId: command.commandId,
      explanation: "This action needs an explicit confirmation token bound to the same arguments.",
      errorCode: "NEEDS_CONFIRMATION",
    });
  }

  let result;
  const family = command.capabilityId.split(".")[0];
  if (family === "workspace") result = await handleWorkspace(store, command);
  else if (family === "tabs") result = await handleTabs(store, command);
  else if (family === "layout") result = await handleLayout(store, command);
  else if (family === "sheets") result = await handleSheets(store, command);
  else if (family === "charts") result = await handleCharts(store, command);
  else if (family === "text") result = await handleText(store, command);
  else if (family === "chart_dashboard") result = await handleChartDashboardText(store, command);
  else if (family === "blocks") result = await handleBlocks(store, command);
  else if (family === "publish") result = await handlePublish(store, command);
  else if (family === "exports") result = await handleExports(store, command);
  else result = errorResult(command, `No workspace handler for ${command.capabilityId}`, "UNSUPPORTED");

  if (
    (result.status === "success" || result.status === "partial") &&
    workspaceMutationWarrantsClientSync(command.capabilityId) &&
    result.data?.clientApplied == null
  ) {
    const savedRow = result.revision != null ? { projectId: projectIdOf(command), revision: result.revision, document: (await store.get(projectIdOf(command)))?.document } : null;
    if (savedRow?.document) {
      const data = result.data || {};
      const blockIds = [data.sheetId, data.chartId, data.blockId, ...(data.chartIds || [])].filter(Boolean);
      const removeBlockIds = command.capabilityId === "blocks.delete" && data.blockId ? [data.blockId] : [];
      result = await attachWorkspaceClientSync(command, savedRow, result, {
        tabId: data.tabId || data.tab?.id || command.args?.tabId,
        blockIds: command.capabilityId === "blocks.delete" ? [] : blockIds,
        removeBlockIds,
        activeTabId: data.tab?.id || savedRow.document.active_tab_id,
        tabs: command.capabilityId.startsWith("tabs.") ? savedRow.document.tabs : undefined,
      });
    }
  }
  if (result.status === "success" || result.status === "partial" || result.status === "unavailable" || result.status === "no_data") {
    await store.rememberIdempotency(actor, command.idempotencyKey, result);
  }
  void READ_IDS;
  void SERVER_SHEET_FORMATS;
  return result;
}
