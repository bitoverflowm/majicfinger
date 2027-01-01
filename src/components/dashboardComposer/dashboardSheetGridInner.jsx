"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CompactSelection, DataEditor, GridCellKind } from "@glideapps/glide-data-grid";
import { ChevronUp } from "lucide-react";
import { useHtmlDarkClass } from "@/hooks/use-html-dark-class";
import { displayCell } from "@/components/dashboardComposer/integrationRunSheets";
import { useReadyTradeSheet, usesHistoricalTradeSheet } from "@/components/dashboardComposer/fullTradeSheet";
import { parseVisualNumber } from "@/lib/visualizations/visualTable";
import { useWorkspaceCanvas } from "@/components/dashboardComposer/workspaceCanvas";
import { orderSnapshotRows } from "@/lib/jarvis/pulse/presentation";
import { bodyFontFamily, glideThemeFor } from "@/components/dashboardComposer/glideTheme";
import { FormulaHeaderEditor } from "@/components/dashboardComposer/integrationFormulaEditor";
import { formulaSuggestions } from "@/lib/columnFormula";
import {
  CALCULATION_FORMULA_EXAMPLES,
  calculationCellReferences,
  evaluateCalculationCell,
  formulaReferenceText,
  formulaSheetsFromBlocks,
  formulaSheetsFromDashboard,
  formulaToDisplayLabels,
  formulaToStableIds,
  insertFormulaSnippet,
  isCalculationSheet,
  isEquationDraft,
  remapPastedFormulaValues,
  shouldCommitFormulaOnBlur,
} from "@/lib/calculationSheet";
import {
  FORMULA_RECALC_LIVE,
  FORMULA_RECALC_SNAPSHOT,
  formulaHasWhereSugar,
  formulaTouchesLiveFeed,
  getCachedFormulaDisplay,
  isSheetFormulaRuntimeEnabled,
  isSheetFormulaShadowEnabled,
  liveRecordsFingerprint,
  overlayLiveRecordsOntoFormulaSheets,
  resolveFormulaRecalcModeChoice,
  scheduleSheetFormulaDisplay,
  scheduleSheetFormulaShadow,
  setCellFormulaRecalcMode,
  shouldUseSheetFormulaDisplay,
} from "@/lib/sheetFormulaRuntime/client";
import { realtimeTargetForBlock } from "@/lib/realtime/sheetRealtime";
import { liveTradeDatasetStore, visibleBandDamage } from "@/lib/realtime/liveTradeDatasetStore";
import { cn } from "@/lib/utils";

const ROW_COUNT = 24;

/** Live-feed highlight — same purple fade as builder FRESH_ROW. */
const FRESH_ROW = { light: [139, 92, 246, 0.24], dark: [167, 139, 250, 0.3] };
const FRESH_ROW_MS = 1100;

/**
 * Formula value change — text color pulse only (no cell background).
 * Peak teal → sheet textDark so live recalc / paste reads as a brief blink.
 */
const VALUE_FLASH = {
  light: { peak: [5, 150, 105], rest: [23, 23, 23] },
  dark: { peak: [52, 211, 153], rest: [244, 244, 245] },
};
const VALUE_FLASH_MS = 650;

const REF_THEME = {
  light: { bgCell: "#e8f4ff", bgCellMedium: "#e8f4ff" },
  dark: { bgCell: "#16324a", bgCellMedium: "#16324a" },
};

const DEFAULT_COLUMNS = [
  { title: "A", width: 110 },
  { title: "B", width: 110 },
  { title: "C", width: 110 },
  { title: "D", width: 110 },
];

function columnsOf(block) {
  const list = Array.isArray(block?.columns) ? block.columns : [];
  const clean = list
    .map((column) => {
      const id = String(column?.id || column?.name || "").trim();
      return {
        ...(id ? { id } : {}),
        title: String(column?.title || "").trim() || " ",
        width: Number(column?.width) > 40 ? Number(column.width) : 110,
        ...(column?.type ? { type: column.type } : {}),
        ...(column?.exact ? { exact: true } : {}),
        ...(column?.scale ? { scale: column.scale } : {}),
        ...(column?.dateEpoch ? { dateEpoch: column.dateEpoch } : {}),
        ...(column?.hidden ? { hidden: true } : {}),
      };
    })
    .filter((column) => column.title && !column.hidden);
  return clean.length ? clean : DEFAULT_COLUMNS;
}

function rowCountOf(cells) {
  let max = ROW_COUNT - 1;
  for (const key of Object.keys(cells || {})) {
    const row = Number(String(key).split(",")[1]);
    if (Number.isFinite(row)) max = Math.max(max, row);
  }
  return Math.max(ROW_COUNT, max + 8);
}

function emptySelection() {
  return {
    columns: CompactSelection.empty(),
    rows: CompactSelection.empty(),
  };
}

function freshRowTheme(level, dark) {
  const [r, g, b, peak] = FRESH_ROW[dark ? "dark" : "light"];
  return { bgCell: `rgba(${r}, ${g}, ${b}, ${(peak * level).toFixed(3)})` };
}

/** @param {number} level 1 = peak flash, 0 = normal */
function valueFlashTextTheme(level, dark) {
  const { peak, rest } = VALUE_FLASH[dark ? "dark" : "light"];
  const mix = (a, b) => Math.round(a * level + b * (1 - level));
  const color = `rgb(${mix(peak[0], rest[0])}, ${mix(peak[1], rest[1])}, ${mix(peak[2], rest[2])})`;
  return { textDark: color, textMedium: color };
}

function recordRowKey(record, index) {
  if (!record || typeof record !== "object") return `idx:${index}`;
  const id =
    record.trade_id ||
    record.transaction_hash ||
    record.id ||
    record.proxy_wallet ||
    "";
  const stamp = record.observed_at || record.created_time || record.timestamp || "";
  const price = record.price ?? record.yes_price_dollars ?? record.yes_price ?? "";
  const size = record.size ?? record.count_fp ?? "";
  const outcome = record.outcome || record.taker_outcome_side || "";
  const key = [id, stamp, price, size, outcome].map((part) => String(part ?? "").trim()).filter(Boolean).join("|");
  return key || `idx:${index}`;
}

