/**
 * MCP / agent formula primitives — same Node Formualizer path as sheetFormulaRuntime.
 * Persist formula text in workspace JSON; Glide stays a dumb view.
 */

import {
  createSheetFormulaRuntime,
  formulaHasWhereSugar,
  getCellFormulaRecalcMode,
  isSheetFormulaRuntimeEnabled,
  listFormulaCells,
  normalizeFormulaRecalcMode,
  setCellFormulaRecalcMode,
  SHEET_FORMULA_RUNTIME_FLAG,
  sheetsFromDashboard,
} from "@/lib/sheetFormulaRuntime/index.js";
const SCRATCH_SHEET_ID = "__mcp_eval__";
const SCRATCH_SHEET_TITLE = "__MCP Eval__";
const MAX_LIST_FORMULAS = 500;
const MAX_RANGE_CELLS = 2500;

/** Avoid importing `@/lib/site` (TypeScript) so Node fixture smokes stay loader-light. */
function siteOrigin() {
  const raw = String(process.env.NEXT_PUBLIC_SITE_URL || "https://lycheedata.com").trim();
  try {
    const url = new URL(raw);
    if (url.hostname.startsWith("www.")) url.hostname = url.hostname.slice(4);
    url.protocol = "https:";
    return url.origin;
  } catch {
    return "https://lycheedata.com";
  }
}

function dashboardPathForProject(id) {
  return id ? `/dashboard?workspace=${encodeURIComponent(String(id))}` : "/dashboard";
}

function absoluteDashboardUrl(projectId) {
  return `${siteOrigin()}${dashboardPathForProject(projectId)}`;
}

/**
 * Flag gate for MCP formula tools. Tests pass `{ force: true }`.
 * @param {{ force?: boolean }} [options]
 */
export function assertSheetFormulaMcpEnabled(options = {}) {
  if (options.force === true || isSheetFormulaRuntimeEnabled()) return;
  const err = new Error(
    `Sheet formula MCP tools require ${SHEET_FORMULA_RUNTIME_FLAG}=1 (same Formualizer runtime flag as the dashboard).`,
  );
  err.code = "sheet_formula_disabled";
  throw err;
}

/**
 * @param {Record<string, unknown[]> | null | undefined} blocksByPage
 * @param {string} sheetIdOrTitle
 */
export function findSheetBlock(blocksByPage, sheetIdOrTitle) {
  const key = String(sheetIdOrTitle || "").trim();
  if (!key) return null;
  const pages = blocksByPage && typeof blocksByPage === "object" ? blocksByPage : {};
  const keyLower = key.toLowerCase();
  for (const [tabId, blocks] of Object.entries(pages)) {
    if (!Array.isArray(blocks)) continue;
    for (let index = 0; index < blocks.length; index += 1) {
      const block = blocks[index];
      if (!block || block.type !== "sheet") continue;
      const id = String(block.id || "").trim();
      const title = String(block.title || "").trim();
      if (id === key || title.toLowerCase() === keyLower) {
        return { block, tabId, index };
      }
    }
  }
  return null;
}

function ensureColumnAt(block, col) {
  const columns = Array.isArray(block.columns) ? [...block.columns] : [];
  while (columns.length <= col) {
    const i = columns.length;
    columns.push({
      id: `col-${i}`,
      title: String.fromCharCode(65 + (i % 26)),
      type: "text",
      width: 120,
    });
  }
  block.columns = columns;
  return columns;
}

/**
 * Write formula/value into sparse cells and/or records (JSON source of truth).
 * @param {object} block
 * @param {{ col: number, row: number, value: string }} opts
 */
