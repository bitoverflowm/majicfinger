/**
 * Smart tab Duplicate: summarize canvas blocks, deep-copy a tab, and remap
 * Function/calculation sheet formulas onto a newly placed Kalshi vs Polymarket pair.
 */

import { CALCULATION_ROLE, isCalculationSheet } from "@/lib/calculationSheet";

/**
 * True for formal calculation sheets and informal Function sheets that lost `role`
 * or only carry formula cells / a Function title (common on older tabs).
 * @param {object | null | undefined} block
 */
export function sheetLooksLikeFunctionOrCalculation(block) {
  if (!block || block.type !== "sheet") return false;
  if (isCalculationSheet(block)) return true;
  const title = String(block.title || "").trim();
  if (/^(function|calculation|calc)\b/i.test(title)) return true;
  const cells = block.cells && typeof block.cells === "object" ? block.cells : null;
  if (cells) {
    for (const value of Object.values(cells)) {
      if (typeof value === "string" && value.trim().startsWith("=")) return true;
    }
  }
  if (Array.isArray(block.rows)) {
    for (const row of block.rows) {
      if (!row || typeof row !== "object") continue;
      for (const value of Object.values(row)) {
        if (typeof value === "string" && value.trim().startsWith("=")) return true;
      }
    }
  }
  return false;
}

function cloneBlockJson(block) {
  if (!block || typeof block !== "object") return null;
  try {
    if (typeof structuredClone === "function") return structuredClone(block);
  } catch {
    /* fall through */
  }
  try {
    return JSON.parse(JSON.stringify(block));
  } catch {
    return { ...block };
  }
}