export default function DashboardSheetGridInner({ block, onChange, readOnly = false }) {
  const canvas = useWorkspaceCanvas();
  const dark = useHtmlDarkClass();
  const frameRef = useRef(null);
  const formulaBarRef = useRef(null);
  const editorRef = useRef(null);
  const blurToken = useRef(0);
  const formulaCaretRef = useRef(0);
  const formulaBarTextRef = useRef("");
  /** Cell the formula bar is editing — never follows pick-target selection. */
  const formulaAnchorRef = useRef(null);
  /** Last in-grid copy: origin top-left + raw values for Excel-style relative paste. */
  const formulaCopyRef = useRef(null);
  const lastSessionFocusTokenRef = useRef(0);
  const [gridSelection, setGridSelection] = useState(emptySelection);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [formulaBarHeight, setFormulaBarHeight] = useState(52);
  const [fontFamily] = useState(bodyFontFamily);
  const [formulaBarFocused, setFormulaBarFocused] = useState(false);
  const [formulaBarText, setFormulaBarText] = useState("");
  const [formulaCaret, setFormulaCaret] = useState(0);
  const [formulaFocusToken, setFormulaFocusToken] = useState(0);
  /** Pending live-feed Update | Snapshot choice after formula commit. */
  const [liveFeedPrompt, setLiveFeedPrompt] = useState(null);
  // Function-dock calc sheets open the formula bar by default; other sheets wait for `=`.
  const calculationSheet = isCalculationSheet(block);
  const [formulaBarOpen, setFormulaBarOpen] = useState(calculationSheet);
  formulaBarTextRef.current = formulaBarText;
  const columns = useMemo(() => columnsOf(block), [block?.columns]);
  const theme = useMemo(() => glideThemeFor(dark, fontFamily), [dark, fontFamily]);
  const cells = block?.cells;
  // Type-to-edit + `=` are shared Glide sheet primitives — not Calculation-role-only.
  const formulasEnabled = !readOnly;
  const datasetId = String(block?.datasetId || "").trim();
  const datasetRevision =
    Number(block?.datasetRevision) ||
    (datasetId ? liveTradeDatasetStore.getRevision(datasetId) : 0) ||
    0;
  /** @type {import("react").MutableRefObject<{ x: number, y: number, width: number, height: number }>} */
  const visibleRegionRef = useRef({ x: 0, y: 0, width: 12, height: 24 });
  /** Selected trade stays pinned by id across newest-first prepends. */
  const selectedTradeIdRef = useRef("");

  useEffect(() => {
    setFormulaBarOpen(isCalculationSheet(block));
  }, [block?.id, block?.role]);
  const storeCount = datasetId ? liveTradeDatasetStore.selectCount(datasetId) : 0;
  // Dataset path: indexed store reads — never flatten the full tape for Glide props.
  const records =
    datasetId && storeCount > 0
      ? null
      : !Array.isArray(block?.records) || !block.records.length
        ? null
        : block.records;
  const storedSheet = useReadyTradeSheet(block?.id);
  const fullSheet = usesHistoricalTradeSheet(block) ? storedSheet : null;
  const rows = fullSheet
    ? fullSheet.rows.length
    : datasetId && storeCount > 0
      ? Math.max(ROW_COUNT, storeCount + 8)
      : records?.length
        ? Math.max(ROW_COUNT, records.length + 8)
        : rowCountOf(cells);

  const rankedRows = useMemo(() => {
    if (!(datasetId && storeCount > 0)) return null;
    const rows = liveTradeDatasetStore.getRows(datasetId) || [];
    if (!rows.some((row) => row && row.rank != null && row.rank !== "")) return null;
    return orderSnapshotRows(rows);
  }, [datasetId, datasetRevision, storeCount]);
  const recordAt = (row) => {
    if (rankedRows) return rankedRows[row] || null;
    if (datasetId && storeCount > 0) return liveTradeDatasetStore.getRowAt(datasetId, row);
    return records?.[row] || null;
  };
  const tapeLength = datasetId && storeCount > 0 ? storeCount : records?.length || 0;
  const hasTape = tapeLength > 0;

  // Current-tab sheets for legacy columnFormula paint / suggestions.
  const tabSheets = useMemo(() => formulaSheetsFromBlocks(canvas?.blocks || []), [canvas?.blocks]);
  // P3: whole-dashboard workbook (all tabs) so cross-tab column refs resolve in Formualizer.
  // Point-and-click still inserts formulaReferenceText pointer style; titles match this map.
  // P4: overlay in-memory liveRecords from realtime sessions (not Mongo) so SUMIF/SUM
  // over Kalshi/Polymarket tapes update as trades arrive.
  const workbookSheets = useMemo(() => {
    const byPage = canvas?.blocksByPage;
    let sheets;
    if (byPage && typeof byPage === "object" && Object.keys(byPage).length) {
      const tabOrder = (Array.isArray(canvas?.tabs) ? canvas.tabs : [])
        .map((tab) => tab?.id)
        .filter(Boolean);
      sheets = formulaSheetsFromDashboard(byPage, { tabOrder });
    } else {
      sheets = tabSheets;
    }
    return overlayLiveRecordsOntoFormulaSheets(sheets, canvas?.realtimeById);
  }, [canvas?.blocksByPage, canvas?.realtimeById, canvas?.tabs, tabSheets]);
  const sheetTitle = useMemo(() => {
    const match = workbookSheets.find((sheet) => sheet.id === block?.id) || tabSheets.find((sheet) => sheet.id === block?.id);
    return match?.title || block?.title || "Data sheet";
  }, [block?.id, block?.title, tabSheets, workbookSheets]);
  const sheetAlias = useMemo(() => {
    const match = workbookSheets.find((sheet) => sheet.id === block?.id) || tabSheets.find((sheet) => sheet.id === block?.id);
    return match?.alias || sheetTitle;
  }, [block?.id, sheetTitle, tabSheets, workbookSheets]);
  const toDisplayFormula = useCallback(
    (text) => formulaToDisplayLabels(text, workbookSheets, { sheetId: block?.id }),
    [block?.id, workbookSheets],
  );
  const toStableFormula = useCallback(
    (text) => formulaToStableIds(text, workbookSheets, { sheetId: block?.id }),
    [block?.id, workbookSheets],
  );
  const liveTapeSignature = useMemo(() => {
    const sessions = canvas?.realtimeById;
    if (!sessions || typeof sessions !== "object") return "";
    return Object.entries(sessions)
      .map(([key, session]) => `${key}:${liveRecordsFingerprint(session?.liveRecords)}`)
      .sort()
      .join("|");
  }, [canvas?.realtimeById]);
  const formulaDisplayCutover = shouldUseSheetFormulaDisplay(block);
  const [formulaDisplayTick, setFormulaDisplayTick] = useState(0);
  /** After first Formualizer paint, new/changed formula displays flash text. */
  const formulaDisplayHotRef = useRef(false);
  /** @type {import("react").MutableRefObject<Map<string, number>>} */
  const valueFlashStartsRef = useRef(new Map());
  /** @type {import("react").MutableRefObject<Map<string, string>>} */
  const whereDisplaySeenRef = useRef(new Map());
  /** True after the first WHERE display scan for this sheet. */
  const whereScanHotRef = useRef(false);
  const [valueFlashEpoch, setValueFlashEpoch] = useState(0);
  const [valueFlashLevels, setValueFlashLevels] = useState(() => /** @type {Map<string, number>} */ (new Map()));

  const markFormulaValueFlash = useCallback((cells) => {
    const list = Array.isArray(cells) ? cells : [];
    if (!list.length) return;
    const now = Date.now();
    const starts = valueFlashStartsRef.current;
    for (const cell of list) {
      const col = cell?.col;
      const row = cell?.row;
      if (!Number.isInteger(col) || !Number.isInteger(row)) continue;
      starts.set(`${col},${row}`, now);
    }
    setValueFlashEpoch((n) => n + 1);
  }, []);

  const formulaModesBySheetId = useMemo(() => {
    /** @type {Record<string, Record<string, string>>} */
    const out = {};
    const pages = canvas?.blocksByPage && typeof canvas.blocksByPage === "object"
      ? Object.values(canvas.blocksByPage)
      : [canvas?.blocks || []];
    for (const list of pages) {
      for (const item of list || []) {
        if (!item?.id || !item?.formulaModes) continue;
        out[String(item.id)] = item.formulaModes;
      }
    }
    if (block?.id && block?.formulaModes) out[String(block.id)] = block.formulaModes;
    return out;
  }, [block?.formulaModes, block?.id, canvas?.blocks, canvas?.blocksByPage]);

  /** Workbook titles for sheets with live transport (Kalshi/Polymarket-style). */
  const liveFeedSheetTitles = useMemo(() => {
    /** @type {Map<string, object>} */
    const blocksById = new Map();
    const pages =
      canvas?.blocksByPage && typeof canvas.blocksByPage === "object"
        ? Object.values(canvas.blocksByPage)
        : [canvas?.blocks || []];
    for (const list of pages) {
      for (const item of list || []) {
        if (item?.id) blocksById.set(String(item.id), item);
      }
    }
    if (block?.id) blocksById.set(String(block.id), block);
    /** @type {string[]} */
    const titles = [];
    for (const sheet of workbookSheets) {
      const source = blocksById.get(String(sheet?.id || "")) || null;
      if (!source || !realtimeTargetForBlock(source)) continue;
      for (const label of [sheet?.title, sheet?.alias, sheet?.id]) {
        const text = String(label || "").trim();
        if (text) titles.push(text);
      }
    }
    return titles;
  }, [block, canvas?.blocks, canvas?.blocksByPage, workbookSheets]);

  // P2/P3/P4: Formualizer display values for calc / blank sheets when runtime flag is on.
  // Live tape overlays change workbookSheets / liveTapeSignature; scheduler patches
  // incrementally when only record bodies change (no full-grid recompute storm).
  useEffect(() => {
    if (!formulaDisplayCutover || !block?.id || !formulasEnabled) return undefined;
    const scheduled = scheduleSheetFormulaDisplay({
      sheets: workbookSheets,
      sheetId: block.id,
      formulaModesBySheetId,
      // Live feeds can burst — keep debounce short so SUMIF tracks trades.
      debounceMs: liveTapeSignature ? 40 : 80,
      onReady: (updated) => {
        setFormulaDisplayTick((tick) => tick + 1);
        const local = (updated || []).filter((cell) => cell.sheetId === block.id);
        /** @type {Array<{ col: number, row: number }>} */
        const flashCells = [];
        for (const cell of local) {
          if (cell.displayChanged) {
            flashCells.push({ col: cell.col, row: cell.row });
          } else if (formulaDisplayHotRef.current && cell.appeared) {
            // Paste / new formula after the sheet already painted — flash first value.
            flashCells.push({ col: cell.col, row: cell.row });
          }
        }
        formulaDisplayHotRef.current = true;
        if (flashCells.length) markFormulaValueFlash(flashCells);
        const editor = editorRef.current;
        if (!editor || typeof editor.updateCells !== "function") return;
        const damage = local.map((cell) => /** @type {[number, number]} */ ([cell.col, cell.row]));
        if (!damage.length) return;
        try {
          editor.updateCells(damage);
        } catch {
          /* Grid tore down mid-refresh; ignore. */
        }
      },
    });
    return () => {
      void scheduled;
    };
  }, [
    block?.cells,
    block?.formulaModes,
    block?.id,
    block?.role,
    formulaDisplayCutover,
    formulaModesBySheetId,
    formulasEnabled,
    liveTapeSignature,
    markFormulaValueFlash,
    workbookSheets,
  ]);

  // Reset value-flash bookkeeping when switching sheets.
  useEffect(() => {
    formulaDisplayHotRef.current = false;
    whereScanHotRef.current = false;
    valueFlashStartsRef.current = new Map();
    whereDisplaySeenRef.current = new Map();
    setValueFlashLevels(new Map());
  }, [block?.id]);

  // Animate formula value text flash (live recalc / paste).
  useEffect(() => {
    if (!valueFlashStartsRef.current.size) {
      setValueFlashLevels(new Map());
      return undefined;
    }
    const tick = () => {
      const now = Date.now();
      const starts = valueFlashStartsRef.current;
      /** @type {Map<string, number>} */
      const next = new Map();
      for (const [key, start] of starts) {
        const level = Math.max(0, 1 - (now - start) / VALUE_FLASH_MS);
        if (level > 0) next.set(key, level);
        else starts.delete(key);
      }
      setValueFlashLevels(next);
      return next.size > 0;
    };
    tick();
    const timer = window.setInterval(() => {
      if (!tick()) window.clearInterval(timer);
    }, 50);
    return () => window.clearInterval(timer);
  }, [valueFlashEpoch]);

  // Damage Glide cells while the text-color flash fades.
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || typeof editor.updateCells !== "function") return;
    if (!valueFlashLevels.size && !valueFlashStartsRef.current.size) return;
    /** @type {Array<[number, number]>} */
    const damage = [];
    const keys = new Set([...valueFlashLevels.keys(), ...valueFlashStartsRef.current.keys()]);
    for (const key of keys) {
      const [col, row] = key.split(",").map(Number);
      if (Number.isInteger(col) && Number.isInteger(row)) damage.push([col, row]);
    }
    if (!damage.length) return;
    try {
      editor.updateCells(damage);
    } catch {
      /* Grid tore down mid-flash; ignore. */
    }
  }, [valueFlashLevels]);

  // WHERE sugar stays on columnFormula — watch sync displays for value changes.
  useEffect(() => {
    if (!formulaDisplayCutover || !block?.id || !cells) return;
    /** @type {Array<{ col: number, row: number }>} */
    const flashCells = [];
    const seen = whereDisplaySeenRef.current;
    const scanWasHot = whereScanHotRef.current;
    const alive = new Set();
    for (const [key, raw] of Object.entries(cells)) {
      const formula = String(raw ?? "");
      if (!formula.trim().startsWith("=") || !formulaHasWhereSugar(formula)) continue;
      const [colText, rowText] = key.split(",");
      const col = Number(colText);
      const row = Number(rowText);
      if (!Number.isInteger(col) || !Number.isInteger(row)) continue;
      alive.add(key);
      const evaluated = evaluateCalculationCell(formula, {
        sheetId: block.id,
        columns,
        sheets: tabSheets,
        cells,
      });
      const display = evaluated.error ? formula : evaluated.display;
      const prior = seen.get(key);
      if (prior != null && prior !== display) {
        flashCells.push({ col, row });
      } else if (prior == null && scanWasHot && display) {
        // New WHERE formula after the first scan (paste) — flash first value.
        flashCells.push({ col, row });
      }
      seen.set(key, display);
    }
    for (const key of [...seen.keys()]) {
      if (!alive.has(key)) seen.delete(key);
    }
    whereScanHotRef.current = true;
    if (flashCells.length) markFormulaValueFlash(flashCells);
  }, [
    block?.id,
    cells,
    columns,
    formulaDisplayCutover,
    formulaDisplayTick,
    markFormulaValueFlash,
    tabSheets,
  ]);

  // P1 shadow dual-run: Formualizer vs columnFormula (logs only; P2 owns display when flag on).
  useEffect(() => {
    if (!isSheetFormulaShadowEnabled()) return;
    if (!block?.id || !formulasEnabled) return;
    const target =
      isCalculationSheet(block) ||
      workbookSheets.some(
        (sheet) =>
          sheet.id === block.id &&
          Array.isArray(sheet.rows) &&
          sheet.rows.some((row) =>
            Object.values(row || {}).some((value) => String(value ?? "").trim().startsWith("=")),
          ),
      );
    if (!target) return;
    scheduleSheetFormulaShadow({ sheets: workbookSheets, sheetId: block.id });
  }, [block?.cells, block?.id, block?.records, block?.role, formulasEnabled, workbookSheets]);

  const selectedCell = gridSelection?.current?.cell;
  const selectedCol = Array.isArray(selectedCell) ? selectedCell[0] : null;
  const selectedRow = Array.isArray(selectedCell) ? selectedCell[1] : null;
  const hasSelectedCell = Number.isInteger(selectedCol) && Number.isInteger(selectedRow);
  const selectedKey = hasSelectedCell ? `${selectedCol},${selectedRow}` : "";
  const selectedColumn = hasSelectedCell ? columns[selectedCol] : null;
  const selectedStored = hasSelectedCell
    ? fullSheet
      ? String(fullSheet.rows[selectedRow]?.[selectedCol] ?? "")
      : hasTape
        ? String(recordAt(selectedRow)?.[selectedColumn?.id] ?? "")
        : String(cells?.[selectedKey] ?? "")
    : "";
  const anchor = formulaAnchorRef.current;
  const anchorKey =
    anchor && Number.isInteger(anchor.col) && Number.isInteger(anchor.row)
      ? `${anchor.col},${anchor.row}`
      : "";

  formulaCaretRef.current = formulaCaret;

  // Mirror selected cell into the formula bar without focusing it (Glide overlay stays primary).
  useEffect(() => {
    if (!formulasEnabled || formulaBarFocused) return;
    const mirrored = toDisplayFormula(selectedStored);
    setFormulaBarText(mirrored);
    setFormulaCaret(mirrored.length);
  }, [formulasEnabled, formulaBarFocused, selectedStored, toDisplayFormula]);

  const ownsEquationSession =
    formulasEnabled &&
    !!canvas?.formulaSession &&
    canvas.formulaSession.sheetId === block?.id &&
    isEquationDraft(canvas.formulaSession.text);
  // Equation mode follows formulaSession (Excel-like) so brief focus loss on pick clicks
  // does not drop pickActive / foreignPick.
  const pickActive =
    ownsEquationSession ||
    (formulasEnabled && formulaBarFocused && isEquationDraft(formulaBarText));
  const foreignPick =
    formulasEnabled &&
    !!canvas?.formulaSession &&
    canvas.formulaSession.sheetId !== block?.id &&
    isEquationDraft(canvas.formulaSession.text);

  // Apply foreign / local pick inserts published through the canvas session.
  // focusToken bumps reclaim the formula bar after a cross-sheet pick steals DOM focus.
  useEffect(() => {
    const session = canvas?.formulaSession;
    if (!session || session.sheetId !== block?.id) return;
    const text = String(session.text ?? "");
    const caret = Number.isInteger(session.caret) ? session.caret : text.length;
    if (!formulaAnchorRef.current && Number.isInteger(session.col) && Number.isInteger(session.row)) {
      formulaAnchorRef.current = {
        col: session.col,
        row: session.row,
        originalText: session.originalText,
      };
    }
    const focusToken = session.focusToken || 0;
    if (focusToken && focusToken !== lastSessionFocusTokenRef.current) {
      lastSessionFocusTokenRef.current = focusToken;
      blurToken.current += 1;
      setFormulaBarText(text);
      setFormulaCaret(caret);
      formulaCaretRef.current = caret;
      setFormulaBarFocused(true);
      setFormulaFocusToken((token) => token + 1);
      return;
    }
    // Keep the bar mirrored when equation mode is on but the input soft-blurred.
    // While the input is focused, leave caret alone so typing is not yanked back.
    if (!formulaBarFocused) {
      setFormulaBarText((current) => (current === text ? current : text));
      setFormulaCaret((current) => (current === caret ? current : caret));
      formulaCaretRef.current = caret;
    } else if (formulaBarTextRef.current !== text) {
      setFormulaBarText(text);
    }
  }, [
    block?.id,
    canvas?.formulaSession?.caret,
    canvas?.formulaSession?.focusToken,
    canvas?.formulaSession?.sheetId,
    canvas?.formulaSession?.text,
    formulaBarFocused,
  ]);

  const formulaContext = useCallback(
    (draftText, draftKey) => {
      if (hasTape) {
        // Exceptional full read for formula draft — not the live paint path.
        const base =
          datasetId && storeCount > 0
            ? liveTradeDatasetStore.getRows(datasetId) || []
            : records || [];
        const nextRows = base.map((record) => ({ ...(record || {}) }));
        if (draftKey && draftText != null) {
          const [col, row] = String(draftKey).split(",").map(Number);
          const column = columns[col];
          const id = String(column?.id || "").trim();
          if (id && Number.isInteger(row)) {
            while (nextRows.length <= row) nextRows.push({});
            nextRows[row] = { ...(nextRows[row] || {}), [id]: draftText };
          }
        }
        return { rows: nextRows };
      }
      return {
        cells: {
          ...(cells || {}),
          ...(draftKey && draftText != null ? { [draftKey]: draftText } : {}),
        },
      };
    },
    [cells, columns, datasetId, datasetRevision, hasTape, records, storeCount],
  );

  const formulaEval = useMemo(() => {
    if (!formulasEnabled || !String(formulaBarText || "").trim().startsWith("=")) {
      return { error: "", references: [] };
    }
    const draftKey = anchorKey || selectedKey;
    return evaluateCalculationCell(formulaBarText, {
      sheetId: block.id,
      columns,
      sheets: tabSheets,
      ...formulaContext(formulaBarText, draftKey),
    });
  }, [
    anchorKey,
    block?.id,
    columns,
    formulaBarText,
    formulaContext,
    formulasEnabled,
    selectedKey,
    tabSheets,
  ]);

  const referenced = useMemo(() => {
    if (!pickActive && !foreignPick) return { columnIds: new Set(), cells: new Set() };
    const source =
      pickActive
        ? formulaBarText
        : String(canvas?.formulaSession?.text || "");
    if (!source.trim().startsWith("=")) return { columnIds: new Set(), cells: new Set() };
    const ownerId = pickActive ? block.id : canvas?.formulaSession?.sheetId;
    const draftKey = pickActive ? anchorKey || selectedKey : "";
    const refs = calculationCellReferences(source, {
      sheetId: ownerId,
      columns,
      sheets: tabSheets,
      ...(pickActive ? formulaContext(formulaBarText, draftKey) : records ? { rows: records } : { cells }),
    });
    const columnIds = new Set();
    const cellKeys = new Set();
    for (const ref of refs) {
      if (ref.sheetId && ref.sheetId !== block?.id) continue;
      if (ref.column?.id) columnIds.add(ref.column.id);
      const colIndex = columns.findIndex(
        (column) => column.id === ref.column?.id || column.title === ref.column?.title,
      );
      if (colIndex >= 0 && ref.row != null) cellKeys.add(`${colIndex},${ref.row - 1}`);
    }
    return { columnIds, cells: cellKeys };
  }, [
    anchorKey,
    block?.id,
    canvas?.formulaSession?.sheetId,
    canvas?.formulaSession?.text,
    cells,
    columns,
    foreignPick,
    formulaBarText,
    formulaContext,
    pickActive,
    records,
    selectedKey,
    tabSheets,
  ]);

  const lengthRef = useRef(0);
  const lastSeenRevisionRef = useRef(0);
  const [freshTradeIds, setFreshTradeIds] = useState(() => new Set());
  const [freshLevel, setFreshLevel] = useState(0);
  /** Prepend shifts visible coordinates — invalidate the visible band, not a fixed 10-cell patch. */
  const [damageBand, setDamageBand] = useState(0);

  // Dataset hot path: use lastDelta.addedIds (O(batch)) — never scan the full tape for fresh keys.
  useEffect(() => {
    if (!hasTape) {
      lengthRef.current = 0;
      lastSeenRevisionRef.current = 0;
      return;
    }
    const grew = tapeLength > lengthRef.current;
    const priorLen = lengthRef.current;
    lengthRef.current = tapeLength;

    if (datasetId) {
      const delta = liveTradeDatasetStore.getLastDelta(datasetId);
      const rev = Number(datasetRevision) || 0;
      if (rev && rev === lastSeenRevisionRef.current) return;
      lastSeenRevisionRef.current = rev;
      if (delta && Number(delta.revision) === rev) {
        if (delta.reordered) {
          setDamageBand((n) => n + 1);
          setFreshTradeIds(new Set());
          return;
        }
        const ids = Array.isArray(delta.addedIds) ? delta.addedIds.filter(Boolean) : [];
        if (ids.length || Number(delta.added) > 0) {
          setDamageBand((n) => n + 1);
          if (ids.length) setFreshTradeIds(new Set(ids.map(String)));
        }
        return;
      }
      if (grew) setDamageBand((n) => n + 1);
      return;
    }

    // Legacy (non-dataset): compare head only — still avoid full Set rebuilds when possible.
    if (grew && priorLen > 0) {
      const arrived = [];
      const added = Math.min(tapeLength - priorLen, 64);
      for (let i = 0; i < added; i += 1) {
        const id = String(recordAt(i)?.trade_id || "").trim();
        if (id) arrived.push(id);
      }
      setDamageBand((n) => n + 1);
      if (arrived.length) setFreshTradeIds(new Set(arrived));
    }
  }, [records, datasetRevision, datasetId]);

  useEffect(() => {
    if (!freshTradeIds.size) {
      setFreshLevel(0);
      return undefined;
    }
    const start = Date.now();
    setFreshLevel(1);
    const timer = window.setInterval(() => {
      const level = Math.max(0, 1 - (Date.now() - start) / FRESH_ROW_MS);
      setFreshLevel(level);
      if (!level) {
        window.clearInterval(timer);
        setFreshTradeIds(new Set());
      }
    }, 80);
    return () => window.clearInterval(timer);
  }, [freshTradeIds]);

  useEffect(() => {
    // Capture once — alert/fresh rows can land while the DataEditor unmounts or
    // before its imperative handle is ready (editorRef.current becomes null).
    const editor = editorRef.current;
    if (!editor || typeof editor.updateCells !== "function") return;
    if (!hasTape) return;
    if (!freshTradeIds.size && freshLevel === 0 && !damageBand) return;
    /** @type {Array<[number, number]>} */
    let damageCells = [];
    const region = visibleRegionRef.current;
    const rowStart = Math.max(0, region.y || 0);
    const rowEnd = Math.max(rowStart, rowStart + Math.max(1, region.height || 24) - 1);
    const end = Math.min(rowEnd, tapeLength - 1);
    // Newest-first prepend changes which trades occupy every visible row — paint the viewport only.
    if (damageBand) {
      damageCells = visibleBandDamage(columns.length, rowStart, end, {
        prepended: 1,
      });
    } else if (freshTradeIds.size) {
      for (let row = rowStart; row <= end; row += 1) {
        const id = String(recordAt(row)?.trade_id || "").trim();
        if (!id || !freshTradeIds.has(id)) continue;
        for (let col = 0; col < columns.length; col += 1) damageCells.push([col, row]);
      }
    }
    if (!damageCells.length) return;
    try {
      editor.updateCells(damageCells);
    } catch {
      /* Grid tore down mid-flash; ignore. */
    }
  }, [columns.length, damageBand, freshTradeIds, freshLevel, records, datasetRevision]);

  // Keep the selected trade anchored by trade_id when the tape prepends (O(1) shift on fast path).
  useEffect(() => {
    const tradeId = String(selectedTradeIdRef.current || "").trim();
    if (!tradeId || !hasTape) return;
    const delta = datasetId ? liveTradeDatasetStore.getLastDelta(datasetId) : null;
    const prepended =
      delta && !delta.reordered && Number(delta.revision) === Number(datasetRevision)
        ? Math.max(0, Number(delta.added) || (delta.addedIds?.length || 0))
        : 0;
    setGridSelection((prev) => {
      const currentRow = prev?.current?.cell?.[1];
      if (!Number.isInteger(currentRow)) return prev;
      let index = currentRow;
      if (prepended > 0) {
        index = currentRow + prepended;
      } else {
        // Reorder / unknown delta: locate within the visible band first, then a short head scan.
        const region = visibleRegionRef.current;
        const rowStart = Math.max(0, region.y || 0);
        const rowEnd = Math.min(tapeLength - 1, rowStart + Math.max(1, region.height || 24) + 32);
        index = -1;
        for (let i = rowStart; i <= rowEnd; i += 1) {
          if (String(recordAt(i)?.trade_id || "").trim() === tradeId) {
            index = i;
            break;
          }
        }
        if (index < 0) {
          const head = Math.min(tapeLength, 256);
          for (let i = 0; i < head; i += 1) {
            if (String(recordAt(i)?.trade_id || "").trim() === tradeId) {
              index = i;
              break;
            }
          }
        }
        if (index < 0) return prev;
      }
      if (currentRow === index) return prev;
      const width = Math.max(1, columns.length);
      return {
        current: {
          cell: [prev?.current?.cell?.[0] ?? 0, index],
          range: { x: 0, y: index, width, height: 1 },
          rangeStack: [],
        },
        columns: CompactSelection.empty(),
        rows: CompactSelection.fromSingleSelection(index),
      };
    });
  }, [columns.length, datasetRevision, datasetId, records]);

  useEffect(() => {
    const el = frameRef.current;
    if (!el) return undefined;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const width = Math.floor(rect.width);
      const height = Math.floor(rect.height);
      if (width <= 0 || height <= 0) return;
      setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const focusGrid = useCallback(() => {
    const node = editorRef.current;
    if (!node) return;
    if (typeof node.focus === "function") node.focus();
    else if (node instanceof Element) node.focus?.();
  }, []);

  const readStoredCell = useCallback(
    (col, row) => {
      if (!Number.isInteger(col) || !Number.isInteger(row)) return "";
      if (fullSheet) return String(fullSheet.rows[row]?.[col] ?? "");
      if (hasTape) {
        const id = String(columns[col]?.id || "").trim();
        return id ? String(recordAt(row)?.[id] ?? "") : "";
      }
      return String(cells?.[`${col},${row}`] ?? "");
    },
    [cells, columns, datasetId, datasetRevision, fullSheet, hasTape, rankedRows, storeCount],
  );

  const resolveFormulaModesPatch = useCallback(
    (col, row, value) => {
      if (!isSheetFormulaRuntimeEnabled() || !formulaDisplayCutover) {
        return { patch: null, needsLivePrompt: false };
      }
      const trimmed = String(value ?? "").trim();
      const choice = resolveFormulaRecalcModeChoice({
        formula: trimmed,
        existingMode: block?.formulaModes?.[`${col},${row}`],
        touchesLiveFeed: formulaTouchesLiveFeed(trimmed, liveFeedSheetTitles),
      });
      if (choice.action === "clear") {
        const nextModes = setCellFormulaRecalcMode(block?.formulaModes, col, row, null);
        const prior = block?.formulaModes;
        const priorKeys = prior && typeof prior === "object" ? Object.keys(prior) : [];
        const nextKeys = Object.keys(nextModes);
        if (priorKeys.length === nextKeys.length && nextKeys.every((key) => prior?.[key] === nextModes[key])) {
          return { patch: null, needsLivePrompt: false };
        }
        return { patch: nextModes, needsLivePrompt: false };
      }
      if (choice.action === "prompt") {
        // Commit formula text first; mode lands when the user picks Update / Snapshot.
        return { patch: null, needsLivePrompt: true };
      }
      return {
        patch: setCellFormulaRecalcMode(block?.formulaModes, col, row, choice.mode || FORMULA_RECALC_LIVE),
        needsLivePrompt: false,
      };
    },
    [block?.formulaModes, formulaDisplayCutover, liveFeedSheetTitles],
  );

  const writeStoredCell = useCallback(
    (col, row, text) => {
      if (!Number.isInteger(col) || !Number.isInteger(row)) return;
      const raw = String(text ?? "");
      // Persist stable ids; formula bar may still show short aliases.
      const value = isEquationDraft(raw) ? toStableFormula(raw) : raw;
      const { patch: formulaModesPatch, needsLivePrompt } = resolveFormulaModesPatch(col, row, value);
      if (fullSheet) {
        const line = fullSheet.rows[row];
        if (line) line[col] = value;
        if (needsLivePrompt) setLiveFeedPrompt({ col, row });
        return;
      }
      if (records) {
        const column = columns[col];
        const id = String(column?.id || "").trim();
        if (!id) return;
        const next = records.slice();
        while (next.length <= row) next.push({});
        const record = { ...(next[row] || {}) };
        if (!value) delete record[id];
        else if (column?.type === "number" && !value.trim().startsWith("=")) {
          const parsed = parseVisualNumber(value);
          record[id] = parsed == null ? value : parsed;
        } else if (column?.type === "boolean" && !value.trim().startsWith("=")) {
          record[id] = /^(yes|true)$/i.test(value);
        } else record[id] = value;
        next[row] = record;
        onChange?.({
          records: next,
          ...(formulaModesPatch ? { formulaModes: formulaModesPatch } : {}),
        });
        if (needsLivePrompt) setLiveFeedPrompt({ col, row });
        return;
      }
      const key = `${col},${row}`;
      const next = { ...(cells || {}) };
      if (value) next[key] = value;
      else delete next[key];
      onChange?.({
        cells: next,
        ...(formulaModesPatch ? { formulaModes: formulaModesPatch } : {}),
      });
      if (needsLivePrompt) setLiveFeedPrompt({ col, row });
    },
    [cells, columns, fullSheet, onChange, records, resolveFormulaModesPatch, toStableFormula],
  );

  /** Batch paste writes so multi-cell remaps do not clobber each other via stale state. */
  const writeStoredCellsBatch = useCallback(
    (edits) => {
      const list = Array.isArray(edits) ? edits : [];
      if (!list.length) return;
      /** @type {{ col: number, row: number } | null} */
      let livePrompt = null;
      let modesAcc = block?.formulaModes;
      let modesChanged = false;

      const applyModesForCell = (col, row, value) => {
        if (!isSheetFormulaRuntimeEnabled() || !formulaDisplayCutover) return;
        const choice = resolveFormulaRecalcModeChoice({
          formula: String(value ?? "").trim(),
          existingMode: modesAcc?.[`${col},${row}`],
          touchesLiveFeed: formulaTouchesLiveFeed(String(value ?? "").trim(), liveFeedSheetTitles),
        });
        if (choice.action === "clear") {
          modesAcc = setCellFormulaRecalcMode(modesAcc, col, row, null);
          modesChanged = true;
          return;
        }
        if (choice.action === "prompt") {
          if (!livePrompt) livePrompt = { col, row };
          return;
        }
        modesAcc = setCellFormulaRecalcMode(
          modesAcc,
          col,
          row,
          choice.mode || FORMULA_RECALC_LIVE,
        );
        modesChanged = true;
      };

      if (fullSheet) {
        for (const edit of list) {
          const col = edit?.col;
          const row = edit?.row;
          if (!Number.isInteger(col) || !Number.isInteger(row)) continue;
          const raw = String(edit?.text ?? "");
          const value = isEquationDraft(raw) ? toStableFormula(raw) : raw;
          const line = fullSheet.rows[row];
          if (line) line[col] = value;
          applyModesForCell(col, row, value);
        }
        if (modesChanged) onChange?.({ formulaModes: modesAcc });
        if (livePrompt) setLiveFeedPrompt(livePrompt);
        return;
      }
      if (records) {
        const next = records.slice();
        for (const edit of list) {
          const col = edit?.col;
          const row = edit?.row;
          if (!Number.isInteger(col) || !Number.isInteger(row)) continue;
          const column = columns[col];
          const id = String(column?.id || "").trim();
          if (!id) continue;
          const raw = String(edit?.text ?? "");
          const value = isEquationDraft(raw) ? toStableFormula(raw) : raw;
          while (next.length <= row) next.push({});
          const record = { ...(next[row] || {}) };
          if (!value) delete record[id];
          else if (column?.type === "number" && !value.trim().startsWith("=")) {
            const parsed = parseVisualNumber(value);
            record[id] = parsed == null ? value : parsed;
          } else if (column?.type === "boolean" && !value.trim().startsWith("=")) {
            record[id] = /^(yes|true)$/i.test(value);
          } else record[id] = value;
          next[row] = record;
          applyModesForCell(col, row, value);
        }
        onChange?.({
          records: next,
          ...(modesChanged ? { formulaModes: modesAcc } : {}),
        });
        if (livePrompt) setLiveFeedPrompt(livePrompt);
        return;
      }
      const next = { ...(cells || {}) };
      for (const edit of list) {
        const col = edit?.col;
        const row = edit?.row;
        if (!Number.isInteger(col) || !Number.isInteger(row)) continue;
        const raw = String(edit?.text ?? "");
        const value = isEquationDraft(raw) ? toStableFormula(raw) : raw;
        const key = `${col},${row}`;
        if (value) next[key] = value;
        else delete next[key];
        applyModesForCell(col, row, value);
      }
      onChange?.({
        cells: next,
        ...(modesChanged ? { formulaModes: modesAcc } : {}),
      });
      if (livePrompt) setLiveFeedPrompt(livePrompt);
    },
    [
      block?.formulaModes,
      cells,
      columns,
      formulaDisplayCutover,
      fullSheet,
      liveFeedSheetTitles,
      onChange,
      records,
      toStableFormula,
    ],
  );

  const captureFormulaCopy = useCallback(() => {
    if (!formulasEnabled || readOnly) return;
    const range = gridSelection?.current?.range;
    if (!range || !Number.isInteger(range.x) || !Number.isInteger(range.y)) return;
    const width = Math.max(1, Number(range.width) || 1);
    const height = Math.max(1, Number(range.height) || 1);
    /** @type {string[][]} */
    const values = [];
    for (let r = 0; r < height; r += 1) {
      /** @type {string[]} */
      const line = [];
      for (let c = 0; c < width; c += 1) {
        line.push(readStoredCell(range.x + c, range.y + r));
      }
      values.push(line);
    }
    formulaCopyRef.current = {
      sheetId: String(block?.id || ""),
      col: range.x,
      row: range.y,
      values,
    };
  }, [block?.id, formulasEnabled, gridSelection, readOnly, readStoredCell]);

  const onPasteFormulas = useCallback(
    (target, values) => {
      if (readOnly || !formulasEnabled) return false;
      const targetCol = Array.isArray(target) ? target[0] : null;
      const targetRow = Array.isArray(target) ? target[1] : null;
      if (!Number.isInteger(targetCol) || !Number.isInteger(targetRow)) return false;

      const snapshot = formulaCopyRef.current;
      const pasted = Array.isArray(values) ? values : [];
      let rowDelta = 0;
      let colDelta = 0;
      let applyRelative = false;
      if (
        snapshot &&
        Array.isArray(snapshot.values) &&
        snapshot.values.length === pasted.length &&
        snapshot.values.every(
          (line, index) =>
            Array.isArray(line) &&
            Array.isArray(pasted[index]) &&
            line.length === pasted[index].length &&
            line.every((cell, cellIndex) => String(cell ?? "") === String(pasted[index][cellIndex] ?? "")),
        )
      ) {
        colDelta = targetCol - snapshot.col;
        rowDelta = targetRow - snapshot.row;
        applyRelative = Boolean(colDelta || rowDelta);
      }

      const remapped = applyRelative
        ? remapPastedFormulaValues(pasted, {
            rowDelta,
            colDelta,
            sheets: workbookSheets,
            sheetId: block?.id,
          })
        : pasted.map((line) => (Array.isArray(line) ? line.map((cell) => String(cell ?? "")) : []));

      /** @type {{ col: number, row: number, text: string }[]} */
      const edits = [];
      for (let r = 0; r < remapped.length; r += 1) {
        const line = remapped[r] || [];
        for (let c = 0; c < line.length; c += 1) {
          const col = targetCol + c;
          const row = targetRow + r;
          if (col < 0 || col >= columns.length || row < 0) continue;
          edits.push({ col, row, text: String(line[c] ?? "") });
        }
      }
      if (!edits.length) return false;
      writeStoredCellsBatch(edits);
      const first = edits[0];
      if (first) {
        setFormulaBarText(String(first.text ?? ""));
        setFormulaCaret(String(first.text ?? "").length);
      }
      // Handled — skip Glide's per-cell onCellEdited (avoids stale multi-write).
      return false;
    },
    [
      block?.id,
      columns.length,
      formulasEnabled,
      readOnly,
      workbookSheets,
      writeStoredCellsBatch,
    ],
  );

  const applyLiveFeedMode = useCallback(
    (mode) => {
      const pending = liveFeedPrompt;
      setLiveFeedPrompt(null);
      if (!pending || !Number.isInteger(pending.col) || !Number.isInteger(pending.row)) return;
      const nextModes = setCellFormulaRecalcMode(
        block?.formulaModes,
        pending.col,
        pending.row,
        mode === FORMULA_RECALC_SNAPSHOT ? FORMULA_RECALC_SNAPSHOT : FORMULA_RECALC_LIVE,
      );
      onChange?.({ formulaModes: nextModes });
    },
    [block?.formulaModes, liveFeedPrompt, onChange],
  );

  const openFormulaBar = useCallback(
    (col, row, text) => {
      if (!formulasEnabled || !Number.isInteger(col) || !Number.isInteger(row)) return;
      const raw = text == null ? readStoredCell(col, row) : String(text);
      // Formula bar shows short aliases; cells keep stable ids.
      const value = raw === "=" ? "=" : toDisplayFormula(raw);
      // When starting a fresh `=` equation, original is empty so Escape clears the draft.
      const originalText = value === "=" ? "" : raw;
      formulaAnchorRef.current = { col, row, originalText };
      setFormulaBarOpen(true);
      setFormulaBarText(value);
      setFormulaCaret(value.length);
      formulaCaretRef.current = value.length;
      blurToken.current += 1;
      setFormulaBarFocused(true);
      setFormulaFocusToken((token) => token + 1);
      if (isEquationDraft(value)) {
        canvas?.beginFormulaEdit?.({
          sheetId: block.id,
          col,
          row,
          text: value,
          caret: value.length,
          originalText,
        });
      }
    },
    [block?.id, canvas, formulasEnabled, readStoredCell, toDisplayFormula],
  );

  const cancelFormulaBar = useCallback(() => {
    blurToken.current += 1;
    setFormulaBarFocused(false);
    const prior = formulaAnchorRef.current;
    formulaAnchorRef.current = null;
    if (canvas?.formulaSession?.sheetId === block.id) canvas.endFormulaEdit?.(false);
    if (prior && Number.isInteger(prior.col) && Number.isInteger(prior.row)) {
      const restored = toDisplayFormula(String(prior.originalText ?? ""));
      setFormulaBarText(restored);
      setFormulaCaret(restored.length);
    } else {
      const mirrored = toDisplayFormula(selectedStored);
      setFormulaBarText(mirrored);
      setFormulaCaret(mirrored.length);
    }
    focusGrid();
  }, [block?.id, canvas, focusGrid, selectedStored, toDisplayFormula]);

  const commitFormulaBar = useCallback(() => {
    blurToken.current += 1;
    setFormulaBarFocused(false);
    const prior = formulaAnchorRef.current;
    formulaAnchorRef.current = null;
    const col = prior && Number.isInteger(prior.col) ? prior.col : selectedCol;
    const row = prior && Number.isInteger(prior.row) ? prior.row : selectedRow;
    if (!formulasEnabled || !Number.isInteger(col) || !Number.isInteger(row)) {
      if (canvas?.formulaSession?.sheetId === block.id) canvas.endFormulaEdit?.(false);
      focusGrid();
      return;
    }
    const text = String(formulaBarText ?? "");
    writeStoredCell(col, row, text);
    if (canvas?.formulaSession?.sheetId === block.id) {
      canvas.updateFormulaDraft?.(text, text.length);
      canvas.endFormulaEdit?.(true);
    }
    setFormulaBarText(text);
    setFormulaCaret(text.length);
    focusGrid();
  }, [
    block?.id,
    canvas,
    focusGrid,
    formulaBarText,
    formulasEnabled,
    selectedCol,
    selectedRow,
    writeStoredCell,
  ]);

  const getCellContent = useCallback(
    ([col, row]) => {
      const column = columns[col];
      const rowRecord = hasTape ? recordAt(row) : null;
      const rawValue = fullSheet
        ? fullSheet.rows[row]?.[col]
        : hasTape
          ? rowRecord?.[column?.id]
          : cells?.[`${col},${row}`];
      const rawStored = String(rawValue ?? "");
      const isFormula = rawStored.trim().startsWith("=");
      // Overlay edits raw `data` (full-precision JSON). Compact labels stay in displayData only
      // so Formualizer / writeback never round via strings like 381.21K.
      let data = rawStored;
      let displayData = rawStored;
      if (!isFormula && hasTape) {
        data =
          rawValue == null || rawValue === ""
            ? ""
            : typeof rawValue === "number" || typeof rawValue === "boolean"
              ? String(rawValue)
              : rawStored;
        displayData = displayCell(rawValue, column);
      }
      let themeOverride;
      if (isFormula) {
        const useRuntimeDisplay =
          formulaDisplayCutover && !formulaHasWhereSugar(rawStored);
        const cached = useRuntimeDisplay ? getCachedFormulaDisplay(block.id, col, row) : null;
        if (cached) {
          displayData = cached.error ? rawStored : cached.display;
          if (cached.error) themeOverride = { bgCell: dark ? "#3f1d1d" : "#fee2e2" };
        } else {
          // Flag off, WHERE sugar, or cache miss → columnFormula compatibility path.
          const evaluated = evaluateCalculationCell(rawStored, {
            sheetId: block.id,
            columns,
            sheets: tabSheets,
            ...(hasTape
              ? {
                  rows:
                    rankedRows
                      ? rankedRows.slice(Math.max(0, row - 32), row + 33)
                      : datasetId && storeCount > 0
                        ? liveTradeDatasetStore.getVisibleSlice(datasetId, Math.max(0, row - 32), row + 33)
                        : records,
                }
              : { cells }),
          });
          displayData = evaluated.error ? rawStored : evaluated.display;
          if (evaluated.error) themeOverride = { bgCell: dark ? "#3f1d1d" : "#fee2e2" };
        }
      }
      if (!themeOverride && referenced.cells.has(`${col},${row}`)) {
        themeOverride = REF_THEME[dark ? "dark" : "light"];
      } else if (!themeOverride && column?.id && referenced.columnIds.has(column.id)) {
        themeOverride = REF_THEME[dark ? "dark" : "light"];
      }
      const fresh =
        freshLevel > 0 &&
        rowRecord &&
        freshTradeIds.has(String(rowRecord?.trade_id || "").trim());
      if (!themeOverride && fresh) {
        themeOverride = freshRowTheme(freshLevel, dark);
      }
      // Formula value flash: text color only — keep any existing bg from error/ref/fresh.
      const flashLevel = isFormula ? valueFlashLevels.get(`${col},${row}`) || 0 : 0;
      if (flashLevel > 0) {
        themeOverride = {
          ...(themeOverride || {}),
          ...valueFlashTextTheme(flashLevel, dark),
        };
      }
      return {
        kind: GridCellKind.Text,
        data,
        displayData,
        // Shared Glide path — type-to-edit / double-click on every sheet.
        allowOverlay: !readOnly,
        readonly: !!readOnly,
        ...(themeOverride ? { themeOverride } : {}),
      };
    },
    [
      block?.id,
      cells,
      columns,
      dark,
      datasetRevision,
      formulaDisplayCutover,
      formulaDisplayTick,
      freshTradeIds,
      freshLevel,
      fullSheet,
      hasTape,
      readOnly,
      referenced.cells,
      referenced.columnIds,
      storeCount,
      tabSheets,
      valueFlashLevels,
    ],
  );

  const onCellEdited = useCallback(
    ([col, row], newValue) => {
      if (newValue.kind !== GridCellKind.Text) return;
      // In-cell Glide edits win; never route keystrokes through the formula bar.
      if (formulaBarFocused) {
        blurToken.current += 1;
        setFormulaBarFocused(false);
        formulaAnchorRef.current = null;
        if (canvas?.formulaSession?.sheetId === block?.id) canvas.endFormulaEdit?.(false);
      }
      const value = String(newValue.data ?? "");
      writeStoredCell(col, row, value);
      if (!formulaBarFocused) {
        setFormulaBarText(value);
        setFormulaCaret(value.length);
      }
    },
    [block?.id, canvas, formulaBarFocused, writeStoredCell],
  );

  const insertLocalPick = useCallback(
    (snippet) => {
      const piece = String(snippet || "");
      if (!piece) return;
      const anchorCell = formulaAnchorRef.current;
      blurToken.current += 1;
      const current = formulaBarTextRef.current;
      const caret = formulaCaretRef.current;
      const startsEquation = isEquationDraft(current);
      const base = startsEquation ? current : `=${current || ""}`;
      const at = startsEquation ? caret : Math.max(1, String(base).indexOf("=") + 1);
      const { text: next, caret: nextCaret } = insertFormulaSnippet(base, at, piece);
      formulaBarTextRef.current = next;
      formulaCaretRef.current = nextCaret;
      setFormulaBarText(next);
      setFormulaCaret(nextCaret);
      setFormulaFocusToken((token) => token + 1);
      if (anchorCell && Number.isInteger(anchorCell.col) && Number.isInteger(anchorCell.row)) {
        canvas?.beginFormulaEdit?.({
          sheetId: block.id,
          col: anchorCell.col,
          row: anchorCell.row,
          text: next,
          caret: nextCaret,
          originalText: anchorCell.originalText,
        });
      }
      canvas?.updateFormulaDraft?.(next, nextCaret);
    },
    [block?.id, canvas],
  );

  // Glide only emits onHeaderClicked/onCellClicked when mousedown+mouseup share a
  // cell. Focusing the grid mid-click (handleSelect → focus()) blurs the equation
  // input and drops that pair on the owning sheet. Selection changes on mousedown,
  // so equation-mode picks are driven from selection with click handlers as backup.
  const recentPickRef = useRef({ key: "", at: 0, kind: "" });
  const applyEquationPick = useCallback(
    (colIndex, rowIndex) => {
      const column = columns[colIndex];
      if (!column) return false;
      const anchor = formulaAnchorRef.current;
      if (
        anchor &&
        Number.isInteger(rowIndex) &&
        anchor.col === colIndex &&
        anchor.row === rowIndex
      ) {
        return false;
      }
      const kind = rowIndex == null ? "col" : "cell";
      const key = `${block?.id || ""}:${colIndex}:${rowIndex == null ? "col" : rowIndex}`;
      const now = Date.now();
      if (recentPickRef.current.key === key && now - recentPickRef.current.at < 350) return false;
      // Header mousedown can also synthesize a cell select on mouseup — keep the column pick.
      if (
        kind === "cell" &&
        recentPickRef.current.kind === "col" &&
        now - recentPickRef.current.at < 350
      ) {
        return false;
      }
      recentPickRef.current = { key, at: now, kind };

      if (pickActive) {
        insertLocalPick(
          formulaReferenceText({
            column,
            row: rowIndex == null ? null : rowIndex + 1,
            sheetTitle,
            sheetAlias,
            sameSheet: true,
          }),
        );
        return true;
      }
      if (foreignPick) {
        const sheet = workbookSheets.find((item) => item.id === block?.id);
        const snippet = formulaReferenceText({
          column,
          row: rowIndex == null ? null : rowIndex + 1,
          sheetTitle: sheet?.title || block?.title || "Sheet",
          sheetAlias: sheet?.alias || sheetAlias,
          sameSheet: false,
        });
        if (snippet) canvas?.insertFormulaReference?.(snippet);
        return Boolean(snippet);
      }
      return false;
    },
    [
      block?.id,
      block?.title,
      canvas,
      columns,
      foreignPick,
      insertLocalPick,
      pickActive,
      sheetAlias,
      sheetTitle,
      workbookSheets,
    ],
  );

  const onHeaderClicked = useCallback(
    (colIndex) => {
      if (applyEquationPick(colIndex, null)) return;
      // Equation mode: selection may have already inserted (debounce no-op) — never
      // fall through to rename / leave the formula session.
      if (pickActive || foreignPick) return;
      const column = columns[colIndex];
      if (!column) return;
      if (!readOnly && !fullSheet) {
        const title = window.prompt("Column name", column.title || "");
        if (title == null) return;
        const nextTitle = String(title).trim() || column.title || " ";
        onChange?.({
          columns: columns.map((item, index) => (index === colIndex ? { ...item, title: nextTitle } : item)),
        });
      }
    },
    [applyEquationPick, columns, foreignPick, fullSheet, onChange, pickActive, readOnly],
  );

  const onCellClicked = useCallback(
    ([col, row]) => {
      if (applyEquationPick(col, row)) return;
      // Same-sheet cell picks insert via selection first; the click handler often
      // sees a debounced no-op. Stay in equation mode instead of canceling / selecting.
      if (pickActive || foreignPick) return;
      // Not editing the formula bar: cell click focuses the grid for type-to-edit.
      if (formulaBarFocused) cancelFormulaBar();
      else focusGrid();
    },
    [applyEquationPick, cancelFormulaBar, focusGrid, foreignPick, formulaBarFocused, pickActive],
  );

  const onGridSelectionChange = useCallback(
    (selection) => {
      setGridSelection(selection);
      const row = selection?.current?.cell?.[1];
      if (Number.isInteger(row) && hasTape) {
        selectedTradeIdRef.current = String(recordAt(row)?.trade_id || "").trim();
      }
      if (pickActive || foreignPick) {
        const selectedCols = selection?.columns;
        if (selectedCols && typeof selectedCols.length === "number" && selectedCols.length > 0) {
          for (let i = 0; i < columns.length; i += 1) {
            if (selectedCols.hasIndex?.(i)) {
              applyEquationPick(i, null);
              break;
            }
          }
        } else if (selection?.current?.cell) {
          const [col, pickedRow] = selection.current.cell;
          if (Number.isInteger(col) && Number.isInteger(pickedRow)) applyEquationPick(col, pickedRow);
        }
      }
      // Selecting a cell must not leave keystrokes on the formula bar.
      if (!formulaBarFocused && !pickActive) {
        focusGrid();
      }
    },
    [applyEquationPick, columns.length, focusGrid, foreignPick, formulaBarFocused, pickActive, records],
  );

  const onVisibleRegionChanged = useCallback((range) => {
    if (!range) return;
    visibleRegionRef.current = {
      x: Number(range.x) || 0,
      y: Number(range.y) || 0,
      width: Math.max(1, Number(range.width) || 1),
      height: Math.max(1, Number(range.height) || 1),
    };
  }, []);

  const onGridKeyDown = useCallback(
    (event) => {
      if (!formulasEnabled) return;
      if (event.key === "Escape" && (formulaBarFocused || ownsEquationSession)) {
        event.preventDefault?.();
        event.stopPropagation?.();
        event.cancel?.();
        cancelFormulaBar();
        return;
      }
      // Snapshot copy origin before Glide fills the clipboard (relative paste).
      if (
        (event.key === "c" || event.key === "C" || event.key === "x" || event.key === "X") &&
        (event.ctrlKey || event.metaKey) &&
        !event.altKey
      ) {
        captureFormulaCopy();
      }
      // Route `=` into the formula bar so equation mode + click-as-pointer start;
      // otherwise Glide editOnType opens an overlay that never owns formulaSession.
      if (
        event.key === "=" &&
        hasSelectedCell &&
        !formulaBarFocused &&
        !ownsEquationSession &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      ) {
        event.preventDefault?.();
        event.stopPropagation?.();
        event.cancel?.();
        openFormulaBar(selectedCol, selectedRow, "=");
        return;
      }
      if (event.key === "F2" && hasSelectedCell && !formulaBarFocused) {
        event.preventDefault?.();
        event.stopPropagation?.();
        event.cancel?.();
        openFormulaBar(selectedCol, selectedRow, selectedStored);
      }
    },
    [
      cancelFormulaBar,
      captureFormulaCopy,
      formulaBarFocused,
      formulasEnabled,
      hasSelectedCell,
      openFormulaBar,
      ownsEquationSession,
      selectedCol,
      selectedRow,
      selectedStored,
    ],
  );

  const focusedRowRef = useRef("");
  useEffect(() => {
    const focus = canvas?.sheetRowFocus;
    if (!focus || focus.sheetId !== block?.id || !Number.isFinite(focus.row)) return;
    if (size.width <= 0) return;
    const token = `${focus.sheetId}:${focus.row}:${focus.nonce ?? ""}`;
    if (focusedRowRef.current === token) return;
    focusedRowRef.current = token;
    const row = focus.row;
    const width = Math.max(1, columns.length);
    setGridSelection({
      current: {
        cell: [0, row],
        range: { x: 0, y: row, width, height: 1 },
        rangeStack: [],
      },
      columns: CompactSelection.empty(),
      rows: CompactSelection.fromSingleSelection(row),
    });
    editorRef.current?.scrollTo(0, row, "both", 0, 0, { vAlign: "center" });
  }, [block?.id, canvas?.sheetRowFocus, columns.length, size.width]);

  const onColumnResize = useCallback(
    (_column, newSize, colIndex) => {
      onChange?.({
        columns: columns.map((column, index) =>
          index === colIndex ? { ...column, width: newSize } : column,
        ),
      });
    },
    [columns, onChange],
  );

  const formulaSuggestionsList = useMemo(
    () =>
      formulaBarFocused || ownsEquationSession
        ? formulaSuggestions(formulaBarText, formulaCaret)
        : [],
    [formulaBarFocused, formulaBarText, formulaCaret, ownsEquationSession],
  );

  const activateFormulaBar = useCallback(() => {
    if (!formulasEnabled || !hasSelectedCell) return;
    openFormulaBar(selectedCol, selectedRow, selectedStored);
  }, [formulasEnabled, hasSelectedCell, openFormulaBar, selectedCol, selectedRow, selectedStored]);

  const collapseFormulaBar = useCallback(() => {
    if (formulaBarFocused || ownsEquationSession) cancelFormulaBar();
    setFormulaBarOpen(false);
    setFormulaBarFocused(false);
    focusGrid();
  }, [cancelFormulaBar, focusGrid, formulaBarFocused, ownsEquationSession]);

  const formulaEditor = formulasEnabled && (formulaBarFocused || ownsEquationSession)
    ? {
        bar: true,
        value: formulaBarText,
        error: formulaEval.error,
        examples: CALCULATION_FORMULA_EXAMPLES,
        suggestions: formulaSuggestionsList,
        focusToken: formulaFocusToken,
        onChange: (text) => {
          setFormulaBarText(text);
          const anchorCell = formulaAnchorRef.current;
          const caret = formulaCaretRef.current;
          if (canvas?.formulaSession?.sheetId === block.id) {
            // Same cell: update draft only — do not bump session focusToken (that reclaims
            // focus after cross-sheet picks, not on every keystroke).
            canvas.updateFormulaDraft?.(text, caret);
          } else if (anchorCell && isEquationDraft(text)) {
            canvas?.beginFormulaEdit?.({
              sheetId: block.id,
              col: anchorCell.col,
              row: anchorCell.row,
              text,
              caret,
              originalText: anchorCell.originalText,
            });
          }
        },
        onFocus: () => {
          blurToken.current += 1;
          setFormulaBarFocused(true);
        },
        onBlur: () => {
          const token = blurToken.current;
          window.setTimeout(() => {
            if (blurToken.current !== token) return;
            // Click-as-pointer steals focus; keep `=` equation mode until Enter / Escape.
            if (!shouldCommitFormulaOnBlur(formulaBarTextRef.current)) return;
            if (canvas?.formulaSession?.sheetId === block.id && isEquationDraft(canvas.formulaSession.text)) {
              return;
            }
            commitFormulaBar();
          }, 180);
        },
        onCaret: (caret) => {
          formulaCaretRef.current = caret;
          setFormulaCaret(caret);
        },
        onPickSuggestion: (item) => {
          setFormulaBarText((current) => {
            const next = `${current.slice(0, item.from)}${item.name}(${current.slice(item.to)}`;
            const nextCaret = item.from + item.name.length + 1;
            formulaCaretRef.current = nextCaret;
            setFormulaCaret(nextCaret);
            setFormulaFocusToken((token) => token + 1);
            const anchorCell = formulaAnchorRef.current;
            if (anchorCell && isEquationDraft(next)) {
              canvas?.beginFormulaEdit?.({
                sheetId: block.id,
                col: anchorCell.col,
                row: anchorCell.row,
                text: next,
                caret: nextCaret,
                originalText: anchorCell.originalText,
              });
            }
            return next;
          });
        },
        onCommit: commitFormulaBar,
        placeholder: hasSelectedCell ? "= SUM(Size WHERE Outcome = B1)" : "Select a cell",
      }
    : null;

  // Calc sheets: bar visible by default. Other sheets: slide out when `=` opens equation mode.
  const showFormulaBar =
    formulasEnabled && (formulaBarOpen || formulaBarFocused || ownsEquationSession);
  // Measure the real formula chrome (error / suggestions grow it). A hardcoded
  // 52px leaves the Glide header under the error pill, which eats column clicks.
  useEffect(() => {
    if (!showFormulaBar) {
      setFormulaBarHeight(0);
      return undefined;
    }
    const el = formulaBarRef.current;
    if (!el) return undefined;
    const measure = () => {
      const next = Math.ceil(el.getBoundingClientRect().height || 52);
      setFormulaBarHeight((prev) => (prev === next ? prev : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [showFormulaBar, formulaBarFocused, formulaEval.error, formulaSuggestionsList.length]);
  const gridHeight = showFormulaBar ? Math.max(0, size.height - formulaBarHeight) : size.height;
  const mirrorLabel = formulaBarText || (hasSelectedCell ? "" : "Select a cell");

  return (
    <div
      ref={frameRef}
      data-sheet-grid=""
      className={formulasEnabled ? "relative flex min-h-0 flex-1 flex-col overflow-hidden" : "min-h-0 flex-1 overflow-hidden"}
    >
      {liveFeedPrompt ? (
        <div className="fixed inset-0 z-[700] flex items-center justify-center bg-black/40 p-6">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="live-feed-formula-title"
            className="w-full max-w-md rounded-xl border border-border/70 bg-background p-6 shadow-sm"
          >
            <h2 id="live-feed-formula-title" className="text-[15px] font-semibold text-foreground">
              Live feed detected
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
              This formula uses a live / changing feed. Update as new data arrives, or keep a snapshot from now?
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                className="inline-flex h-8 items-center rounded-md border border-border/70 px-3 text-[13px] font-medium hover:bg-muted"
                onClick={() => applyLiveFeedMode(FORMULA_RECALC_SNAPSHOT)}
              >
                Snapshot
              </button>
              <button
                type="button"
                className="inline-flex h-8 items-center rounded-md bg-[#0d99ff] px-3 text-[13px] font-medium text-white hover:bg-[#0b87e0]"
                onClick={() => applyLiveFeedMode(FORMULA_RECALC_LIVE)}
              >
                Update
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {formulasEnabled ? (
        <div
          className={cn(
            "grid shrink-0 transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none",
            showFormulaBar ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
          )}
          aria-hidden={!showFormulaBar}
        >
          <div className="min-h-0 overflow-hidden">
            <div
              ref={formulaBarRef}
              className="z-20 border-b border-border/70 px-2 py-2"
              onMouseDown={(event) => {
                if (event.target instanceof Element && event.target.closest("input,button")) return;
                event.preventDefault();
                blurToken.current += 1;
              }}
            >
              <div className="flex items-start gap-1.5">
                <div className="min-w-0 flex-1">
                  {formulaEditor ? (
                    <FormulaHeaderEditor {...formulaEditor} />
                  ) : (
                    <button
                      type="button"
                      aria-label="Formula bar"
                      onMouseDown={(event) => {
                        // Activate on press so the grid never keeps a competing focus target.
                        event.preventDefault();
                        activateFormulaBar();
                      }}
                      className="relative flex h-8 w-full items-center truncate rounded-sm border border-border/70 bg-muted/30 px-2 text-left font-mono text-[12px] text-muted-foreground hover:border-border hover:bg-muted/50"
                    >
                      {mirrorLabel ? (
                        <span className="truncate text-foreground">{mirrorLabel}</span>
                      ) : (
                        <span className="truncate">{CALCULATION_FORMULA_EXAMPLES[0] || "= SUM(Size)"}</span>
                      )}
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  aria-label="Hide formula bar"
                  title="Hide formula bar"
                  onMouseDown={(event) => {
                    event.preventDefault();
                    blurToken.current += 1;
                    collapseFormulaBar();
                  }}
                  className="inline-flex size-8 shrink-0 items-center justify-center rounded-sm border border-border/70 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                >
                  <ChevronUp className="size-3.5" strokeWidth={2} aria-hidden />
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
      {size.width > 0 && gridHeight > 0 ? (
        // Keep the formula bar focused during pick clicks. Glide only fires
        // onHeaderClicked / onCellClicked when mousedown+mouseup share a cell;
        // blurring the equation input mid-click remounts/resets that pair on
        // the owning sheet, so same-sheet column picks silently no-op.
        <div
          className="min-h-0 min-w-0"
          style={{ width: size.width, height: gridHeight }}
          onMouseDownCapture={(event) => {
            if (!(pickActive || foreignPick)) return;
            if (event.target instanceof Element && event.target.closest("input,button,textarea")) return;
            event.preventDefault();
            blurToken.current += 1;
          }}
        >
          <DataEditor
            ref={editorRef}
            width={size.width}
            height={gridHeight}
            gridSelection={gridSelection}
            onGridSelectionChange={onGridSelectionChange}
            initialSize={[size.width, gridHeight]}
            columns={columns}
            rows={rows}
            getCellContent={getCellContent}
            onCellEdited={readOnly ? undefined : onCellEdited}
            onPaste={readOnly || !formulasEnabled ? undefined : onPasteFormulas}
            onHeaderClicked={!readOnly || foreignPick || pickActive ? onHeaderClicked : undefined}
            onCellClicked={!readOnly || foreignPick || pickActive ? onCellClicked : undefined}
            onKeyDown={formulasEnabled ? onGridKeyDown : undefined}
            minColumnWidth={64}
            maxColumnWidth={1600}
            onColumnResize={onColumnResize}
            onVisibleRegionChanged={onVisibleRegionChanged}
            rowMarkers="number"
            headerHeight={32}
            rowHeight={28}
            theme={theme}
            smoothScrollX
            smoothScrollY
            getCellsForSelection
            editOnType
          />
        </div>
      ) : null}
    </div>
  );
}