export function writeSheetCellValue(block, { col, row, value }) {
  const col0 = Number(col);
  const row0 = Number(row);
  if (!Number.isInteger(col0) || col0 < 0 || !Number.isInteger(row0) || row0 < 0) {
    throw new Error("col and row must be 0-based integers");
  }
  const columns = ensureColumnAt(block, col0);
  const columnId = columns[col0].id;
  const text = value == null ? "" : String(value);

  const cells =
    block.cells && typeof block.cells === "object" && !Array.isArray(block.cells)
      ? { ...block.cells }
      : {};
  if (text === "") delete cells[`${col0},${row0}`];
  else cells[`${col0},${row0}`] = text;
  block.cells = cells;

  if (Array.isArray(block.records)) {
    const records = block.records.map((row) => ({ ...(row || {}) }));
    while (records.length <= row0) records.push({});
    if (text === "") delete records[row0][columnId];
    else records[row0][columnId] = text;
    block.records = records;
  }

  return { columnId, cellKey: `${col0},${row0}` };
}

function rawCellAt(block, col, row) {
  const columns = Array.isArray(block?.columns) ? block.columns : [];
  const column = columns[col];
  if (Array.isArray(block?.records) && block.records.length) {
    const record = block.records[row] || {};
    if (column?.id && record[column.id] != null && record[column.id] !== "") {
      return record[column.id];
    }
  }
  const cells = block?.cells && typeof block.cells === "object" ? block.cells : {};
  return cells[`${col},${row}`];
}

function formulaCellMeta(sheet, entry, block, evaluated) {
  const modes = block?.formulaModes;
  return {
    sheet_id: entry.sheetId,
    sheet_title: entry.sheetTitle,
    col: entry.col,
    row: entry.row,
    a1: entry.a1,
    formula: entry.formula,
    recalc_mode: getCellFormulaRecalcMode(modes, entry.col, entry.row),
    value: evaluated?.value ?? null,
    error: evaluated?.error || "",
    where_sugar: formulaHasWhereSugar(entry.formula),
  };
}

/**
 * Pure fixture helpers — no Mongo. Used by MCP handlers and unit smoke tests.
 */
export async function withFormulaRuntime(blocksByPage, fn, options = {}) {
  assertSheetFormulaMcpEnabled(options);
  const tabOrder = Array.isArray(options.tabOrder) ? options.tabOrder : undefined;
  const runtime = await createSheetFormulaRuntime({
    mode: "node",
    force: options.force === true || undefined,
  });
  try {
    await runtime.loadFromBlocks({
      blocksByPage: blocksByPage || {},
      ...(tabOrder ? { tabOrder } : {}),
    });
    return await fn(runtime, {
      sheets: sheetsFromDashboard(blocksByPage, { tabOrder }),
    });
  } finally {
    await runtime.dispose();
  }
}

/**
 * @param {Record<string, unknown[]>} blocksByPage
 * @param {{ sheet_id: string, formula?: string, include_values?: boolean, force?: boolean, tabOrder?: string[] }} args
 */
export async function listSheetFormulasFromBlocks(blocksByPage, args = {}) {
  const sheetId = String(args.sheet_id || "").trim();
  if (!sheetId) throw new Error("sheet_id is required");
  const found = findSheetBlock(blocksByPage, sheetId);
  if (!found) throw new Error(`Sheet not found: ${sheetId}`);

  return withFormulaRuntime(
    blocksByPage,
    async (runtime, { sheets }) => {
      const sheet = sheets.find((s) => s.id === found.block.id);
      if (!sheet) throw new Error(`Sheet not loaded into runtime: ${sheetId}`);
      const cells = listFormulaCells(sheet).slice(0, MAX_LIST_FORMULAS);
      const includeValues = args.include_values !== false;
      const out = [];
      for (const entry of cells) {
        let evaluated = { value: null, error: "" };
        if (includeValues && !formulaHasWhereSugar(entry.formula)) {
          evaluated = await runtime.evaluateCell({
            sheetId: entry.sheetId,
            col: entry.col,
            row: entry.row,
          });
        } else if (formulaHasWhereSugar(entry.formula)) {
          evaluated = {
            value: null,
            error: "WHERE sugar stays on the columnFormula path (not Formualizer yet).",
          };
        }
        out.push(formulaCellMeta(sheet, entry, found.block, evaluated));
      }
      return {
        sheet_id: found.block.id,
        sheet_title: String(found.block.title || sheet.title || ""),
        tab_id: found.tabId,
        formula_count: out.length,
        formulas: out,
        runtime: "sheetFormulaRuntime",
        engine: "formualizer",
        mode: "node",
      };
    },
    args,
  );
}