function newBlockId() {
  return `block-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function cloneJson(value) {
  if (value == null) return value;
  try {
    return structuredClone(value);
  } catch {
    return JSON.parse(JSON.stringify(value));
  }
}

function enrichmentOp(block) {
  return String(block?.provenance?.operation || block?.enrichment?.operation || "").trim();
}

function enrichmentDetail(block) {
  const detail = block?.provenance?.detail || block?.enrichment?.detail;
  return detail && typeof detail === "object" ? detail : null;
}

/** True when a sheet was placed by Kalshi vs Polymarket (fast-track or enrich). */
export function isKalshiVsPolymarketSheet(block) {
  if (!block || block.type !== "sheet") return false;
  if (enrichmentOp(block) === "kalshiVsPolymarket") return true;
  if (block.presentation === "market-card" && /^(Kalshi|Polymarket)\s·/i.test(String(block.title || ""))) {
    return true;
  }
  return false;
}

function venueOfSheet(block) {
  const detail = enrichmentDetail(block);
  const fromDetail = String(detail?.summaryVenue || detail?.tradeVenue || "").trim().toLowerCase();
  if (fromDetail === "kalshi" || fromDetail === "polymarket") return fromDetail;
  const integration = String(block?.integrationId || block?.provenance?.integrationId || "").trim().toLowerCase();
  if (integration === "kalshilive" || integration === "kalshi") return "kalshi";
  if (integration === "polymarket" || integration.startsWith("polymarket")) return "polymarket";
  const title = String(block?.title || "");
  if (/^Kalshi\b/i.test(title)) return "kalshi";
  if (/^Polymarket\b/i.test(title)) return "polymarket";
  const pullVenue = String(block?.pull?.venue || "").trim().toLowerCase();
  if (pullVenue === "kalshi" || pullVenue === "polymarket") return pullVenue;
  return "";
}

function tableOfSheet(block) {
  const table = String(block?.table || block?.pull?.table || block?.provenance?.table || "").trim();
  if (table) return table;
  const detail = enrichmentDetail(block);
  if (String(detail?.phase || "") === "summary" || block?.presentation === "market-card") {
    return "market-summary";
  }
  return "";
}

/**
 * Stable role key for matching old market sheets → new pair sheets
 * (venue + table/join, ignoring market-specific titles).
 */
export function marketSheetRoleKey(block) {
  if (!isKalshiVsPolymarketSheet(block) && block?.type === "sheet") {
    const venue = venueOfSheet(block);
    const table = tableOfSheet(block);
    if (venue && table) return `${venue}|${table}`;
  }
  if (block?.type !== "sheet") return "";
  const venue = venueOfSheet(block);
  const table = tableOfSheet(block);
  if (!venue || !table) return "";
  return `${venue}|${table}`;
}

export function tabHasKalshiVsPolymarketRecipe(blocks) {
  const list = Array.isArray(blocks) ? blocks : [];
  if (list.some(isKalshiVsPolymarketSheet)) return true;
  let kalshi = false;
  let poly = false;
  for (const block of list) {
    if (block?.type !== "sheet") continue;
    const venue = venueOfSheet(block);
    if (venue === "kalshi") kalshi = true;
    if (venue === "polymarket") poly = true;
  }
  return kalshi && poly;
}

/**
 * Join catalog ids present on a Kalshi vs Polymarket tab (for seeding Pull).
 * @returns {string[]}
 */
export function joinIdsFromKalshiVsPolymarketBlocks(blocks) {
  const ids = new Set();
  for (const block of Array.isArray(blocks) ? blocks : []) {
    if (!isKalshiVsPolymarketSheet(block) && !venueOfSheet(block)) continue;
    const table = tableOfSheet(block);
    if (!table || table === "market-summary") continue;
    ids.add(table);
  }
  return [...ids];
}

/**
 * Plain-language summary lines for the Duplicate dialog.
 * @returns {{ lines: string[], canRerun: boolean, rerunDisabledReason: string }}
 */
export function summarizeTabBlocks(blocks) {
  const list = Array.isArray(blocks) ? blocks : [];
  const lines = [];
  const calcSheets = list.filter((block) => sheetLooksLikeFunctionOrCalculation(block));
  const charts = list.filter((block) => block?.type === "chart");
  const statsCards = list.filter(
    (block) =>
      block?.type === "sheet" &&
      (block.presentation === "market-card" || tableOfSheet(block) === "market-summary"),
  );
  const xVenueSheets = list.filter(isKalshiVsPolymarketSheet);
  const otherSheets = list.filter(
    (block) =>
      block?.type === "sheet" &&
      !sheetLooksLikeFunctionOrCalculation(block) &&
      !statsCards.includes(block) &&
      !xVenueSheets.includes(block),
  );
  const textBlocks = list.filter((block) => block?.type === "text");
  const terminalBlocks = list.filter((block) => block?.type === "terminal");

  const canRerun = tabHasKalshiVsPolymarketRecipe(list);

  if (canRerun) {
    lines.push("Kalshi vs Polymarket matched markets");
  }
  if (statsCards.length) {
    lines.push(
      statsCards.length === 1 ? "1 market stats card" : `${statsCards.length} market stats cards`,
    );
  }
  const tradeLike = xVenueSheets.filter((block) => {
    const table = tableOfSheet(block);
    return table === "trades" || table === "getTradesByMarket";
  });
  if (tradeLike.length) {
    lines.push(
      tradeLike.length === 1 ? "1 trade sheet" : `${tradeLike.length} trade sheets`,
    );
  }
  const otherXVenue = xVenueSheets.filter(
    (block) => !statsCards.includes(block) && !tradeLike.includes(block),
  );
  if (otherXVenue.length) {
    lines.push(
      otherXVenue.length === 1
        ? "1 Kalshi/Polymarket data sheet"
        : `${otherXVenue.length} Kalshi/Polymarket data sheets`,
    );
  }
  if (charts.length) {
    lines.push(charts.length === 1 ? "1 chart" : `${charts.length} charts`);
  }
  if (calcSheets.length) {
    lines.push(
      calcSheets.length === 1
        ? "1 Function/calculation sheet"
        : `${calcSheets.length} Function/calculation sheets`,
    );
  }
  if (otherSheets.length) {
    lines.push(
      otherSheets.length === 1 ? "1 data sheet" : `${otherSheets.length} data sheets`,
    );
  }
  if (textBlocks.length) {
    lines.push(textBlocks.length === 1 ? "1 text block" : `${textBlocks.length} text blocks`);
  }
  if (terminalBlocks.length) {
    lines.push(
      terminalBlocks.length === 1 ? "1 terminal panel" : `${terminalBlocks.length} terminal panels`,
    );
  }
  if (!lines.length) {
    lines.push("Empty tab (no blocks yet)");
  }

  return {
    lines,
    canRerun,
    rerunDisabledReason: canRerun
      ? ""
      : "This tab has no Kalshi vs Polymarket (or similar matched-market) recipe to rerun.",
  };
}

/**
 * Deep-copy page blocks with fresh ids; remaps chart `sourceSheetId`.
 * @returns {{ blocks: object[], idMap: Map<string, string> }}
 */
export function deepCopyTabBlocks(blocks, { makeId = newBlockId } = {}) {
  const list = Array.isArray(blocks) ? blocks : [];
  const idMap = new Map();
  for (const block of list) {
    const id = String(block?.id || "").trim();
    if (id) idMap.set(id, makeId());
  }
  const next = list.map((block) => {
    const copy = cloneJson(block) || {};
    const oldId = String(block?.id || "").trim();
    copy.id = (oldId && idMap.get(oldId)) || makeId();
    if (copy.sourceSheetId && idMap.has(copy.sourceSheetId)) {
      copy.sourceSheetId = idMap.get(copy.sourceSheetId);
    }
    delete copy.filling;
    return copy;
  });
  return { blocks: next, idMap };
}

/** Escape for RegExp. */
function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Rewrite cross-sheet formula refs `'Old Sheet'!Col` / `OldSheet!Col` using a title map.
 * Literals (fighter names, etc.) are left alone.
 */
export function remapFormulaSheetTitles(formula, titleMap) {
  const raw = String(formula ?? "");
  if (!raw || !titleMap || typeof titleMap !== "object") return raw;
  const entries = Object.entries(titleMap)
    .map(([from, to]) => [String(from || "").trim(), String(to || "").trim()])
    .filter(([from, to]) => from && to && from !== to)
    .sort((a, b) => b[0].length - a[0].length);
  if (!entries.length) return raw;

  const quoteTitle = (title) =>
    /[^A-Za-z0-9_]/.test(title) ? `'${title.replace(/'/g, "''")}'` : title;

  let out = raw;
  for (const [from, to] of entries) {
    const quotedFrom = `'${from.replace(/'/g, "''")}'`;
    const quotedTo = `'${to.replace(/'/g, "''")}'`;
    out = out.split(`${quotedFrom}!`).join(`${quotedTo}!`);
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(from)) {
      out = out.replace(new RegExp(`\\b${escapeRegExp(from)}!`, "g"), `${quoteTitle(to)}!`);
    }
  }
  return out;
}