/**
 * @param {Record<string, unknown[]>} blocksByPage
 * @param {{
 *   sheet_id: string,
 *   col: number,
 *   row: number,
 *   formula: string,
 *   recalc_mode?: string,
 *   force?: boolean,
 *   tabOrder?: string[],
 * }} args
 */
export async function setCellFormulaOnBlocks(blocksByPage, args = {}) {
  const sheetId = String(args.sheet_id || "").trim();
  const formulaRaw = String(args.formula ?? "").trim();
  if (!sheetId) throw new Error("sheet_id is required");
  if (!formulaRaw) throw new Error("formula is required");
  const formula = formulaRaw.startsWith("=") ? formulaRaw : `=${formulaRaw}`;
  if (formulaHasWhereSugar(formula)) {
    throw new Error(
      "WHERE sugar stays on the columnFormula path — use SUMIF/FILTER-style Excel formulas for MCP Formualizer tools.",
    );
  }

  const found = findSheetBlock(blocksByPage, sheetId);
  if (!found) throw new Error(`Sheet not found: ${sheetId}`);

  const col = Number(args.col);
  const row = Number(args.row);
  writeSheetCellValue(found.block, { col, row, value: formula });

  const recalcMode = normalizeFormulaRecalcMode(args.recalc_mode, "live");
  found.block.formulaModes = setCellFormulaRecalcMode(found.block.formulaModes, col, row, recalcMode);

  return withFormulaRuntime(
    blocksByPage,
    async (runtime) => {
      await runtime.setFormula({ sheetId: found.block.id, col, row, formula });
      await runtime.recalc();
      const evaluated = await runtime.evaluateCell({ sheetId: found.block.id, col, row });
      let dependents = [];
      try {
        dependents = await runtime.listDependents({ sheetId: found.block.id, col, row });
      } catch {
        dependents = [];
      }
      return {
        sheet_id: found.block.id,
        sheet_title: String(found.block.title || ""),
        tab_id: found.tabId,
        col,
        row,
        formula,
        recalc_mode: recalcMode,
        value: evaluated.value,
        error: evaluated.error || "",
        dependents,
        persisted: false,
        runtime: "sheetFormulaRuntime",
        engine: "formualizer",
        mode: "node",
        note:
          recalcMode === "live"
            ? "Formula marked live/hot — dependents refresh when source rows change."
            : "Formula marked snapshot/static — value stays until this cell is rewritten.",
      };
    },
    args,
  );
}

/**
 * Ephemeral evaluate against the workbook (no JSON write).
 * @param {Record<string, unknown[]>} blocksByPage
 * @param {{
 *   formula: string,
 *   sheet_id?: string,
 *   col?: number,
 *   row?: number,
 *   force?: boolean,
 *   tabOrder?: string[],
 * }} args
 */
export async function evaluateFormulaAgainstBlocks(blocksByPage, args = {}) {
  const formulaRaw = String(args.formula ?? "").trim();
  if (!formulaRaw) throw new Error("formula is required");
  const formula = formulaRaw.startsWith("=") ? formulaRaw : `=${formulaRaw}`;
  if (formulaHasWhereSugar(formula)) {
    throw new Error(
      "WHERE sugar stays on the columnFormula path — use SUMIF/FILTER-style Excel formulas for MCP Formualizer tools.",
    );
  }

  const pages = { ...(blocksByPage || {}) };
  const preferredSheet = String(args.sheet_id || "").trim();
  let hostSheetId = preferredSheet;
  let hostCol = Number.isInteger(Number(args.col)) ? Number(args.col) : 0;
  let hostRow = Number.isInteger(Number(args.row)) ? Number(args.row) : 0;
  let ephemeral = false;

  if (preferredSheet) {
    const found = findSheetBlock(pages, preferredSheet);
    if (!found) throw new Error(`Sheet not found: ${preferredSheet}`);
    hostSheetId = found.block.id;
  } else {
    // Scratch sheet so cross-sheet refs still resolve against the loaded workbook.
    ephemeral = true;
    hostSheetId = SCRATCH_SHEET_ID;
    hostCol = 0;
    hostRow = 0;
    const tabIds = Object.keys(pages);
    const tabId = tabIds[0] || "research";
    const list = Array.isArray(pages[tabId]) ? [...pages[tabId]] : [];
    list.push({
      id: SCRATCH_SHEET_ID,
      type: "sheet",
      role: "calculation",
      title: SCRATCH_SHEET_TITLE,
      columns: [{ id: "col-0", title: "A", type: "text", width: 120 }],
      cells: {},
    });
    pages[tabId] = list;
  }

  return withFormulaRuntime(
    pages,
    async (runtime) => {
      await runtime.setFormula({ sheetId: hostSheetId, col: hostCol, row: hostRow, formula });
      await runtime.recalc();
      const evaluated = await runtime.evaluateCell({
        sheetId: hostSheetId,
        col: hostCol,
        row: hostRow,
      });
      return {
        formula,
        sheet_id: ephemeral ? null : hostSheetId,
        col: ephemeral ? null : hostCol,
        row: ephemeral ? null : hostRow,
        ephemeral,
        value: evaluated.value,
        error: evaluated.error || "",
        persisted: false,
        runtime: "sheetFormulaRuntime",
        engine: "formualizer",
        mode: "node",
      };
    },
    args,
  );
}

/**
 * @param {Record<string, unknown[]>} blocksByPage
 * @param {{
 *   sheet_id: string,
 *   start_col: number,
 *   start_row: number,
 *   end_col: number,
 *   end_row: number,
 *   include_formulas?: boolean,
 *   force?: boolean,
 *   tabOrder?: string[],
 * }} args
 */
export async function getRangeFromBlocks(blocksByPage, args = {}) {
  const sheetId = String(args.sheet_id || "").trim();
  if (!sheetId) throw new Error("sheet_id is required");
  const found = findSheetBlock(blocksByPage, sheetId);
  if (!found) throw new Error(`Sheet not found: ${sheetId}`);

  const startCol = Number(args.start_col);
  const startRow = Number(args.start_row);
  const endCol = Number(args.end_col);
  const endRow = Number(args.end_row);
  if (
    ![startCol, startRow, endCol, endRow].every((n) => Number.isInteger(n) && n >= 0) ||
    endCol < startCol ||
    endRow < startRow
  ) {
    throw new Error("Range bounds must be 0-based inclusive integers");
  }
  const cellCount = (endCol - startCol + 1) * (endRow - startRow + 1);
  if (cellCount > MAX_RANGE_CELLS) {
    throw new Error(`Range too large (${cellCount} cells). Cap is ${MAX_RANGE_CELLS}.`);
  }

  const includeFormulas = args.include_formulas !== false;

  return withFormulaRuntime(
    blocksByPage,
    async (runtime) => {
      const { values } = await runtime.evaluateRange({
        sheetId: found.block.id,
        startCol,
        startRow,
        endCol,
        endRow,
      });
      const grid = [];
      for (let r = 0; r < values.length; r += 1) {
        const row = values[r] || [];
        const outRow = [];
        for (let c = 0; c < row.length; c += 1) {
          const col = startCol + c;
          const rowIndex = startRow + r;
          const cell = row[c] || { value: null, error: "" };
          const raw = rawCellAt(found.block, col, rowIndex);
          const rawText = raw == null ? "" : String(raw);
          const isFormula = rawText.trim().startsWith("=");
          outRow.push({
            col,
            row: rowIndex,
            value: cell.value,
            error: cell.error || "",
            ...(includeFormulas
              ? {
                  formula: isFormula ? rawText : null,
                  raw: isFormula ? rawText : rawText || null,
                  recalc_mode: isFormula
                    ? getCellFormulaRecalcMode(found.block.formulaModes, col, rowIndex)
                    : null,
                }
              : {}),
          });
        }
        grid.push(outRow);
      }
      return {
        sheet_id: found.block.id,
        sheet_title: String(found.block.title || ""),
        tab_id: found.tabId,
        start_col: startCol,
        start_row: startRow,
        end_col: endCol,
        end_row: endRow,
        values: grid,
        runtime: "sheetFormulaRuntime",
        engine: "formualizer",
        mode: "node",
      };
    },
    args,
  );
}