/**
 * Build oldTitle → newTitle map by matching market sheet role keys.
 */
export function buildMarketSheetTitleMap(oldBlocks, newBlocks) {
  const oldByRole = new Map();
  for (const block of Array.isArray(oldBlocks) ? oldBlocks : []) {
    if (block?.type !== "sheet") continue;
    const key = marketSheetRoleKey(block);
    const title = String(block?.title || "").trim();
    if (!key || !title) continue;
    if (!oldByRole.has(key)) oldByRole.set(key, title);
  }
  const map = {};
  for (const block of Array.isArray(newBlocks) ? newBlocks : []) {
    if (block?.type !== "sheet") continue;
    const key = marketSheetRoleKey(block);
    const title = String(block?.title || "").trim();
    if (!key || !title) continue;
    const oldTitle = oldByRole.get(key);
    if (oldTitle && oldTitle !== title) map[oldTitle] = title;
  }
  return map;
}

/**
 * Keep Function/calculation sheets after Place content so stats → charts → trades
 * pack from the top without a giant empty band (settle used to treat Function as
 * `kept` and push every reveal below it).
 * @param {object[]} blocks
 * @param {{ gap?: number, originFloor?: number }} [options]
 */
export function tuckCalculationSheetsBelow(blocks, options = {}) {
  const list = Array.isArray(blocks) ? blocks : [];
  const gap = Number.isFinite(options.gap) ? options.gap : 24;
  const originFloor = Number.isFinite(options.originFloor) ? options.originFloor : 100;
  /** @type {object[]} */
  const calcs = [];
  /** @type {object[]} */
  const rest = [];
  for (const block of list) {
    if (sheetLooksLikeFunctionOrCalculation(block)) calcs.push(block);
    else rest.push(block);
  }
  if (!calcs.length) return list;
  const bottom = rest.reduce((max, block) => Math.max(max, (block.y || 0) + (block.h || 0)), originFloor - 28);
  let y = bottom + 28;
  const tucked = calcs.map((block) => {
    const next = { ...block, y };
    y += (block.h || 360) + gap;
    return next;
  });
  return [...rest, ...tucked];
}