async function loadProjectDoc(userId, projectId) {
  // Dynamic imports keep Node fixture smokes free of mongoose.
  const [{ default: dbConnect }, { default: WorkspaceDashboard }] = await Promise.all([
    import("@/lib/dbConnect"),
    import("@/models/WorkspaceDashboards"),
  ]);
  await dbConnect();
  const doc = await WorkspaceDashboard.findOne({ _id: projectId, user_id: String(userId) });
  if (!doc) throw new Error("Project not found");
  return doc;
}

function blocksFromDoc(doc) {
  return doc.blocks && typeof doc.blocks === "object" ? doc.blocks : {};
}

function tabOrderFromDoc(doc) {
  return Array.isArray(doc.tabs) ? doc.tabs.map((t) => t.id).filter(Boolean) : undefined;
}

/**
 * Persist-mutating MCP entry: set_cell_formula
 */
export async function setCellFormula(userId, projectId, args = {}) {
  assertSheetFormulaMcpEnabled(args);
  const doc = await loadProjectDoc(userId, projectId);
  const blocksByPage = blocksFromDoc(doc);
  const tabOrder = tabOrderFromDoc(doc);
  const result = await setCellFormulaOnBlocks(blocksByPage, {
    ...args,
    tabOrder,
  });
  doc.blocks = blocksByPage;
  doc.markModified("blocks");
  doc.last_opened_at = new Date();
  await doc.save();
  return {
    ...result,
    persisted: true,
    project_id: String(doc._id),
    dashboard_url: absoluteDashboardUrl(doc._id),
  };
}

export async function evaluateFormula(userId, projectId, args = {}) {
  assertSheetFormulaMcpEnabled(args);
  const doc = await loadProjectDoc(userId, projectId);
  const result = await evaluateFormulaAgainstBlocks(blocksFromDoc(doc), {
    ...args,
    tabOrder: tabOrderFromDoc(doc),
  });
  return {
    ...result,
    project_id: String(doc._id),
    dashboard_url: absoluteDashboardUrl(doc._id),
  };
}

export async function listSheetFormulas(userId, projectId, args = {}) {
  assertSheetFormulaMcpEnabled(args);
  const doc = await loadProjectDoc(userId, projectId);
  const result = await listSheetFormulasFromBlocks(blocksFromDoc(doc), {
    ...args,
    tabOrder: tabOrderFromDoc(doc),
  });
  return {
    ...result,
    project_id: String(doc._id),
    dashboard_url: absoluteDashboardUrl(doc._id),
  };
}

export async function getRange(userId, projectId, args = {}) {
  assertSheetFormulaMcpEnabled(args);
  const doc = await loadProjectDoc(userId, projectId);
  const result = await getRangeFromBlocks(blocksFromDoc(doc), {
    ...args,
    tabOrder: tabOrderFromDoc(doc),
  });
  return {
    ...result,
    project_id: String(doc._id),
    dashboard_url: absoluteDashboardUrl(doc._id),
  };
}