/**
 * Clone Function/calculation sheets and remap cross-sheet titles onto the new market pair.
 * Positions them below existing non-Function blocks on the target page.
 */
export function prepareCalculationSheetsForRerun({
  sourceBlocks,
  placedBlocks,
  makeId = newBlockId,
} = {}) {
  const source = Array.isArray(sourceBlocks) ? sourceBlocks : [];
  const placed = Array.isArray(placedBlocks) ? placedBlocks : [];
  const calc = source.filter((block) => sheetLooksLikeFunctionOrCalculation(block));
  if (!calc.length) return [];

  const titleMap = buildMarketSheetTitleMap(source, placed);
  // Ignore existing Function sheets so we do not stack below a prior early append.
  const layoutPlaced = placed.filter((block) => !sheetLooksLikeFunctionOrCalculation(block));
  const originY = layoutPlaced.reduce((max, block) => Math.max(max, (block.y || 0) + (block.h || 0)), 72) + 28;
  const gap = 24;
  let y = originY;

  return calc.map((block) => {
    const copy = cloneJson(block) || cloneBlockJson(block) || {};
    copy.id = makeId();
    copy.type = "sheet";
    copy.role = CALCULATION_ROLE;
    if (!String(copy.title || "").trim()) copy.title = "Function";
    delete copy.filling;
    const cells = copy.cells && typeof copy.cells === "object" ? { ...copy.cells } : {};
    for (const [key, value] of Object.entries(cells)) {
      if (typeof value === "string" && value.trim().startsWith("=")) {
        cells[key] = remapFormulaSheetTitles(value, titleMap);
      }
    }
    copy.cells = cells;
    if (Array.isArray(copy.rows)) {
      copy.rows = copy.rows.map((row) => {
        if (!row || typeof row !== "object") return row;
        const next = { ...row };
        for (const [key, value] of Object.entries(next)) {
          if (typeof value === "string" && value.trim().startsWith("=")) {
            next[key] = remapFormulaSheetTitles(value, titleMap);
          }
        }
        return next;
      });
    }
    copy.x = Number.isFinite(copy.x) ? copy.x : 56;
    copy.y = y;
    copy.w = Number.isFinite(copy.w) ? copy.w : 720;
    copy.h = Number.isFinite(copy.h) ? copy.h : 360;
    y += (copy.h || 360) + gap;
    return copy;
  });
}

/**
 * Clone tables that belong to copied sheet ids.
 */
export function deepCopyTablesForBlocks(tables, idMap) {
  const list = Array.isArray(tables) ? tables : [];
  if (!idMap?.size) return [];
  const out = [];
  for (const table of list) {
    const oldId = String(table?.id || "").trim();
    if (!oldId || !idMap.has(oldId)) continue;
    const copy = cloneJson(table) || {};
    copy.id = idMap.get(oldId);
    out.push(copy);
  }
  return out;
}
