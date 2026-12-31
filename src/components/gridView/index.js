import { useEffect, useMemo, useState, useCallback, useRef } from "react";

import { useMyStateV2  } from '@/context/stateContextV2'
import { useHtmlDarkClass } from "@/hooks/use-html-dark-class";
import { cn } from "@/lib/utils";
import {
  connectHomeAnySheetHasData,
  isConnectUserDataPullActive,
} from "@/lib/connectHomePullDestination";
import { removeDataSheetFromWorkspace } from "@/lib/removeDataSheetFromWorkspace";
import {
  compareConditionValues,
  createEmptyIfElseTab,
  getIfElseTabValidationErrors,
  ifElseTabFromOperation,
  normalizeIfElseExpressionFromTab,
} from "@/lib/ifElseConditionValues";

import { AgGridReact } from 'ag-grid-react'; // React Grid Logic
import "ag-grid-community/styles/ag-grid.css"; // Core CSS
import "ag-grid-community/styles/ag-theme-balham.css"; // Theme
import { flashLiveSheetInGrid } from "@/lib/liveFeeds/flashLiveSheetInGrid";
import {
  coerceNumberColumnsInRows,
  parseNumberTypedCell,
} from "@/lib/coerceNumberTypedCells";
import { coerceDataTypes } from "@/lib/coerceDataTypes";
import {
  findSheetIdOrderColumn,
  isNumberLikeSheetDataType,
  isSheetIdDataType,
  orderSheetRowsByDataTypes,
  SHEET_ID_DATA_TYPE,
  sortRowsByIdColumn,
  toAgGridCellDataType,
} from "@/lib/sheetIdOrder";

import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';

import { PlusIcon } from "@radix-ui/react-icons"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import { SummarizeDrawer } from "@/components/summarizationView";
import {
  ArrowDownFromLine,
  ArrowUpFromLine,
  TrafficCone,
  Filter,
  RotateCcw,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Calendar,
  X,
  Copy,
  Download,
  BarChart2,
  Sigma,
  Code,
  GripVertical,
  ChevronDown,
  Pencil,
  Trash,
  Database,
  FileJson,
} from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ConnectProgressWithLabel } from "@/components/integrationsView/integrationPlayground/integrations/polymarketHistorical/ConnectProgressWithLabel";
import { DestructiveIconButton } from "@/components/primitives/destructive-icon-button";
import { GridSheetLoadingState } from "@/components/gridView/GridSheetLoadingState";
import { GridToolbarSkeleton } from "@/components/gridView/GridViewLoadingSkeleton";
import { SHEET_GRID_PAGE_SIZE } from "@/config/dataLakeParquetSamples";
import {
  connectGridAgCompactClass,
  connectGridFillViewportClass,
  connectGridViewportShellClass,
  connectGridViewportTabsClass,
  connectGridToolbarButtonCompactClass,
  connectGridToolbarCompactClass,
} from "@/lib/connectGridCompact";
import { athenaRowsToObjects } from "@/lib/duckdb/athenaRowsToObjects";
import { rehydrateSheetAsync } from "@/lib/rehydrateSheetAsync";
import { rehydrateQuantAthenaSheetAsync } from "@/lib/dataLake/rehydrateQuantAthenaSheet";
import {
  appendSheetOperation,
  createSheetOperation,
  findQuantAthenaOperation,
  isPartialProvenanceReload,
  recordSheetColumnDeletion,
  replaceSheetOperation,
  resolvePersistedFullRowCount,
  sheetHasComposeProvenance,
  sheetHasQuantAthenaRecipe,
} from "@/lib/projectPersistence";
import {
  bucketOperationPayloadFromTab,
  bucketRowsConfigFromTab,
  bucketTabCanSubmit,
  bucketTabFromOperation,
  collectBucketTabsForSourceSheet,
  createEmptyBucketTab,
  getBucketTabValidationErrors,
} from "@/lib/bucketSheetTabs";
import { aggregateBucketRows, formatBucketNumber } from "@/lib/sheetOperations/aggregateBucketRows";
import { assignVolumeBandPresetOrderIds } from "@/lib/sheetOperations/aggregateBandRows";
import { QuantOperationsPanel } from "@/components/gridView/QuantOperationsPanel";
import {
  SummaryRowEditor,
  createInitialSummaryDraft,
} from "@/components/gridView/SummaryRowEditor";
import {
  MultiSheetSummaryEditor,
  createInitialMultiSheetSummaryDraft,
} from "@/components/gridView/MultiSheetSummaryEditor";
import {
  collectWorkspaceSummaryRefs,
  computeSummaryRow,
  isSummaryRefKey,
  normalizeSummaryConfig,
  summaryRefKey,
  summaryRefOutputName,
} from "@/lib/sheetOperations/computeSummaryRow";
import {
  computeMultiSheetSummary,
  multiSheetSummarySyncFingerprint,
  normalizeMultiSheetSummaryConfig,
  recomputeMultiSheetSummaryWithHistory,
} from "@/lib/sheetOperations/computeMultiSheetSummary";
import { listSheetEquations, subscribeSheetEquationEdit } from "@/lib/sheetEquationEditRequest";
import { parseJsonRows } from "@/lib/parseSheetImportText";
import {
  buildUserRowOverlay,
  mergeUserRowOverlays,
  sheetRowIdentityFields,
  sheetRowIdentityKey,
} from "@/lib/sheetUserRowOverlay";
import { BUCKET_TIME_INTERVALS } from "@/lib/sheetOperations/bucketTimeIntervals";
import {
  buildWorkspaceSheetColumnGroups,
  isRelativeRowOffsetRef,
  mathOperandDisplayLabel,
  resolveFixedReferenceFiniteNumber,
  resolveScopedFiniteNumber,
  workspaceSheetColumnOperandValues,
} from "@/lib/sheetScopedColumn";
import { temporalToMs } from "@/lib/temporalParse";

/** Column + summary named-value options for math operand selects (grouped by sheet). */
function MathOperandSelectItems({ sheetColumnGroups, summaryOptions, keyPrefix }) {
  const localSummaries = (summaryOptions || []).filter((opt) => opt.local !== false);
  const otherSummaries = (summaryOptions || []).filter((opt) => opt.local === false);
  const groups = Array.isArray(sheetColumnGroups) ? sheetColumnGroups : [];
  return (
    <>
      {groups.map((group, groupIdx) => (
        <SelectGroup key={`${keyPrefix}-sheet-${group.sheetId || groupIdx}`}>
          {groupIdx > 0 ? <SelectSeparator /> : null}
          <SelectLabel className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            {group.heading || group.sheetName || group.sheetId}
          </SelectLabel>
          {(group.options || []).map((opt) => (
            <SelectItem key={`${keyPrefix}-col-${opt.value}`} value={opt.value} className="font-mono text-xs">
              {opt.column}
            </SelectItem>
          ))}
        </SelectGroup>
      ))}
      {localSummaries.length ? (
        <SelectGroup>
          {groups.length ? <SelectSeparator /> : null}
          <SelectLabel className="text-[10px] text-muted-foreground">This sheet summary</SelectLabel>
          {localSummaries.map((opt) => (
            <SelectItem key={`${keyPrefix}-sum-${opt.value}`} value={opt.value} className="font-mono text-xs">
              {opt.label}
            </SelectItem>
          ))}
        </SelectGroup>
      ) : null}
      {otherSummaries.length ? (
        <SelectGroup>
          <SelectSeparator />
          <SelectLabel className="text-[10px] text-muted-foreground">Other sheet summaries</SelectLabel>
          {otherSummaries.map((opt) => (
            <SelectItem key={`${keyPrefix}-sum-${opt.value}`} value={opt.value} className="font-mono text-xs">
              {opt.label}
            </SelectItem>
          ))}
        </SelectGroup>
      ) : null}
    </>
  );
}

import {
  applyRefineQueryToRows,
  buildRefineFiltersFromClauses,
  buildRefineQueryOperation,
  createRefineWhereClause,
  summarizeRefineFilters,
} from "@/lib/sheetOperations/refineQuery";
import { RefineWhereClausesEditor } from "@/components/gridView/RefineWhereClausesEditor";
import { autoSizeAgGridColumnsToContent } from "@/lib/agGridColumnSizing";
import * as XLSX from 'xlsx';


const DATE_LIKE = /^\d{4}-\d{2}-\d{2}/;
// Labels produced by the Athena compose "dateBucket" formatter.
// Examples: "Q1 '24", "2024-03", "2024"
const QUARTER_LIKE = /^Q([1-4])\s*'?\s*(\d{2})$/i;
const MONTH_LIKE = /^(\d{4})-(\d{2})$/;
const YEAR_LIKE = /^(\d{4})$/;
const SHEET_JSON_INITIAL_ROWS = 40;

const EMPTY_MODAL_APPLY_STATE = { busy: false, progress: 0, label: "", error: null, fieldErrors: {} };

const APPLY_FIELD_ERROR_CLASS = "border-destructive ring-1 ring-destructive";

async function runModalApplyProgress(setState, steps, work) {
  setState({ busy: true, progress: 5, label: "Starting…", error: null, fieldErrors: {} });
  try {
    for (const step of steps) {
      setState((prev) => ({ ...prev, ...step }));
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const result = await work();
    setState((prev) => ({ ...prev, progress: 100, label: "Complete" }));
    await new Promise((resolve) => setTimeout(resolve, 120));
    return result;
  } catch (err) {
    setState({
      busy: false,
      progress: 0,
      label: "",
      error: err?.message || "Operation failed.",
      fieldErrors: err?.fieldErrors || {},
    });
    return false;
  }
}
const SHEET_JSON_CHUNK_ROWS = 160;
const BUCKET_AGG_FILTER_OPERATORS = [
  { value: "=", label: "=" },
  { value: "!=", label: "!=" },
  { value: ">", label: ">" },
  { value: ">=", label: ">=" },
  { value: "<", label: "<" },
  { value: "<=", label: "<=" },
  { value: "contains", label: "contains" },
  { value: "not_contains", label: "does not contain" },
  { value: "is_empty", label: "is empty" },
  { value: "is_not_empty", label: "is not empty" },
];

function stripInternalGridFields(row) {
  if (!row || typeof row !== "object") return row;
  const { _origIndex, _lychee_row_id, ...clean } = row;
  return clean;
}

function serializeRowsAsJson(rows) {
  return JSON.stringify((Array.isArray(rows) ? rows : []).map(stripInternalGridFields), null, 2);
}

function dateBucketToSortKey(val) {
  if (val == null) return null;
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val !== "string") return null;
  const s = val.trim();
  if (DATE_LIKE.test(s)) return new Date(s).getTime();

  const q = s.match(QUARTER_LIKE);
  if (q) {
    const quarter = Number(q[1]);
    const yy = Number(q[2]);
    const year = yy >= 70 ? 1900 + yy : 2000 + yy; // 2-digit year heuristic
    const monthIndex = (quarter - 1) * 3; // Jan/Apr/Jul/Oct
    return Date.UTC(year, monthIndex, 1);
  }

  const m = s.match(MONTH_LIKE);
  if (m) {
    const year = Number(m[1]);
    const monthIndex = Number(m[2]) - 1;
    return Date.UTC(year, monthIndex, 1);
  }

  const y = s.match(YEAR_LIKE);
  if (y) {
    const year = Number(y[1]);
    return Date.UTC(year, 0, 1);
  }

  return null;
}
const TOKEN_ID_FIELDS = new Set(['conditionid', 'condition_id', 'clobtokenids', 'clob_token_ids', 'asset_id', 'market', 'market_id']);

function getColKeys(connectedCols) {
  return (connectedCols || []).map((c) => (c && typeof c === 'object' && 'field' in c ? c.field : c)).filter(Boolean);
}

function genRequestCardId() {
  return `req-${Date.now().toString(36)}-${Math.random().toString(16).slice(2)}`;
}

function buildRefineRequestCard({ baseSheet, sourceSheetId, cols, filters, scope, elapsedMs, rowCount }) {
  const whereSummary = summarizeRefineFilters(filters);
  const querySummaryParts = [`SELECT ${cols.join(", ")}`];
  if (whereSummary.hasWhere) querySummaryParts.push(`WHERE ${whereSummary.text}`);
  return {
    id: genRequestCardId(),
    kind: "refine",
    createdAt: Date.now(),
    elapsedMs,
    table: String(baseSheet?.provenance?.table || ""),
    lake: String(baseSheet?.provenance?.lake || ""),
    selectAliases: cols,
    selectColumns: cols,
    loadedRowCount: rowCount,
    hasWhere: whereSummary.hasWhere,
    whereText: whereSummary.text,
    querySummary: querySummaryParts.join(" · "),
    refine: {
      scope,
      sourceSheetId,
      sourceSheetLabel: String(baseSheet?.name || sourceSheetId),
      filters,
    },
  };
}

/** Collect finite numeric values from a column for statistics (coerces numeric strings). */
function columnNumericValuesForStats(rows, colKey) {
  const nums = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || typeof row !== "object") continue;
    const v = row[colKey];
    if (typeof v === "number" && Number.isFinite(v)) nums.push(v);
    else if (v != null && v !== "") {
      const n = typeof v === "string" ? Number(String(v).trim()) : Number(v);
      if (Number.isFinite(n)) nums.push(n);
    }
  }
  return nums;
}

/** Population standard deviation: sqrt( mean of squared deviations from mean ). */
function populationStandardDeviation(values) {
  if (!values.length) return null;
  const n = values.length;
  const mean = values.reduce((s, x) => s + x, 0) / n;
  const variance = values.reduce((s, x) => s + (x - mean) ** 2, 0) / n;
  return Math.sqrt(variance);
}

/** Single finite number from a cell for stats / row-wise math; otherwise null. */
function parseCellFiniteForStat(row, colKey) {
  if (!row || typeof row !== "object") return null;
  const v = row[colKey];
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (v == null || v === "") return null;
  const n = typeof v === "string" ? Number(String(v).trim()) : Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Population σ over a fixed window of consecutive rows ending at rowIndex (inclusive).
 * Returns null if the window is incomplete or any cell in the window is non-numeric.
 */
function rollingPopulationStdDevAtIndex(rows, colKey, rowIndex, windowSize) {
  if (!Number.isFinite(windowSize) || windowSize < 1) return null;
  const start = rowIndex - windowSize + 1;
  if (start < 0) return null;
  const vals = [];
  for (let j = start; j <= rowIndex; j++) {
    const n = parseCellFiniteForStat(rows[j], colKey);
    if (n == null) return null;
    vals.push(n);
  }
  return populationStandardDeviation(vals);
}

function bucketKeyForValue(value) {
  if (value == null || value === "") return "(empty)";
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "(empty)" : value.toISOString();
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

function niceBucketSize(rawSize) {
  const n = Number(rawSize);
  if (!Number.isFinite(n) || n <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(n));
  const scaled = n / power;
  const nice = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10;
  return nice * power;
}

function rawMathValue(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  const n = Number(text);
  return Number.isFinite(n) ? n : text;
}

function applyMathBinaryOp(op, a, b) {
  const left = Number(a);
  const right = Number(b);
  if (!Number.isFinite(left) || !Number.isFinite(right)) return null;
  if (op === "add") return left + right;
  if (op === "subtract") return left - right;
  if (op === "multiply") return left * right;
  if (op === "divide") return right === 0 ? null : left / right;
  return null;
}

function resolveMathOperand(row, operand) {
  const spec = operand && typeof operand === "object" ? operand : { kind: "raw", value: "" };
  if (spec.kind === "column") return row?.[spec.column];
  if (spec.kind === "operation") {
    const base = row?.[spec.column];
    const rhs = spec.operandKind === "column" ? row?.[spec.operandColumn] : rawMathValue(spec.operandValue);
    return applyMathBinaryOp(spec.op, base, rhs);
  }
  return rawMathValue(spec.value);
}

function evaluateIfElseExpression(row, expression) {
  const clauses = Array.isArray(expression?.clauses) ? expression.clauses : [];
  for (const clause of clauses) {
    if (!clause?.condition) continue;
    const left = row?.[clause.condition.leftColumn];
    const right = clause.condition.rightKind === "column"
      ? row?.[clause.condition.rightColumn]
      : clause.condition.rightValue;
    if (compareConditionValues(left, clause.condition.operator, right)) {
      return resolveMathOperand(row, clause.then);
    }
  }
  return resolveMathOperand(row, expression?.else);
}

const GridView = ({ startNew, fillViewport = false }) => {

    const contextStateV2 = useMyStateV2()
    const isDark = useHtmlDarkClass();
    const agThemeClass = isDark ? "ag-theme-balham-dark" : "ag-theme-balham";

    let connectedCols = contextStateV2?.connectedCols || []
    let setConnectedCols = contextStateV2?.setConnectedCols || []
    let connectedData = contextStateV2?.connectedData || []
    let setConnectedData = contextStateV2?.setConnectedData || []
    const replaceCurrentSheetData = contextStateV2?.replaceCurrentSheetData
    const addNewSheetAndActivate = contextStateV2?.addNewSheetAndActivate
    const setSheetData = contextStateV2?.setSheetData
    const setDataSheets = contextStateV2?.setDataSheets
    const setActiveSheetId = contextStateV2?.setActiveSheetId
    const setChartSheets = contextStateV2?.setChartSheets
    const addNewChartAndActivate = contextStateV2?.addNewChartAndActivate
    const setLoadedChartBuilderSnapshot = contextStateV2?.setLoadedChartBuilderSnapshot
    const setConnectHomeAnalyzeActive = contextStateV2?.setConnectHomeAnalyzeActive
    const requestConnectComposeScroll = contextStateV2?.requestConnectComposeScroll
    const liveStreamActions = contextStateV2?.liveStreamActions
    const setDataTypes = contextStateV2?.setDataTypes
    const dataTypes = contextStateV2?.dataTypes || {}
    let dataSheets = contextStateV2?.dataSheets || {}
    const activeSheetId = contextStateV2?.activeSheetId
    const activeSheet = activeSheetId ? dataSheets?.[activeSheetId] : null;
    const isProvenancePreviewSheet =
      (activeSheet?.storageMode === "provenance" && activeSheet?.rehydrationStatus !== "complete") ||
      (sheetHasQuantAthenaRecipe(activeSheet) && activeSheet?.rehydrationStatus !== "complete");
    const [rehydrateBusy, setRehydrateBusy] = useState(false);
    const connectDataLakePullState = contextStateV2?.connectDataLakePullState ?? {};
    const connectLargePullView = connectDataLakePullState.largePullView;
    const viewing = contextStateV2?.viewing;
    const connectHomeAnalyzeActive = !!contextStateV2?.connectHomeAnalyzeActive;
    const isConnectPullLoading =
        isConnectUserDataPullActive(connectDataLakePullState, {
          analyzeActive: connectHomeAnalyzeActive,
        }) &&
        (viewing === "connectDataHome" || connectHomeAnalyzeActive || fillViewport);
    const activeSheetRowCount = Array.isArray(activeSheet?.data) ? activeSheet.data.length : 0;
    const hasDisplayRows =
        (connectedData?.length ?? 0) > 0 || activeSheetRowCount > 0;
    const pullProgress = Number(connectDataLakePullState.progress) || 0;
    const isConnectAnalyzeViewport =
        fillViewport && connectHomeAnalyzeActive && viewing === "connectDataHome";
    const connectAwaitingSheetData =
        isConnectAnalyzeViewport && !hasDisplayRows && !connectDataLakePullState.error;
    const pullInFlight =
        isConnectPullLoading ||
        (!!connectDataLakePullState.label &&
            pullProgress > 0 &&
            pullProgress < 100);
    /** Never mask an already-loaded sheet with DuckDB boot / stale pull progress UI. */
    const isSheetLoading =
        rehydrateBusy ||
        (!connectLargePullView &&
            ((isConnectPullLoading && isConnectAnalyzeViewport) ||
                (!hasDisplayRows &&
                    (isConnectPullLoading || (connectAwaitingSheetData && pullInFlight)))));
    const sheetLoadingLabel =
        connectDataLakePullState.label || (rehydrateBusy ? "Reloading sheet…" : "Loading data…");
    const sheetLoadingProgress = rehydrateBusy ? pullProgress || 50 : pullProgress;
    const appendActiveSheetOperation = useCallback(
      (type, payload = {}) => {
        if (!activeSheetId || !setDataSheets) return;
        const op = createSheetOperation(type, payload);
        setDataSheets((prev) => appendSheetOperation(prev, activeSheetId, op));
      },
      [activeSheetId, setDataSheets],
    );

    const rehydrateActiveSheet = useCallback(async () => {
      if (!activeSheetId || !activeSheet) {
        toast.error("No active sheet to reload.");
        return;
      }

      const quantOp = findQuantAthenaOperation(activeSheet);
      if (quantOp) {
        setRehydrateBusy(true);
        try {
          const { rows, json } = await rehydrateQuantAthenaSheetAsync({
            sheet: activeSheet,
            sheetId: activeSheetId,
            dataSheets,
            operation: quantOp,
          });
          const fullRowCount = resolvePersistedFullRowCount(activeSheet, json?.rowCount ?? rows.length);
          setConnectedData?.(rows);
          setDataSheets?.((prev) => {
            const p = prev || {};
            const sheet = p[activeSheetId] || activeSheet;
            return {
              ...p,
              [activeSheetId]: {
                ...sheet,
                data: rows,
                storageMode: "inline",
                rehydrationStatus: "complete",
                rowCount: rows.length,
                fullRowCount,
                saveMeta: {
                  ...(sheet.saveMeta || {}),
                  fullRowCount,
                  truncated: false,
                  rehydratedAt: new Date().toISOString(),
                },
              },
            };
          });
          toast.success(`Reloaded ${rows.length.toLocaleString()} quant snapshot rows from Athena.`);
        } catch (e) {
          toast.error(e?.message || "Failed to reload quant sheet.");
        } finally {
          setRehydrateBusy(false);
        }
        return;
      }

      if (!activeSheet?.provenance) {
        toast.error("This sheet does not have saved Data Lake provenance.");
        return;
      }
      const sheetGraph = {};
      const safeName = (name, id) => {
        let t = String(name || id || "sheet").replace(/[^a-zA-Z0-9_]+/g, "_");
        if (/^[0-9]/.test(t)) t = `s_${t}`;
        const out = t.slice(0, 60);
        return /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(out) ? out : `sheet_${String(id).replace(/\W/g, "")}`.slice(0, 60);
      };
      const collectSheetGraph = (id) => {
        if (!id || sheetGraph[id]) return;
        const sheet = dataSheets?.[id];
        if (!sheet?.provenance) return;
        sheetGraph[id] = { name: safeName(sheet.name, id), provenance: sheet.provenance };
        for (const dep of sheet.provenance.serverSheetJoins || []) {
          if (dep?.targetSheetId) collectSheetGraph(dep.targetSheetId);
        }
      };
      collectSheetGraph(activeSheetId);
      setRehydrateBusy(true);
      try {
        const { rows, json } = await rehydrateSheetAsync({
          sheetId: activeSheetId,
          provenance: activeSheet.provenance,
          sheetGraph,
          sheet: activeSheet,
        });
        const partial = isPartialProvenanceReload(activeSheet, rows.length);
        const fullRowCount = resolvePersistedFullRowCount(activeSheet, json?.rowCount ?? rows.length);
        setConnectedData?.(rows);
        setDataSheets?.((prev) => {
          const p = prev || {};
          const sheet = p[activeSheetId] || activeSheet;
          return {
            ...p,
            [activeSheetId]: {
              ...sheet,
              data: rows,
              storageMode: partial ? "provenance" : "inline",
              rehydrationStatus: partial ? "preview" : "complete",
              rowCount: rows.length,
              fullRowCount,
              columns: Array.isArray(json?.columns) ? json.columns : sheet.columns,
              saveMeta: {
                ...(sheet.saveMeta || {}),
                fullRowCount,
                truncated: partial,
                rehydratedAt: new Date().toISOString(),
              },
            },
          };
        });
        if (json?.warning) toast.warning(json.warning);
        else if (partial) {
          toast.warning(
            `Loaded ${rows.length.toLocaleString()} of ${fullRowCount.toLocaleString()} rows. Save will keep the full query — not this partial reload.`,
          );
        } else toast.success("Reloaded full sheet data from saved query.");
      } catch (e) {
        toast.error(e?.message || "Failed to reload saved query.");
      } finally {
        setRehydrateBusy(false);
      }
    }, [activeSheet, activeSheetId, dataSheets, setConnectedData, setDataSheets]);

    const autoRehydrateAttemptedRef = useRef(new Set());
    useEffect(() => {
      if (!activeSheetId || !isProvenancePreviewSheet || rehydrateBusy) return;
      if (autoRehydrateAttemptedRef.current.has(activeSheetId)) return;
      autoRehydrateAttemptedRef.current.add(activeSheetId);
      void rehydrateActiveSheet();
    }, [activeSheetId, isProvenancePreviewSheet, rehydrateActiveSheet, rehydrateBusy]);
    
    const [columnName, setColumnName] = useState('');
    const [colAddOpen, setColAddOpen] = useState()
    const [gridExpanded, setGridExpanded] = useState()

    const [summarizeOpen, setSummarizeOpen] = useState(false);
    const [mathDialogOpen, setMathDialogOpen] = useState(false);
    const [ifElseDialogOpen, setIfElseDialogOpen] = useState(false);
    const [ifElseApplyState, setIfElseApplyState] = useState(EMPTY_MODAL_APPLY_STATE);
    const [bucketApplyState, setBucketApplyState] = useState(EMPTY_MODAL_APPLY_STATE);
    const [mathBaseCol, setMathBaseCol] = useState("");
    const [mathReferenceMode, setMathReferenceMode] = useState("row_wise");
    const [mathCurrentRowRef, setMathCurrentRowRef] = useState("current_row");
    const [mathOp, setMathOp] = useState("subtract");
    const [mathRelativeRowRef, setMathRelativeRowRef] = useState("prev_row");
    /** When true, relative column/summary is a single fixed value for every row. */
    const [mathReferenceValFixed, setMathReferenceValFixed] = useState(false);
    const [mathOutCol, setMathOutCol] = useState("");
    const [mathBasicColA, setMathBasicColA] = useState("");
    const [mathBasicColB, setMathBasicColB] = useState("");
    const [mathDestination, setMathDestination] = useState("current_sheet");
    const [mathDialogTab, setMathDialogTab] = useState("basic");
    const [summaryDraft, setSummaryDraft] = useState(() => createInitialSummaryDraft(null, []));
    const [multiSummaryDraft, setMultiSummaryDraft] = useState(() =>
      createInitialMultiSheetSummaryDraft(null),
    );
    /** When set, Apply updates this operation instead of appending a new one. */
    const [mathEditingOpId, setMathEditingOpId] = useState(null);
    const [quantBusy, setQuantBusy] = useState(false);
    const [quantCanSubmit, setQuantCanSubmit] = useState(false);
    const [mathFunctionType, setMathFunctionType] = useState("row_operation");
    const [mathAsPercent, setMathAsPercent] = useState(false);
    const [ifElseTabs, setIfElseTabs] = useState([]);
    const [activeIfElseTabId, setActiveIfElseTabId] = useState(null);
    const ifElseDialogInitializedRef = useRef(false);
    const [statsStdDevActive, setStatsStdDevActive] = useState(false);
    const [statsStdSourceCol, setStatsStdSourceCol] = useState("");
    const [statsStdOutCol, setStatsStdOutCol] = useState("");
    const [statsStdMode, setStatsStdMode] = useState("full"); // full | rolling
    const [statsRollCount, setStatsRollCount] = useState("4");
    const [statsCumsumActive, setStatsCumsumActive] = useState(false);
    const [statsCumsumSourceCol, setStatsCumsumSourceCol] = useState("");
    const [statsCumsumOutCol, setStatsCumsumOutCol] = useState("");
    const [statsBucketActive, setStatsBucketActive] = useState(false);
    const [statsBucketColumn, setStatsBucketColumn] = useState("");
    const [statsBucketOutputColumn, setStatsBucketOutputColumn] = useState("bucket");
    const [statsBucketSheetName, setStatsBucketSheetName] = useState("");
    const [statsBucketMode, setStatsBucketMode] = useState("category");
    const [statsBucketTimeInterval, setStatsBucketTimeInterval] = useState("day");
    const [statsBucketNumericSize, setStatsBucketNumericSize] = useState("");
    const [statsBucketPassthroughCols, setStatsBucketPassthroughCols] = useState(() => new Set());
    const [statsBucketGroupByCols, setStatsBucketGroupByCols] = useState(() => new Set());
    const [statsBucketAggregations, setStatsBucketAggregations] = useState([
      { id: "bucket-agg-1", type: "count", valueColumn: "", weightColumn: "", denominatorColumn: "", outputColumn: "count", filterEnabled: false, filterColumn: "", filterOperator: "=", filterValue: "" },
    ]);
    const [bucketTabs, setBucketTabs] = useState([]);
    const [activeBucketTabId, setActiveBucketTabId] = useState(null);
    const bucketPanelInitializedRef = useRef(false);

    // Combine Sheets (client-side join across already-loaded sheets)
    const [combineSheetsDialogOpen, setCombineSheetsDialogOpen] = useState(false);
    const [combineJoinType, setCombineJoinType] = useState("inner"); // inner | left | right | full | cross
    const [combineLeftSheetId, setCombineLeftSheetId] = useState(null);
    const [combineRightSheetId, setCombineRightSheetId] = useState(null);
    const [combineLeftKeyCol, setCombineLeftKeyCol] = useState("");
    const [combineRightKeyCol, setCombineRightKeyCol] = useState("");
    const [combineMergeMode, setCombineMergeMode] = useState("browser"); // browser | athena
    const [combineDestination, setCombineDestination] = useState("new_sheet"); // replace | new_sheet
    const [combineOutputName, setCombineOutputName] = useState("");
    const [combineBusy, setCombineBusy] = useState(false);
    const [combineProgress, setCombineProgress] = useState(0);
    const [combineProgressLabel, setCombineProgressLabel] = useState("");

    // Remove duplicates (row-level)
    const [removeDupsDialogOpen, setRemoveDupsDialogOpen] = useState(false);
    const [sheetPropsDialogOpen, setSheetPropsDialogOpen] = useState(false);
    const [editingColIndex, setEditingColIndex] = useState(null);
    const [editingColName, setEditingColName] = useState("");

    useEffect(() => {
      if (!sheetPropsDialogOpen) {
        setEditingColIndex(null);
        setEditingColName("");
      }
    }, [sheetPropsDialogOpen]);

    /** Refine / filter current sheet (preview) or re-query full lake via provenance CTE (Athena). */
    const [refineQueryOpen, setRefineQueryOpen] = useState(false);
    const [refineScope, setRefineScope] = useState("preview"); // preview | athena
    const [refineDestination, setRefineDestination] = useState("replace"); // replace | new_sheet
    const [refineNewSheetName, setRefineNewSheetName] = useState("");
    const [refineSelectedCols, setRefineSelectedCols] = useState(() => new Set());
    const [refineWhereClauses, setRefineWhereClauses] = useState([]);
    const [refineBusy, setRefineBusy] = useState(false);
    const [refineProgress, setRefineProgress] = useState(0);
    const [refineProgressLabel, setRefineProgressLabel] = useState("");
    const [sheetJsonViewerOpen, setSheetJsonViewerOpen] = useState(false);
    const [sheetJsonVisibleRows, setSheetJsonVisibleRows] = useState(SHEET_JSON_INITIAL_ROWS);
    const [sheetJsonAppending, setSheetJsonAppending] = useState(false);
    const [sheetJsonEditing, setSheetJsonEditing] = useState(false);
    const [sheetJsonDraft, setSheetJsonDraft] = useState("");
    const [sheetJsonEditError, setSheetJsonEditError] = useState("");

    const sheetColumnsForProps = useMemo(() => {
      const row0 = Array.isArray(connectedData) && connectedData.length ? connectedData[0] : null;
      if (!row0 || typeof row0 !== "object") return [];
      return Object.keys(row0)
        .filter((k) => k !== "_origIndex")
        .sort();
    }, [connectedData]);

    const resetSheetJsonEditState = useCallback(() => {
      setSheetJsonEditing(false);
      setSheetJsonDraft("");
      setSheetJsonEditError("");
    }, []);

    const handleSheetJsonViewerOpenChange = useCallback((open) => {
      setSheetJsonViewerOpen(open);
      setSheetJsonVisibleRows(SHEET_JSON_INITIAL_ROWS);
      setSheetJsonAppending(false);
      if (!open) resetSheetJsonEditState();
    }, [resetSheetJsonEditState]);

    useEffect(() => {
      setSheetJsonVisibleRows(SHEET_JSON_INITIAL_ROWS);
      setSheetJsonAppending(false);
      resetSheetJsonEditState();
    }, [activeSheetId, resetSheetJsonEditState]);

    const activeSheetRowsForJson = Array.isArray(connectedData) ? connectedData : [];
    const sheetJsonLoadedCount = Math.min(sheetJsonVisibleRows, activeSheetRowsForJson.length);
    const sheetJsonLoadPct = activeSheetRowsForJson.length
      ? Math.round((sheetJsonLoadedCount / activeSheetRowsForJson.length) * 100)
      : 100;
    const visibleSheetJsonRows = useMemo(
      () => activeSheetRowsForJson.slice(0, sheetJsonLoadedCount),
      [activeSheetRowsForJson, sheetJsonLoadedCount],
    );
    const loadMoreSheetJsonRows = useCallback(() => {
      if (!sheetJsonViewerOpen || sheetJsonAppending) return;
      setSheetJsonAppending(true);
      window.setTimeout(() => {
        setSheetJsonVisibleRows((prev) => Math.min(activeSheetRowsForJson.length, prev + SHEET_JSON_CHUNK_ROWS));
        setSheetJsonAppending(false);
      }, 0);
    }, [sheetJsonViewerOpen, sheetJsonAppending, activeSheetRowsForJson.length]);
    const handleSheetJsonScroll = useCallback(
      (event) => {
        const el = event.currentTarget;
        if (!el || sheetJsonLoadedCount >= activeSheetRowsForJson.length) return;
        if (el.scrollTop + el.clientHeight >= el.scrollHeight - 120) {
          loadMoreSheetJsonRows();
        }
      },
      [activeSheetRowsForJson.length, loadMoreSheetJsonRows, sheetJsonLoadedCount],
    );
    const copySheetJson = useCallback(async () => {
      const text = sheetJsonEditing ? sheetJsonDraft : serializeRowsAsJson(activeSheetRowsForJson);
      if (!String(text || "").trim()) {
        toast.error("No sheet data to copy.");
        return;
      }
      try {
        await navigator.clipboard.writeText(text);
        toast.success("Sheet JSON copied");
      } catch (e) {
        toast.error("Could not copy JSON");
      }
    }, [activeSheetRowsForJson, sheetJsonDraft, sheetJsonEditing]);
    const downloadSheetJson = useCallback(() => {
      const text = sheetJsonEditing ? sheetJsonDraft : serializeRowsAsJson(activeSheetRowsForJson);
      if (!String(text || "").trim()) {
        toast.error("No sheet data to download.");
        return;
      }
      const blob = new Blob([text], { type: "application/json;charset=utf-8;" });
      const nm =
        activeSheetId && dataSheets?.[activeSheetId]?.name
          ? String(dataSheets[activeSheetId].name).replace(/[^a-z0-9-_]+/gi, "-").replace(/^-+|-+$/g, "")
          : "sheet";
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${nm || "sheet"}-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Sheet JSON downloaded");
    }, [activeSheetRowsForJson, activeSheetId, dataSheets, sheetJsonDraft, sheetJsonEditing]);

    const startSheetJsonEdit = useCallback(() => {
      setSheetJsonDraft(serializeRowsAsJson(activeSheetRowsForJson));
      setSheetJsonEditError("");
      setSheetJsonEditing(true);
    }, [activeSheetRowsForJson]);

    const cancelSheetJsonEdit = useCallback(() => {
      setSheetJsonEditing(false);
      setSheetJsonDraft("");
      setSheetJsonEditError("");
    }, []);

    const applySheetJsonDraft = useCallback(() => {
      if (!activeSheetId || !setDataSheets) {
        toast.error("No active sheet to update.");
        return;
      }
      let parsed;
      try {
        parsed = parseJsonRows(sheetJsonDraft);
      } catch (e) {
        const message = e?.message || "Invalid JSON.";
        setSheetJsonEditError(message);
        toast.error(message);
        return;
      }
      const cleaned = parsed.map(stripInternalGridFields);
      const operation = createSheetOperation("manual.sheet.replace", { rows: cleaned });
      setDataSheets((prev) => {
        const sheets = prev || {};
        const sheet = sheets[activeSheetId] || { name: "Sheet 1", data: [] };
        const coerced = coerceDataTypes(cleaned);
        const data = orderSheetRowsByDataTypes(coerced, sheet.dataTypes);
        const sourceKeys = data[0] && typeof data[0] === "object" ? Object.keys(data[0]) : [];
        const overlay = buildUserRowOverlay(data, sourceKeys);
        const nextSheets = {
          ...sheets,
          [activeSheetId]: {
            ...sheet,
            data,
            userRowOverlay: overlay,
            rowCount: data.length,
            saveMeta: {
              ...(sheet.saveMeta && typeof sheet.saveMeta === "object" ? sheet.saveMeta : {}),
              persistRows: true,
            },
          },
        };
        return appendSheetOperation(nextSheets, activeSheetId, operation);
      });
      setSheetJsonEditing(false);
      setSheetJsonDraft("");
      setSheetJsonEditError("");
      setSheetJsonVisibleRows(SHEET_JSON_INITIAL_ROWS);
      toast("Data updated. Chart updated!", { duration: 5000 });
    }, [activeSheetId, setDataSheets, sheetJsonDraft]);

    const getColField = (col) => (col && typeof col === "object" && "field" in col ? col.field : col);
    const setColField = (col, nextField) =>
      col && typeof col === "object" && "field" in col ? { ...col, field: nextField } : nextField;

    const convertDataType = (data, column, newType) => {
      return (data || []).map((row) => {
        let newValue = row?.[column];
        switch (newType) {
          case "number":
          case "id":
          case "_id":
            newValue = parseNumberTypedCell(newValue);
            break;
          case "boolean":
            newValue = Boolean(newValue);
            break;
          case "dateString":
            newValue = new Date(newValue).toISOString();
            break;
          case "object":
            try {
              newValue = JSON.parse(newValue);
            } catch {
              newValue = null;
            }
            break;
          case "text":
          default:
            newValue = String(newValue);
            break;
        }
        return { ...row, [column]: newValue };
      });
    };

    const handleDeleteColumn = (index) => {
      const col = connectedCols?.[index];
      const colName = String(getColField(col) || "");
      if (!colName) return;

      const nextCols = (connectedCols || []).filter((_, colIndex) => colIndex !== index);
      setConnectedCols?.(nextCols);

      setConnectedData?.((prevData) =>
        (prevData || []).map((item) => {
          const newItem = { ...(item || {}) };
          delete newItem[colName];
          return newItem;
        }),
      );

      if (setDataTypes) {
        setDataTypes((prevTypes) => {
          const newTypes = { ...(prevTypes || {}) };
          delete newTypes[colName];
          return newTypes;
        });
      }

      if (editingColIndex === index) {
        setEditingColIndex(null);
        setEditingColName("");
      }
      if (activeSheetId && setDataSheets) {
        setDataSheets((prev) => recordSheetColumnDeletion(prev, activeSheetId, colName));
      } else {
        appendActiveSheetOperation("delete.column", { column: colName });
      }
      toast(`Column "${colName}" deleted!`, { duration: 5000 });
    };

    const handleSaveColumnName = (index) => {
      const col = connectedCols?.[index];
      const oldColName = String(getColField(col) || "");
      const nextName = String(editingColName || "").trim();

      if (!oldColName || !nextName) return;
      if (nextName === oldColName) {
        setEditingColIndex(null);
        setEditingColName("");
        return;
      }

      const existing = new Set((connectedCols || []).map((c) => String(getColField(c) || "")));
      if (existing.has(nextName)) {
        toast(`Column "${nextName}" already exists.`, { duration: 5000 });
        return;
      }

      const nextCols = (connectedCols || []).map((c, colIndex) =>
        colIndex === index ? setColField(c, nextName) : c,
      );
      setConnectedCols?.(nextCols);

      setConnectedData?.((prevData) =>
        (prevData || []).map((item) => {
          const newItem = { ...(item || {}) };
          newItem[nextName] = newItem[oldColName];
          delete newItem[oldColName];
          return newItem;
        }),
      );

      if (setDataTypes) {
        setDataTypes((prevTypes) => {
          const newTypes = { ...(prevTypes || {}) };
          newTypes[nextName] = newTypes[oldColName] || "text";
          delete newTypes[oldColName];
          return newTypes;
        });
      }

      setEditingColIndex(null);
      setEditingColName("");
      appendActiveSheetOperation("rename.column", { from: oldColName, to: nextName });
      toast(`Column name updated to "${nextName}"`, { duration: 5000 });
    };

    const handleTypeChange = (index, newType) => {
      const col = connectedCols?.[index];
      const colName = String(getColField(col) || "");
      if (!colName) return;

      const normalizedType = isSheetIdDataType(newType) ? SHEET_ID_DATA_TYPE : newType;
      let updatedData = convertDataType(connectedData, colName, normalizedType);
      let repairedBandIds = false;
      if (isSheetIdDataType(normalizedType)) {
        // Band sheets: re-stamp id from band-definition order so charts follow volume = 0 → 0, …
        const hasBandCol = (updatedData || []).some(
          (row) => row && typeof row === "object" && row.band != null && String(row.band).trim() !== "",
        );
        if (colName === "id" && hasBandCol) {
          updatedData = assignVolumeBandPresetOrderIds(updatedData, "band", "volume");
          repairedBandIds = true;
        }
        updatedData = sortRowsByIdColumn(updatedData, colName);
      }
      const nextTypes = {
        ...(dataTypes || {}),
        [colName]: normalizedType,
      };

      if (setDataTypes) {
        setDataTypes(nextTypes);
      }

      if (activeSheetId && setDataSheets) {
        // Single sheet patch so data + dataTypes don't race (both use setDataSheets).
        setDataSheets((prev) => {
          const sheet = prev?.[activeSheetId] || { name: "Sheet 1", data: [] };
          return {
            ...prev,
            [activeSheetId]: {
              ...sheet,
              data: coerceDataTypes(updatedData),
              dataTypes: {
                ...(sheet.dataTypes || {}),
                ...nextTypes,
              },
            },
          };
        });
      } else {
        setConnectedData?.(updatedData);
      }

      appendActiveSheetOperation("cast.column", { column: colName, dataType: normalizedType });
      toast(
        isSheetIdDataType(normalizedType)
          ? repairedBandIds
            ? `Column "id" typed as _id — ids reset to band order (volume = 0 → 0, …).`
            : `Column "${colName}" typed as _id — rows stay ordered by this column.`
          : `Column "${colName}" type updated to "${normalizedType}"`,
        { duration: 5000 },
      );
    };

    const onDragEnd = (result) => {
      if (!result.destination) return;
      const reorderedCols = Array.from(connectedCols || []);
      const [removed] = reorderedCols.splice(result.source.index, 1);
      reorderedCols.splice(result.destination.index, 0, removed);
      setConnectedCols?.(reorderedCols);
    };

    const [filterState, setFilterState] = useState({
      dateColumn: null,
      dateFrom: '',
      dateTo: '',
      sortKey: null,
      sortDir: 'asc',
      categoryFilters: {},
    });

    const colKeys = useMemo(() => getColKeys(connectedCols), [connectedCols]);

    const sheetColumnNamesForMath = useMemo(() => {
      const row = Array.isArray(connectedData) && connectedData.length ? connectedData[0] : null;
      if (!row || typeof row !== "object") return [];
      return Object.keys(row)
        .filter((k) => k !== "_origIndex")
        .sort();
    }, [connectedData]);

    const mathSheetColumnGroups = useMemo(
      () => buildWorkspaceSheetColumnGroups(dataSheets, activeSheetId),
      [dataSheets, activeSheetId],
    );

    const mathOperandColumnValues = useMemo(
      () => workspaceSheetColumnOperandValues(dataSheets, activeSheetId),
      [dataSheets, activeSheetId],
    );

    const nextFreeResultColumnName = useCallback(() => {
      const existing = new Set(sheetColumnNamesForMath);
      let n = 1;
      while (existing.has(`resultCol${n}`)) n += 1;
      return `resultCol${n}`;
    }, [sheetColumnNamesForMath]);

    const summaryConfig = activeSheet?.summaryConfig || null;
    const summaryComputed = useMemo(
      () => computeSummaryRow(Array.isArray(connectedData) ? connectedData : [], summaryConfig),
      [connectedData, summaryConfig],
    );
    const summaryNamedValues = summaryComputed.namedValues || {};
    const workspaceSummaryRefs = useMemo(
      () => collectWorkspaceSummaryRefs({ dataSheets, activeSheetId }),
      [dataSheets, activeSheetId],
    );
    const summarySelectOptions = workspaceSummaryRefs.options;
    const mathSummaryNamedValues = workspaceSummaryRefs.namedValues;
    const summaryRefDisplayLabel = useCallback(
      (key) => {
        const k = String(key || "");
        const hit = summarySelectOptions.find((opt) => opt.value === k);
        if (hit?.label) return hit.label.replace(/^Σ\s*/, "");
        return summaryRefOutputName(k) || "summary";
      },
      [summarySelectOptions],
    );

    const formatMathOperandLabel = useCallback(
      (key) =>
        mathOperandDisplayLabel(key, {
          dataSheets,
          activeSheetId,
          summaryRefDisplayLabel,
        }),
      [dataSheets, activeSheetId, summaryRefDisplayLabel],
    );

    const showSummaryPane =
      summaryConfig?.destination === "this_view" &&
      Array.isArray(summaryConfig?.metrics) &&
      summaryConfig.metrics.length > 0 &&
      summaryComputed.columns.length > 0;

    const summaryColumnDefs = useMemo(
      () =>
        (summaryComputed.columns || []).map((field) => ({
          field,
          headerName: field,
          cellDataType: "number",
          editable: false,
          flex: 1,
          minWidth: 120,
        })),
      [summaryComputed.columns],
    );

    const resolveMathOperand = useCallback(
      (row, key, rowIndex = -1) => {
        const k = String(key || "").trim();
        if (!k) return 0;
        if (isSummaryRefKey(k)) {
          const v =
            mathSummaryNamedValues[k] ??
            summaryNamedValues[k] ??
            summaryNamedValues[summaryRefOutputName(k)];
          return Number.isFinite(v) ? v : 0;
        }
        if (Object.prototype.hasOwnProperty.call(summaryNamedValues, k) && summaryConfig?.metrics?.some((m) => m.outputName === k)) {
          const v = summaryNamedValues[k];
          return Number.isFinite(v) ? v : 0;
        }
        const scoped = resolveScopedFiniteNumber({
          dataSheets,
          activeSheetId,
          rowIndex,
          row,
          key: k,
        });
        if (scoped != null) return scoped;
        const n = Number(row?.[k]);
        return Number.isFinite(n) ? n : 0;
      },
      [mathSummaryNamedValues, summaryNamedValues, summaryConfig, dataSheets, activeSheetId],
    );

    const sheetMathEquations = useMemo(() => listSheetEquations(activeSheet), [activeSheet]);

    const startNewMathOperation = useCallback(() => {
      setMathEditingOpId(null);
      setMathDialogTab("basic");
      setMathFunctionType("row_operation");
      setMathOp("subtract");
      setMathOutCol(nextFreeResultColumnName());
      setMathBasicColA(mathOperandColumnValues[0] || "");
      setMathBasicColB(mathOperandColumnValues[1] || mathOperandColumnValues[0] || "");
      setMathBaseCol(mathOperandColumnValues[0] || "");
      setMathRelativeRowRef("prev_row");
      setMathReferenceValFixed(false);
      setStatsStdDevActive(false);
      setStatsCumsumActive(false);
      setStatsBucketActive(false);
      setMathAsPercent(false);
      setSummaryDraft(createInitialSummaryDraft(null, sheetColumnNamesForMath));
      setMultiSummaryDraft(createInitialMultiSheetSummaryDraft(null));
    }, [nextFreeResultColumnName, sheetColumnNamesForMath, mathOperandColumnValues]);

    /** Append a math op, or replace the one being edited in the math dialog. */
    const commitActiveSheetMathOperation = useCallback(
      (operation) => {
        if (!activeSheetId || !setDataSheets || !operation) return;
        const editingId = mathEditingOpId;
        setDataSheets((prev) => {
          if (editingId) {
            return replaceSheetOperation(prev, activeSheetId, editingId, operation);
          }
          return appendSheetOperation(prev, activeSheetId, operation);
        });
        setMathEditingOpId(null);
      },
      [activeSheetId, setDataSheets, mathEditingOpId],
    );

    const mathPanelEquations = useMemo(
      () => sheetMathEquations.filter((e) => e?.type !== "compose.equation"),
      [sheetMathEquations],
    );

    const openMathEquationEntry = useCallback(
      (req) => {
        if (!req) return;
        if (req.sheetId && activeSheetId && String(req.sheetId) !== String(activeSheetId)) {
          return;
        }

        const op = req.op && typeof req.op === "object" ? req.op : null;
        const type = String(req.type || op?.type || "");
        const opId = op?.id != null ? String(op.id) : req.id != null ? String(req.id) : null;

        if (type === "summary.row") {
          const cfg =
            op?.summaryConfig ||
            op?.payload?.summaryConfig ||
            activeSheet?.summaryConfig ||
            null;
          setSummaryDraft(createInitialSummaryDraft(cfg, sheetColumnNamesForMath));
          setMathDialogTab("summary");
          setMathEditingOpId(opId);
          setMathDialogOpen(true);
          return;
        }

        if (type === "summary.multi_sheet") {
          const cfg =
            op?.multiSheetSummaryConfig ||
            op?.payload?.multiSheetSummaryConfig ||
            activeSheet?.multiSheetSummaryConfig ||
            null;
          setMultiSummaryDraft(createInitialMultiSheetSummaryDraft(cfg));
          setMathDialogTab("multi_summary");
          setMathEditingOpId(opId);
          setMathDialogOpen(true);
          return;
        }

        if (type === "compose.equation") {
          toast.message("Compose equations are edited in the query builder, not sheet math.");
          return;
        }

        if (type === "bucket.sheet" || type === "band.sheet") {
          setMathDialogTab("stats");
          setStatsStdDevActive(false);
          setStatsCumsumActive(false);
          setStatsBucketActive(true);
          setMathEditingOpId(opId);
          setMathDialogOpen(true);
          return;
        }

        if (type.startsWith("quant.")) {
          setMathDialogTab("quant");
          setMathEditingOpId(opId);
          setMathDialogOpen(true);
          return;
        }

        if (type === "computed.column" && op) {
          const expr = op.expression || op.payload?.expression || {};
          const kind = String(expr.kind || "");
          const outCol = String(op.column || op.payload?.column || "").trim();
          setMathEditingOpId(opId);

          if (kind === "if-else") {
            const tab = ifElseTabFromOperation(op);
            if (tab) {
              setIfElseTabs([tab]);
              setActiveIfElseTabId(tab.id);
              setIfElseDialogOpen(true);
            } else {
              toast.error("Could not open if/else editor for this equation.");
            }
            return;
          }

          if (kind === "manual-empty-column") {
            setSheetPropsDialogOpen(true);
            toast.message(
              outCol
                ? `Column "${outCol}" — rename or set type in Sheet Properties.`
                : "Open Sheet Properties to edit columns.",
            );
            return;
          }

          if (kind === "standard-deviation") {
            setMathDialogTab("stats");
            setStatsBucketActive(false);
            setStatsCumsumActive(false);
            setStatsStdDevActive(true);
            setStatsStdSourceCol(String(expr.sourceColumn || ""));
            setStatsStdOutCol(outCol);
            setStatsStdMode(expr.mode === "rolling" ? "rolling" : "full");
            if (expr.window != null) setStatsRollCount(String(expr.window));
            setMathDialogOpen(true);
            return;
          }

          if (kind === "cumulative-sum") {
            setMathDialogTab("stats");
            setStatsBucketActive(false);
            setStatsStdDevActive(false);
            setStatsCumsumActive(true);
            setStatsCumsumSourceCol(String(expr.sourceColumn || ""));
            setStatsCumsumOutCol(outCol);
            setMathDialogOpen(true);
            return;
          }

          if (kind === "relative-row") {
            setMathDialogTab("functions");
            setMathFunctionType("row_operation");
            setMathReferenceMode("row_wise");
            setMathCurrentRowRef("current_row");
            setMathBaseCol(String(expr.baseColumn || ""));
            setMathOp(String(expr.op || "subtract"));
            setMathRelativeRowRef(String(expr.rowRef || "prev_row"));
            setMathOutCol(outCol);
            setMathAsPercent(Boolean(expr.asPercent));
            setMathReferenceValFixed(
              Boolean(expr.referenceValFixed) ||
                expr.rowRefKind === "fixed" ||
                expr.rowRefKind === "summary",
            );
            setMathDialogOpen(true);
            return;
          }

          if (kind === "binary") {
            const asPct = Boolean(expr.asPercent);
            if (asPct) {
              setMathDialogTab("functions");
              setMathFunctionType("column");
            } else {
              setMathDialogTab("basic");
              setMathFunctionType("row_operation");
            }
            setMathOp(String(expr.op || "add"));
            setMathBasicColA(String(expr.leftColumn || ""));
            setMathBasicColB(String(expr.rightColumn || ""));
            setMathOutCol(outCol);
            setMathAsPercent(asPct);
            setMathDialogOpen(true);
            return;
          }

          setMathDialogTab("basic");
          setMathOutCol(outCol);
          setMathDialogOpen(true);
          return;
        }

        toast.message("No editor available for this equation yet.");
      },
      [activeSheetId, activeSheet?.summaryConfig, activeSheet?.multiSheetSummaryConfig, sheetColumnNamesForMath],
    );

    useEffect(() => {
      if (!mathDialogOpen) return;
      if (mathDialogTab === "summary" && !mathEditingOpId) {
        setSummaryDraft(createInitialSummaryDraft(activeSheet?.summaryConfig, sheetColumnNamesForMath));
      }
      if (mathDialogTab === "multi_summary" && !mathEditingOpId) {
        setMultiSummaryDraft(
          createInitialMultiSheetSummaryDraft(activeSheet?.multiSheetSummaryConfig || null),
        );
      }
    }, [
      mathDialogOpen,
      mathDialogTab,
      activeSheet?.summaryConfig,
      activeSheet?.multiSheetSummaryConfig,
      sheetColumnNamesForMath,
      mathEditingOpId,
    ]);

    useEffect(() => {
      return subscribeSheetEquationEdit((req) => openMathEquationEntry(req));
    }, [openMathEquationEntry]);

    const lastSummarySyncRef = useRef({});
    useEffect(() => {
      if (!setDataSheets || !dataSheets) return;
      const patches = {};
      for (const [sid, sheet] of Object.entries(dataSheets)) {
        const cfg = sheet?.summaryConfig;
        if (!cfg || cfg.destination !== "new_sheet" || !cfg.linkedSheetId) continue;
        if (!Array.isArray(cfg.metrics) || !cfg.metrics.length) continue;
        const { row, columns } = computeSummaryRow(Array.isArray(sheet.data) ? sheet.data : [], cfg);
        const sig = `${sid}:${columns.map((c) => `${c}=${row[c]}`).join("|")}`;
        if (lastSummarySyncRef.current[sid] === sig) continue;
        lastSummarySyncRef.current[sid] = sig;
        patches[cfg.linkedSheetId] = { row, sourceId: sid };
      }
      const linkedIds = Object.keys(patches);
      if (!linkedIds.length) return;
      setDataSheets((prev) => {
        let changed = false;
        const next = { ...(prev || {}) };
        for (const [lid, { row }] of Object.entries(patches)) {
          if (!next[lid]) continue;
          next[lid] = { ...next[lid], data: [row], summaryRow: row };
          changed = true;
        }
        return changed ? next : prev;
      });
    }, [dataSheets, setDataSheets]);

    const lastMultiSummarySyncRef = useRef({});
    useEffect(() => {
      if (!setDataSheets || !dataSheets) return;
      /** @type {Record<string, { rows: object[]; metricColumns: string[] }>} */
      const patches = {};
      for (const [sid, sheet] of Object.entries(dataSheets)) {
        const cfg = sheet?.multiSheetSummaryConfig;
        if (!cfg || !Array.isArray(cfg.sourceSheetIds) || !cfg.sourceSheetIds.length) continue;
        if (!Array.isArray(cfg.metrics) || !cfg.metrics.length) continue;
        const resultId = String(cfg.resultSheetId || sid);
        if (resultId !== sid) continue;
        const recomputed = recomputeMultiSheetSummaryWithHistory(dataSheets, sid, sheet);
        if (!recomputed || recomputed.errors.length) continue;
        const sig = multiSheetSummarySyncFingerprint(
          recomputed.rows,
          recomputed.metricColumns,
          recomputed.followOnOperations,
        );
        if (lastMultiSummarySyncRef.current[sid] === sig) continue;
        lastMultiSummarySyncRef.current[sid] = sig;
        patches[sid] = { rows: recomputed.rows, metricColumns: recomputed.metricColumns };
      }
      if (!Object.keys(patches).length) return;
      setDataSheets((prev) => {
        let changed = false;
        const next = { ...(prev || {}) };
        for (const [rid, { rows, metricColumns }] of Object.entries(patches)) {
          if (!next[rid]) continue;
          const followCols = rows[0] && typeof rows[0] === "object"
            ? Object.keys(rows[0]).filter(
                (c) =>
                  c &&
                  !c.startsWith("_") &&
                  c !== "sheet" &&
                  c !== "source_sheet_id" &&
                  !metricColumns.includes(c),
              )
            : [];
          next[rid] = {
            ...next[rid],
            data: rows,
            dataTypes: {
              ...(next[rid].dataTypes || {}),
              ...Object.fromEntries(metricColumns.map((c) => [c, "number"])),
              ...Object.fromEntries(followCols.map((c) => [c, next[rid].dataTypes?.[c] || "number"])),
            },
          };
          changed = true;
        }
        return changed ? next : prev;
      });
    }, [dataSheets, setDataSheets]);

    const applySummaryRow = useCallback(() => {
      const rows = Array.isArray(connectedData) ? connectedData : [];
      if (!rows.length) {
        toast.error("Load sheet data before building a summary row.");
        return;
      }
      const config = normalizeSummaryConfig(summaryDraft);
      if (!config.metrics.length) {
        toast.error("Add at least one summary metric.");
        return;
      }
      for (const m of config.metrics) {
        if (!String(m.outputName || "").trim()) {
          toast.error("Each metric needs an output column name.");
          return;
        }
        if (m.op !== "binary" && m.op !== "if_else" && m.op !== "count" && !m.columns.length) {
          toast.error(`Metric "${m.outputName}" needs a source column.`);
          return;
        }
      }
      const computed = computeSummaryRow(rows, config);
      if (computed.errors.length) {
        toast.error(computed.errors[0]);
        return;
      }
      const operation = createSheetOperation("summary.row", {
        ...(mathEditingOpId ? { id: mathEditingOpId } : {}),
        summaryConfig: config,
        outputs: computed.columns,
      });

      if (config.destination === "new_sheet" && !mathEditingOpId) {
        const sheetName = `Summary · ${String(activeSheet?.name || activeSheetId || "sheet")}`.slice(0, 80);
        addNewSheetAndActivate?.((newId) => {
          setSheetData?.(newId, [computed.row]);
          setDataSheets?.((prev) => {
            const p = prev || {};
            const source = p[activeSheetId] || { name: "Sheet 1", data: rows };
            const linked = p[newId];
            if (!linked) return prev;
            const nextConfig = {
              ...config,
              linkedSheetId: newId,
              sourceSheetId: activeSheetId,
            };
            return {
              ...p,
              [activeSheetId]: {
                ...source,
                summaryConfig: nextConfig,
                summaryRow: computed.row,
                operationHistory: [
                  ...(Array.isArray(source.operationHistory) ? source.operationHistory : []),
                  operation,
                ],
              },
              [newId]: {
                ...linked,
                name: sheetName,
                data: [computed.row],
                summaryRow: computed.row,
                sourceSheetId: activeSheetId,
                dataTypes: Object.fromEntries(computed.columns.map((c) => [c, "number"])),
                operationHistory: [
                  ...(Array.isArray(linked.operationHistory) ? linked.operationHistory : []),
                  operation,
                ],
              },
            };
          });
        });
        toast.success("Created summary sheet.");
        setMathEditingOpId(null);
        setMathDialogOpen(false);
      } else {
        if (!activeSheetId || !setDataSheets) {
          toast.error("No active sheet.");
          return;
        }
        const wasEditing = Boolean(mathEditingOpId);
        setDataSheets((prev) => {
          const sheet = prev?.[activeSheetId] || { name: "Sheet 1", data: rows };
          const nextConfig = { ...config, linkedSheetId: null, sourceSheetId: activeSheetId };
          const base = {
            ...prev,
            [activeSheetId]: {
              ...sheet,
              summaryConfig: nextConfig,
              summaryRow: computed.row,
            },
          };
          if (mathEditingOpId) {
            return replaceSheetOperation(base, activeSheetId, mathEditingOpId, operation);
          }
          return appendSheetOperation(base, activeSheetId, operation);
        });
        toast.success(wasEditing ? "Summary row updated." : "Summary row added under this sheet.");
        startNewMathOperation();
        setMathDialogOpen(false);
      }
    }, [
      connectedData,
      summaryDraft,
      activeSheet,
      activeSheetId,
      mathEditingOpId,
      addNewSheetAndActivate,
      setSheetData,
      setDataSheets,
      startNewMathOperation,
    ]);

    const clearSummaryRow = useCallback(() => {
      if (!activeSheetId || !setDataSheets) return;
      setDataSheets((prev) => {
        const sheet = prev?.[activeSheetId];
        if (!sheet) return prev;
        const { summaryConfig: _sc, summaryRow: _sr, ...rest } = sheet;
        return { ...prev, [activeSheetId]: { ...rest, summaryConfig: null, summaryRow: null } };
      });
      toast("Summary row cleared");
    }, [activeSheetId, setDataSheets]);

    const applyMultiSheetSummary = useCallback(() => {
      const config = normalizeMultiSheetSummaryConfig(multiSummaryDraft);
      if (!config.sourceSheetIds.length) {
        toast.error("Select at least one sheet.");
        return;
      }
      if (!config.metrics.length) {
        toast.error("Add at least one summary column.");
        return;
      }
      for (const m of config.metrics) {
        if (!String(m.outputName || "").trim()) {
          toast.error("Each column needs a label.");
          return;
        }
        if (m.op !== "count_rows" && !String(m.column || "").trim()) {
          toast.error(`Column "${m.outputName}" needs a source column.`);
          return;
        }
      }
      const computed = computeMultiSheetSummary(dataSheets, config);
      if (computed.errors.length) {
        toast.error(computed.errors[0]);
        return;
      }
      if (!computed.rows.length) {
        toast.error("No rows were produced.");
        return;
      }

      const operation = createSheetOperation("summary.multi_sheet", {
        ...(mathEditingOpId ? { id: mathEditingOpId } : {}),
        multiSheetSummaryConfig: config,
        outputs: computed.metricColumns,
      });

      if (mathEditingOpId && activeSheetId && activeSheet?.multiSheetSummaryConfig) {
        const wasEditing = true;
        setDataSheets?.((prev) => {
          const sheet = prev?.[activeSheetId];
          if (!sheet) return prev;
          const nextConfig = { ...config, resultSheetId: activeSheetId };
          const base = {
            ...(prev || {}),
            [activeSheetId]: {
              ...sheet,
              multiSheetSummaryConfig: nextConfig,
              dataTypes: {
                ...(sheet.dataTypes || {}),
                ...Object.fromEntries(computed.metricColumns.map((c) => [c, "number"])),
              },
            },
          };
          const withOp = replaceSheetOperation(base, activeSheetId, mathEditingOpId, {
            ...operation,
            multiSheetSummaryConfig: nextConfig,
          });
          const updated = withOp?.[activeSheetId] || base[activeSheetId];
          const recomputed = recomputeMultiSheetSummaryWithHistory(
            withOp,
            activeSheetId,
            updated,
            nextConfig,
          );
          const rows = recomputed?.rows?.length ? recomputed.rows : computed.rows;
          return {
            ...withOp,
            [activeSheetId]: {
              ...updated,
              data: rows,
              multiSheetSummaryConfig: nextConfig,
            },
          };
        });
        toast.success(wasEditing ? "Multi-sheet summary updated." : "Multi-sheet summary created.");
        setMathEditingOpId(null);
        setMathDialogOpen(false);
        return;
      }

      if (!addNewSheetAndActivate || !setSheetData || !setDataSheets) {
        toast.error("Cannot create a new sheet in this view.");
        return;
      }

      const sheetName = `Multi summary · ${config.sourceSheetIds.length} sheets`.slice(0, 80);
      addNewSheetAndActivate((newId) => {
        setSheetData(newId, computed.rows);
        setDataSheets((prev) => {
          const p = prev || {};
          const linked = p[newId];
          if (!linked) return prev;
          const nextConfig = { ...config, resultSheetId: newId };
          const nextOp = {
            ...operation,
            multiSheetSummaryConfig: nextConfig,
          };
          return {
            ...p,
            [newId]: {
              ...linked,
              name: sheetName,
              data: computed.rows,
              multiSheetSummaryConfig: nextConfig,
              dataTypes: Object.fromEntries([
                ["source_sheet_id", "string"],
                ...computed.metricColumns.map((c) => [c, "number"]),
              ]),
              operationHistory: [
                ...(Array.isArray(linked.operationHistory) ? linked.operationHistory : []),
                nextOp,
              ],
            },
          };
        });
      });
      toast.success("Created multi-sheet summary.");
      setMathEditingOpId(null);
      setMathDialogOpen(false);
    }, [
      multiSummaryDraft,
      dataSheets,
      mathEditingOpId,
      activeSheetId,
      activeSheet,
      addNewSheetAndActivate,
      setSheetData,
      setDataSheets,
    ]);

    useEffect(() => {
      if (!mathDialogOpen) return;
      const isValidOperand = (prev) =>
        Boolean(prev) &&
        (mathOperandColumnValues.includes(prev) || isSummaryRefKey(prev) || sheetColumnNamesForMath.includes(prev));
      setMathOutCol((prev) => (String(prev || "").trim() ? prev : nextFreeResultColumnName()));
      setMathBaseCol((prev) =>
        isValidOperand(prev) ? prev : mathOperandColumnValues[0] || "",
      );
      setMathBasicColA((prev) =>
        isValidOperand(prev) ? prev : mathOperandColumnValues[0] || "",
      );
      setMathBasicColB((prev) =>
        isValidOperand(prev)
          ? prev
          : mathOperandColumnValues[1] || mathOperandColumnValues[0] || "",
      );
      setStatsBucketColumn((prev) =>
        prev && sheetColumnNamesForMath.includes(prev) ? prev : sheetColumnNamesForMath[0] || "",
      );
      setStatsBucketOutputColumn((prev) => (String(prev || "").trim() ? prev : "bucket"));
      setStatsBucketSheetName((prev) => (String(prev || "").trim() ? prev : "Bucketed sheet"));
    }, [mathDialogOpen, sheetColumnNamesForMath, mathOperandColumnValues, nextFreeResultColumnName]);

    useEffect(() => {
      if (!ifElseDialogOpen) {
        ifElseDialogInitializedRef.current = false;
        setIfElseApplyState(EMPTY_MODAL_APPLY_STATE);
        return;
      }
      if (ifElseDialogInitializedRef.current) return;
      ifElseDialogInitializedRef.current = true;
      const history = Array.isArray(activeSheet?.operationHistory) ? activeSheet.operationHistory : [];
      const savedTabs = history.map(ifElseTabFromOperation).filter(Boolean);
      if (savedTabs.length) {
        setIfElseTabs(savedTabs);
        setActiveIfElseTabId(savedTabs[0].id);
        return;
      }
      const tab = createEmptyIfElseTab(nextFreeResultColumnName());
      setIfElseTabs([tab]);
      setActiveIfElseTabId(tab.id);
    }, [ifElseDialogOpen, activeSheet?.operationHistory, nextFreeResultColumnName]);

    useEffect(() => {
      if (!mathDialogOpen) {
        setBucketApplyState(EMPTY_MODAL_APPLY_STATE);
        setMathDialogTab("basic");
        setStatsStdDevActive(false);
        setStatsStdSourceCol("");
        setStatsStdOutCol("");
        setStatsStdMode("full");
        setStatsRollCount("4");
        setStatsBucketActive(false);
        setStatsBucketColumn("");
        setStatsBucketOutputColumn("bucket");
        setStatsBucketSheetName("");
        setStatsBucketMode("category");
        setStatsBucketTimeInterval("day");
        setStatsBucketNumericSize("");
        setStatsBucketPassthroughCols(new Set());
        setStatsBucketAggregations([
          { id: "bucket-agg-1", type: "count", valueColumn: "", weightColumn: "", denominatorColumn: "", outputColumn: "count", filterEnabled: false, filterColumn: "", filterOperator: "=", filterValue: "" },
        ]);
        setMathBasicColA("");
        setMathBasicColB("");
        setMathFunctionType("row_operation");
        setMathReferenceValFixed(false);
      }
    }, [mathDialogOpen]);

    const statsStdNumericValues = useMemo(
      () => columnNumericValuesForStats(connectedData, statsStdSourceCol),
      [connectedData, statsStdSourceCol],
    );

    const statsRollCountParsed = useMemo(() => {
      const s = String(statsRollCount ?? "").trim();
      if (!/^\d+$/.test(s)) return null;
      const n = parseInt(s, 10);
      if (!Number.isFinite(n) || n < 2) return null;
      return n;
    }, [statsRollCount]);

    const statsStdCanSubmit =
      statsStdDevActive &&
      Boolean(String(statsStdSourceCol || "").trim()) &&
      Boolean(String(statsStdOutCol || "").trim()) &&
      statsStdNumericValues.length > 0 &&
      (statsStdMode !== "rolling" || statsRollCountParsed != null);

    const statsCumsumNumericValues = useMemo(
      () => columnNumericValuesForStats(connectedData, statsCumsumSourceCol),
      [connectedData, statsCumsumSourceCol],
    );

    const statsCumsumCanSubmit =
      statsCumsumActive &&
      Boolean(String(statsCumsumSourceCol || "").trim()) &&
      Boolean(String(statsCumsumOutCol || "").trim()) &&
      statsCumsumNumericValues.length > 0;

    const statsCumsumPreviewHead = useMemo(() => {
      if (!statsCumsumSourceCol || !Array.isArray(connectedData) || !connectedData.length) return null;
      let running = 0;
      const samples = [];
      for (const row of connectedData) {
        const n = parseCellFiniteForStat(row, statsCumsumSourceCol);
        if (n == null) continue;
        running += n;
        samples.push(running);
        if (samples.length >= 4) break;
      }
      return samples.length ? samples : null;
    }, [connectedData, statsCumsumSourceCol]);

    const statsBucketColumnProfile = useMemo(() => {
      const col = String(statsBucketColumn || "").trim();
      const rows = Array.isArray(connectedData) ? connectedData : [];
      const numeric = [];
      let temporalCount = 0;
      let nonEmpty = 0;
      for (const row of rows.slice(0, 2000)) {
        const raw = row?.[col];
        if (raw == null || raw === "") continue;
        nonEmpty += 1;
        const n = Number(raw);
        if (Number.isFinite(n)) numeric.push(n);
        if (Number.isFinite(temporalToMs(raw))) temporalCount += 1;
      }
      const min = numeric.length ? Math.min(...numeric) : null;
      const max = numeric.length ? Math.max(...numeric) : null;
      const key = col.toLowerCase();
      const typedDate = dataTypes?.[col] === "date" || dataTypes?.[col] === "dateString";
      const namedTime = /(time|timestamp|date|datetime|created_at|created|updated_at|ts)/i.test(key);
      const isTemporal = nonEmpty > 0 && (typedDate || namedTime) && temporalCount / nonEmpty >= 0.5;
      const isNumeric = numeric.length > 0 && numeric.length / Math.max(1, nonEmpty) >= 0.7;
      const suggestedSize = isNumeric && max != null && min != null
        ? niceBucketSize(Math.max(1, (max - min) / 10))
        : 1;
      return { isTemporal, isNumeric, min, max, suggestedSize, nonEmpty };
    }, [connectedData, dataTypes, statsBucketColumn]);

    useEffect(() => {
      if (!statsBucketActive || !statsBucketColumn) return;
      if (statsBucketColumnProfile.isTemporal) {
        setStatsBucketMode("time");
        return;
      }
      if (statsBucketColumnProfile.isNumeric) {
        setStatsBucketMode("number");
        setStatsBucketNumericSize((prev) => (String(prev || "").trim() ? prev : String(statsBucketColumnProfile.suggestedSize || 1)));
        return;
      }
      setStatsBucketMode("category");
    }, [statsBucketActive, statsBucketColumn, statsBucketColumnProfile]);

    const updateStatsBucketAggregation = useCallback((id, patch) => {
      setStatsBucketAggregations((prev) =>
        (Array.isArray(prev) ? prev : []).map((agg) => (agg.id === id ? { ...agg, ...patch } : agg)),
      );
    }, []);

    const addStatsBucketAggregation = useCallback(() => {
      setStatsBucketAggregations((prev) => [
        ...(Array.isArray(prev) ? prev : []),
        {
          id: `bucket-agg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: "count",
          valueColumn: "",
          weightColumn: "",
          denominatorColumn: "",
          outputColumn: "count",
          filterEnabled: false,
          filterColumn: "",
          filterOperator: "=",
          filterValue: "",
        },
      ]);
    }, []);

    const removeStatsBucketAggregation = useCallback((id) => {
      setStatsBucketAggregations((prev) => {
        const next = (Array.isArray(prev) ? prev : []).filter((agg) => agg.id !== id);
        return next.length ? next : [{ id: "bucket-agg-1", type: "count", valueColumn: "", weightColumn: "", denominatorColumn: "", outputColumn: "count", filterEnabled: false, filterColumn: "", filterOperator: "=", filterValue: "" }];
      });
    }, []);

    const toggleStatsBucketPassthrough = useCallback((column) => {
      setStatsBucketPassthroughCols((prev) => {
        const next = new Set(prev instanceof Set ? Array.from(prev) : []);
        if (next.has(column)) next.delete(column);
        else next.add(column);
        return next;
      });
    }, []);

    const toggleStatsBucketGroupBy = useCallback((column) => {
      setStatsBucketGroupByCols((prev) => {
        const next = new Set(prev instanceof Set ? Array.from(prev) : []);
        if (next.has(column)) next.delete(column);
        else next.add(column);
        return next;
      });
    }, []);

    const normalizedStatsBucketAggregations = useMemo(
      () =>
        (Array.isArray(statsBucketAggregations) ? statsBucketAggregations : []).map((agg, idx) => ({
          id: agg.id || `bucket-agg-${idx}`,
          type: agg.type || "count",
          valueColumn: agg.valueColumn || "",
          weightColumn: agg.weightColumn || "",
          denominatorColumn: agg.denominatorColumn || "",
          outputColumn: String(agg.outputColumn || "").trim(),
          filterEnabled: !!agg.filterEnabled,
          filterColumn: agg.filterColumn || "",
          filterOperator: agg.filterOperator || "=",
          filterValue: agg.filterValue ?? "",
        })),
      [statsBucketAggregations],
    );

    const applyBucketTabToEditor = useCallback((tab) => {
      if (!tab) return;
      setStatsBucketColumn(tab.bucketColumn || "");
      setStatsBucketOutputColumn(tab.bucketOutputColumn || "bucket");
      setStatsBucketSheetName(tab.sheetName || "");
      setStatsBucketMode(tab.bucketMode || "category");
      setStatsBucketTimeInterval(tab.timeInterval || "day");
      setStatsBucketNumericSize(tab.numericBucketSize || "");
      setStatsBucketPassthroughCols(new Set(tab.passthroughColumns || []));
      setStatsBucketGroupByCols(new Set(tab.groupByColumns || []));
      setStatsBucketAggregations(
        (Array.isArray(tab.aggregations) ? tab.aggregations : []).map((agg) => ({ ...agg })),
      );
    }, []);

    const captureEditorAsBucketTab = useCallback(
      (baseTab) => ({
        ...(baseTab || createEmptyBucketTab()),
        bucketColumn: String(statsBucketColumn || "").trim(),
        bucketOutputColumn: String(statsBucketOutputColumn || "").trim(),
        sheetName: String(statsBucketSheetName || "").trim(),
        bucketMode: statsBucketMode,
        timeInterval: statsBucketTimeInterval,
        numericBucketSize: statsBucketNumericSize,
        passthroughColumns: Array.from(statsBucketPassthroughCols || []),
        groupByColumns: Array.from(statsBucketGroupByCols || []),
        aggregations: normalizedStatsBucketAggregations.map((agg) => ({ ...agg })),
      }),
      [
        normalizedStatsBucketAggregations,
        statsBucketColumn,
        statsBucketMode,
        statsBucketNumericSize,
        statsBucketOutputColumn,
        statsBucketPassthroughCols,
        statsBucketGroupByCols,
        statsBucketSheetName,
        statsBucketTimeInterval,
      ],
    );

    const activeBucketTab = useMemo(
      () => bucketTabs.find((tab) => tab.id === activeBucketTabId) || bucketTabs[0] || null,
      [bucketTabs, activeBucketTabId],
    );

    const handleBucketTabChange = useCallback(
      (nextTabId) => {
        if (!nextTabId || nextTabId === activeBucketTabId) return;
        setBucketTabs((prev) =>
          prev.map((tab) => (tab.id === activeBucketTabId ? captureEditorAsBucketTab(tab) : tab)),
        );
        const nextTab = bucketTabs.find((tab) => tab.id === nextTabId);
        if (nextTab) applyBucketTabToEditor(nextTab);
        setActiveBucketTabId(nextTabId);
      },
      [activeBucketTabId, applyBucketTabToEditor, bucketTabs, captureEditorAsBucketTab],
    );

    const addBucketTab = useCallback(() => {
      const tab = createEmptyBucketTab(nextFreeResultColumnName() || "Bucketed sheet");
      setBucketTabs((prev) => {
        const synced = prev.map((t) => (t.id === activeBucketTabId ? captureEditorAsBucketTab(t) : t));
        return [...synced, tab];
      });
      applyBucketTabToEditor(tab);
      setActiveBucketTabId(tab.id);
    }, [activeBucketTabId, applyBucketTabToEditor, captureEditorAsBucketTab, nextFreeResultColumnName]);

    useEffect(() => {
      if (!statsBucketActive) {
        bucketPanelInitializedRef.current = false;
        return;
      }
      if (bucketPanelInitializedRef.current) return;
      bucketPanelInitializedRef.current = true;
      const savedTabs = collectBucketTabsForSourceSheet(dataSheets, activeSheetId);
      if (savedTabs.length) {
        setBucketTabs(savedTabs);
        setActiveBucketTabId(savedTabs[0].id);
        applyBucketTabToEditor(savedTabs[0]);
        return;
      }
      const tab = createEmptyBucketTab(statsBucketSheetName || "Bucketed sheet");
      setBucketTabs([tab]);
      setActiveBucketTabId(tab.id);
    }, [statsBucketActive, dataSheets, activeSheetId, applyBucketTabToEditor, statsBucketSheetName]);

    const statsBucketCanSubmit = useMemo(() => {
      if (!statsBucketActive) return false;
      const tab = captureEditorAsBucketTab(activeBucketTab);
      return bucketTabCanSubmit(tab, { suggestedNumericSize: statsBucketColumnProfile.suggestedSize });
    }, [
      activeBucketTab,
      captureEditorAsBucketTab,
      statsBucketActive,
      statsBucketColumnProfile.suggestedSize,
    ]);

    const statsBucketPreviewRows = useMemo(() => {
      if (!statsBucketActive || !statsBucketColumn || !statsBucketOutputColumn) return [];
      return aggregateBucketRows(connectedData, {
        bucketColumn: statsBucketColumn,
        bucketOutputColumn: statsBucketOutputColumn,
        bucketMode: statsBucketMode,
        timeInterval: statsBucketTimeInterval,
        numericBucketSize: statsBucketNumericSize || statsBucketColumnProfile.suggestedSize || 1,
        groupByColumns: Array.from(statsBucketGroupByCols || []),
        passthroughColumns: Array.from(statsBucketPassthroughCols || []),
        aggregations: normalizedStatsBucketAggregations,
      }).slice(0, 3);
    }, [
      connectedData,
      normalizedStatsBucketAggregations,
      statsBucketActive,
      statsBucketColumn,
      statsBucketColumnProfile.suggestedSize,
      statsBucketMode,
      statsBucketNumericSize,
      statsBucketOutputColumn,
      statsBucketGroupByCols,
      statsBucketPassthroughCols,
      statsBucketTimeInterval,
    ]);

    const activeIfElseTab = useMemo(
      () => ifElseTabs.find((tab) => tab.id === activeIfElseTabId) || ifElseTabs[0] || null,
      [ifElseTabs, activeIfElseTabId],
    );

    const updateActiveIfElseTab = useCallback((patch) => {
      setIfElseTabs((prev) =>
        prev.map((tab) => (tab.id === activeIfElseTabId ? { ...tab, ...patch } : tab)),
      );
    }, [activeIfElseTabId]);

    const updateIfElseClause = useCallback((clauseId, patch) => {
      setIfElseTabs((prev) =>
        prev.map((tab) => {
          if (tab.id !== activeIfElseTabId) return tab;
          return {
            ...tab,
            clauses: (Array.isArray(tab.clauses) ? tab.clauses : []).map((clause) =>
              clause.id === clauseId
                ? {
                    ...clause,
                    ...patch,
                    condition: { ...(clause.condition || {}), ...(patch.condition || {}) },
                    then: { ...(clause.then || {}), ...(patch.then || {}) },
                  }
                : clause,
            ),
          };
        }),
      );
    }, [activeIfElseTabId]);

    const addIfElseClause = useCallback(() => {
      setIfElseTabs((prev) =>
        prev.map((tab) => {
          if (tab.id !== activeIfElseTabId) return tab;
          return {
            ...tab,
            clauses: [
              ...(Array.isArray(tab.clauses) ? tab.clauses : []),
              {
                id: `if-${tab.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                condition: {
                  leftColumn: sheetColumnNamesForMath[0] || "",
                  operator: "=",
                  rightKind: "raw",
                  rightColumn: "",
                  rightValue: "",
                },
                then: { kind: "raw", value: "" },
              },
            ],
          };
        }),
      );
    }, [activeIfElseTabId, sheetColumnNamesForMath]);

    const removeIfElseClause = useCallback((clauseId) => {
      setIfElseTabs((prev) =>
        prev.map((tab) => {
          if (tab.id !== activeIfElseTabId) return tab;
          const next = (Array.isArray(tab.clauses) ? tab.clauses : []).filter((clause) => clause.id !== clauseId);
          return {
            ...tab,
            clauses: next.length
              ? next
              : [{
                  id: `if-${tab.id}-0`,
                  condition: { leftColumn: "", operator: "=", rightKind: "raw", rightColumn: "", rightValue: "" },
                  then: { kind: "raw", value: "" },
                }],
          };
        }),
      );
    }, [activeIfElseTabId]);

    const addIfElseTab = useCallback(() => {
      const tab = createEmptyIfElseTab(nextFreeResultColumnName());
      setIfElseTabs((prev) => [...prev, tab]);
      setActiveIfElseTabId(tab.id);
    }, [nextFreeResultColumnName]);

    const renderMathOperandEditor = (label, value, onChange) => {
      const spec = value && typeof value === "object" ? value : { kind: "raw", value: "" };
      const kind = spec.kind || "raw";
      return (
        <div className="space-y-1">
          {label ? <Label className="text-xs">{label}</Label> : null}
          <div className="grid gap-2 sm:grid-cols-[0.9fr_1.4fr]">
            <Select value={kind} onValueChange={(v) => onChange({ ...spec, kind: v })}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="raw">Raw value</SelectItem>
                <SelectItem value="column">Column value</SelectItem>
                <SelectItem value="operation">Column operation</SelectItem>
              </SelectContent>
            </Select>
            {kind === "column" ? (
              <Select value={spec.column || "__"} onValueChange={(v) => onChange({ ...spec, kind, column: v === "__" ? "" : v })}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Select column" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__">—</SelectItem>
                  {sheetColumnNamesForMath.map((c) => (
                    <SelectItem key={`${label}-operand-col-${c}`} value={c} className="font-mono text-xs">
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : kind === "operation" ? (
              <div className="grid gap-2 sm:grid-cols-[1fr_0.7fr_0.8fr_1fr]">
                <Select value={spec.column || "__"} onValueChange={(v) => onChange({ ...spec, kind, column: v === "__" ? "" : v })}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Column" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__">—</SelectItem>
                    {sheetColumnNamesForMath.map((c) => (
                      <SelectItem key={`${label}-op-base-${c}`} value={c} className="font-mono text-xs">
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={spec.op || "add"} onValueChange={(v) => onChange({ ...spec, kind, op: v })}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="add">+</SelectItem>
                    <SelectItem value="subtract">-</SelectItem>
                    <SelectItem value="multiply">x</SelectItem>
                    <SelectItem value="divide">/</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={spec.operandKind || "raw"} onValueChange={(v) => onChange({ ...spec, kind, operandKind: v })}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="raw">Raw</SelectItem>
                    <SelectItem value="column">Col</SelectItem>
                  </SelectContent>
                </Select>
                {spec.operandKind === "column" ? (
                  <Select value={spec.operandColumn || "__"} onValueChange={(v) => onChange({ ...spec, kind, operandColumn: v === "__" ? "" : v })}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Column" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__">—</SelectItem>
                      {sheetColumnNamesForMath.map((c) => (
                        <SelectItem key={`${label}-op-rhs-${c}`} value={c} className="font-mono text-xs">
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    className="h-9 text-xs"
                    value={spec.operandValue ?? ""}
                    onChange={(e) => onChange({ ...spec, kind, operandValue: e.target.value })}
                    placeholder="Value"
                  />
                )}
              </div>
            ) : (
              <Input
                className="h-9 text-xs"
                value={spec.value ?? ""}
                onChange={(e) => onChange({ ...spec, kind, value: e.target.value })}
                placeholder='e.g. 10 or "Yes"'
              />
            )}
          </div>
        </div>
      );
    };

    const applyIfElseOperation = useCallback(async () => {
      const tab = activeIfElseTab;
      if (!tab) return;
      const rows = Array.isArray(connectedData) ? [...connectedData] : [];
      if (!rows.length) {
        setIfElseApplyState({
          busy: false,
          progress: 0,
          label: "",
          error: "Load sheet data before running a column calculation.",
          fieldErrors: {},
        });
        return;
      }
      const validation = getIfElseTabValidationErrors(tab);
      if (!validation.ok) {
        setIfElseApplyState({
          busy: false,
          progress: 0,
          label: "",
          error: validation.message,
          fieldErrors: validation.fieldErrors,
        });
        return;
      }

      const ok = await runModalApplyProgress(
        setIfElseApplyState,
        [
          { progress: 25, label: "Evaluating conditions…" },
          { progress: 55, label: "Writing column…" },
          { progress: 85, label: "Saving operation…" },
        ],
        async () => {
          const out = String(tab.column || "").trim() || nextFreeResultColumnName();
          const expression = normalizeIfElseExpressionFromTab(tab);
          const next = rows.map((row) => {
            if (!row || typeof row !== "object") return row;
            return { ...row, [out]: evaluateIfElseExpression(row, expression) };
          });
          const inferredType = next.some((row) => row?.[out] != null && row?.[out] !== "" && !Number.isNaN(Number(row?.[out])))
            ? "number"
            : "string";
          if (setDataTypes) {
            setDataTypes((prev) => ({ ...(prev || {}), [out]: inferredType }));
          }
          const operation = createSheetOperation("computed.column", {
            column: out,
            expression,
          });
          const savedColumn = String(tab.savedColumn || "").trim();
          const isNewColumnName = Boolean(savedColumn) && savedColumn !== out;

          if (mathDestination === "new_sheet") {
            const sheetName = `${out} calc`;
            addNewSheetAndActivate?.((newId) => {
              setSheetData?.(newId, next);
              setDataSheets?.((prev) => appendSheetOperation(prev, newId, operation));
            });
            toast.success("Applied if / else in a new sheet.");
            return true;
          }

          if (!activeSheetId || !setDataSheets) {
            throw new Error("No active sheet to apply the operation.");
          }

          if (tab.operationId && !isNewColumnName) {
            setDataSheets?.((prev) => replaceSheetOperation(prev, activeSheetId, tab.operationId, operation));
            setIfElseTabs((prev) =>
              prev.map((t) =>
                t.id === tab.id
                  ? { ...t, column: out, savedColumn: out, operationId: tab.operationId }
                  : t,
              ),
            );
          } else if (tab.operationId && isNewColumnName) {
            setDataSheets?.((prev) => appendSheetOperation(prev, activeSheetId, operation));
            const history = Array.isArray(activeSheet?.operationHistory) ? activeSheet.operationHistory : [];
            const restoredTab = ifElseTabFromOperation(history.find((op) => op?.id === tab.operationId));
            const newTab = {
              ...tab,
              id: operation.id,
              operationId: operation.id,
              savedColumn: out,
              column: out,
            };
            setIfElseTabs((prev) => [
              ...prev.map((t) => (t.id === tab.id && restoredTab ? restoredTab : t)),
              newTab,
            ]);
            setActiveIfElseTabId(operation.id);
          } else {
            setDataSheets?.((prev) => appendSheetOperation(prev, activeSheetId, operation));
            setIfElseTabs((prev) =>
              prev.map((t) =>
                t.id === tab.id
                  ? { ...t, column: out, savedColumn: out, operationId: operation.id, id: operation.id }
                  : t,
              ),
            );
            setActiveIfElseTabId(operation.id);
          }

          replaceCurrentSheetData?.(next);
          setConnectedData?.(next);
          toast.success(isNewColumnName ? "Applied if / else to a new column." : "Applied if / else to current sheet.");
          return true;
        },
      );

      if (ok) {
        setIfElseApplyState(EMPTY_MODAL_APPLY_STATE);
        setIfElseDialogOpen(false);
      }
    }, [
      activeIfElseTab,
      activeSheet?.operationHistory,
      activeSheetId,
      connectedData,
      mathDestination,
      nextFreeResultColumnName,
      addNewSheetAndActivate,
      replaceCurrentSheetData,
      setConnectedData,
      setDataSheets,
      setDataTypes,
      setSheetData,
    ]);

    const applySheetMathOperation = useCallback(() => {
      const rows = Array.isArray(connectedData) ? [...connectedData] : [];
      if (!rows.length) {
        toast.error("Load sheet data before running a column calculation.");
        return;
      }
      const out = String(mathOutCol || "").trim() || nextFreeResultColumnName();
      if (!out) {
        toast.error("Enter a name for the new column.");
        return;
      }

      let next;
      const applyPercentScale = mathDialogTab === "functions" && mathAsPercent;
      const scaleMathValue = (v) => {
        if (v == null || !Number.isFinite(v)) return null;
        return applyPercentScale ? v * 100 : v;
      };
      if (mathDialogTab === "basic" || (mathDialogTab === "functions" && mathFunctionType === "column")) {
        const colA = String(mathBasicColA || "").trim();
        const colB = String(mathBasicColB || "").trim();
        const unaryAbs = mathOp === "abs";
        if (!colA || (!unaryAbs && !colB)) {
          toast.error(unaryAbs ? "Choose column A for the absolute value operation." : "Choose column A and column B for the operation.");
          return;
        }
        next = rows.map((row, idx) => {
          if (!row || typeof row !== "object") return row;
          const a = resolveMathOperand(row, colA, idx);
          const b = unaryAbs ? 0 : resolveMathOperand(row, colB, idx);
          let v = null;
          if (mathOp === "add") v = a + b;
          else if (mathOp === "subtract") v = a - b;
          else if (mathOp === "multiply") v = a * b;
          else if (mathOp === "divide") v = b === 0 ? null : a / b;
          else if (mathOp === "abs") v = Math.abs(a);
          return { ...row, [out]: scaleMathValue(v) };
        });
      } else {
        const baseCol = String(mathBaseCol || "").trim();
        if (!baseCol) {
          toast.error("Choose a column for the functions calculation.");
          return;
        }
        const refKey = String(mathRelativeRowRef || "").trim();
        const refIsSummary = isSummaryRefKey(refKey);
        const refIsOffset = isRelativeRowOffsetRef(refKey);
        const useFixedReference =
          mathReferenceValFixed && !refIsOffset && Boolean(refKey);
        const readBaseAt = (rowIdx, row) => {
          if (isSummaryRefKey(baseCol)) return resolveMathOperand(row, baseCol, rowIdx);
          return resolveScopedFiniteNumber({
            dataSheets,
            activeSheetId,
            rowIndex: rowIdx,
            row,
            key: baseCol,
          });
        };
        const fixedRelative = useFixedReference
          ? resolveFixedReferenceFiniteNumber({
              dataSheets,
              activeSheetId,
              key: refKey,
              summaryNamedValues: {
                ...mathSummaryNamedValues,
                ...summaryNamedValues,
              },
            })
          : null;
        if (useFixedReference && fixedRelative == null) {
          toast.error(
            "Reference val could not be resolved — pick a column/summary with at least one numeric value.",
          );
          return;
        }
        next = rows.map((row, idx) => {
          if (!row || typeof row !== "object") return row;

          const current = readBaseAt(idx, row);

          let relative = null;
          if (useFixedReference) {
            relative = fixedRelative;
          } else if (refIsSummary || (!refIsOffset && refKey)) {
            relative = resolveMathOperand(row, refKey, idx);
          } else {
            const refIdx = refKey === "next_row" ? idx + 1 : idx - 1;
            const refRow = refIdx >= 0 && refIdx < rows.length ? rows[refIdx] : null;
            if (refRow == null) {
              return { ...row, [out]: null };
            }
            relative = readBaseAt(refIdx, refRow);
          }

          if (mathOp === "pct_growth") {
            if (current == null || relative == null) {
              return { ...row, [out]: null };
            }
            if (relative === 0) {
              return { ...row, [out]: null };
            }
            const v = (current - relative) / relative;
            return { ...row, [out]: scaleMathValue(v) };
          }

          if (current == null || relative == null) {
            return { ...row, [out]: null };
          }
          let v = null;
          if (mathOp === "add") v = current + relative;
          else if (mathOp === "subtract") v = current - relative;
          else if (mathOp === "multiply") v = current * relative;
          else if (mathOp === "divide") v = relative === 0 ? null : current / relative;
          return { ...row, [out]: scaleMathValue(v) };
        });
      }

      const inferredType = next.some((row) => row?.[out] != null && row?.[out] !== "" && !Number.isNaN(Number(row?.[out])))
        ? "number"
        : "string";
      if (setDataTypes) {
        setDataTypes((prev) => ({ ...(prev || {}), [out]: inferredType }));
      }
      const leftKind = isSummaryRefKey(mathBasicColA) ? "summary" : "column";
      const rightKind = isSummaryRefKey(mathBasicColB) ? "summary" : "column";
      const relativeIsSummary = isSummaryRefKey(mathRelativeRowRef);
      const relativeIsOffset = isRelativeRowOffsetRef(mathRelativeRowRef);
      const relativeIsColumn = Boolean(mathRelativeRowRef) && !relativeIsSummary && !relativeIsOffset;
      const useFixedReferencePersist =
        mathReferenceValFixed && !relativeIsOffset && Boolean(mathRelativeRowRef);
      const resolveSummarySnapshot = (key) =>
        mathSummaryNamedValues[key] ?? summaryNamedValues[key] ?? null;
      const fixedReferenceValue = useFixedReferencePersist
        ? resolveFixedReferenceFiniteNumber({
            dataSheets,
            activeSheetId,
            key: mathRelativeRowRef,
            summaryNamedValues: {
              ...mathSummaryNamedValues,
              ...summaryNamedValues,
            },
          })
        : null;
      const summaryValues =
        leftKind === "summary" || rightKind === "summary" || relativeIsSummary
          ? {
              ...(leftKind === "summary"
                ? { [mathBasicColA]: resolveSummarySnapshot(mathBasicColA) }
                : {}),
              ...(rightKind === "summary"
                ? { [mathBasicColB]: resolveSummarySnapshot(mathBasicColB) }
                : {}),
              ...(relativeIsSummary
                ? { [mathRelativeRowRef]: resolveSummarySnapshot(mathRelativeRowRef) }
                : {}),
            }
          : undefined;
      const operation = createSheetOperation("computed.column", {
        ...(mathEditingOpId ? { id: mathEditingOpId } : {}),
        column: out,
        expression:
          (mathDialogTab === "basic" || mathFunctionType === "column")
            ? {
                kind: "binary",
                op: mathOp,
                leftColumn: mathBasicColA,
                rightColumn: mathOp === "abs" ? "" : mathBasicColB,
                leftKind,
                rightKind,
                ...(applyPercentScale ? { asPercent: true } : {}),
              }
            : {
                kind: "relative-row",
                op: mathOp,
                baseColumn: mathBaseCol,
                rowRef: mathRelativeRowRef,
                rowRefKind: useFixedReferencePersist
                  ? "fixed"
                  : relativeIsSummary
                    ? "summary"
                    : relativeIsColumn
                      ? "column"
                      : "row",
                ...(useFixedReferencePersist ? { referenceValFixed: true } : {}),
                ...(fixedReferenceValue != null ? { fixedReferenceValue } : {}),
                ...(applyPercentScale ? { asPercent: true } : {}),
              },
        ...(summaryValues ? { summaryValues } : {}),
      });
      const wasEditing = Boolean(mathEditingOpId);
      if (mathDestination === "new_sheet" && !wasEditing) {
        const sheetName = `${out} calc`;
        addNewSheetAndActivate?.((newId) => {
          setSheetData?.(newId, next);
          setDataSheets?.((prev) => {
            const p = prev || {};
            const sheet = p[newId];
            if (!sheet) return prev;
            return {
              ...p,
              [newId]: {
                ...sheet,
                name: sheetName.slice(0, 80),
                operationHistory: [...(Array.isArray(sheet.operationHistory) ? sheet.operationHistory : []), operation],
              },
            };
          });
        });
        toast.success("Applied calculation in a new sheet.");
        setMathDialogOpen(false);
      } else {
        replaceCurrentSheetData?.(next);
        setConnectedData?.(next);
        commitActiveSheetMathOperation(operation);
        toast.success(wasEditing ? "Updated calculation on current sheet." : "Applied calculation to current sheet.");
        startNewMathOperation();
        setMathDialogOpen(false);
      }
    }, [
      connectedData,
      mathDialogTab,
      mathBasicColA,
      mathBasicColB,
      mathBaseCol,
      mathDestination,
      mathEditingOpId,
      mathFunctionType,
      mathAsPercent,
      mathOp,
      mathOutCol,
      mathRelativeRowRef,
      mathReferenceValFixed,
      nextFreeResultColumnName,
      resolveMathOperand,
      dataSheets,
      activeSheetId,
      summaryNamedValues,
      mathSummaryNamedValues,
      addNewSheetAndActivate,
      replaceCurrentSheetData,
      setConnectedData,
      setDataSheets,
      setDataTypes,
      setSheetData,
      commitActiveSheetMathOperation,
      startNewMathOperation,
    ]);

    const applyStatsStdDev = useCallback(() => {
      const rows = Array.isArray(connectedData) ? [...connectedData] : [];
      if (!rows.length) {
        toast.error("Load sheet data before running a column calculation.");
        return;
      }
      const src = String(statsStdSourceCol || "").trim();
      const out = String(statsStdOutCol || "").trim() || nextFreeResultColumnName();
      if (!src || !out) {
        toast.error("Choose a source column and output column name.");
        return;
      }
      const nums = columnNumericValuesForStats(rows, src);
      if (!nums.length) {
        toast.error("Selected column has no numeric values.");
        return;
      }
      let next;
      if (statsStdMode === "rolling") {
        const s = String(statsRollCount ?? "").trim();
        if (!/^\d+$/.test(s)) {
          toast.error("Roll count must be a whole number (digits only).");
          return;
        }
        const rollN = parseInt(s, 10);
        if (!Number.isFinite(rollN) || rollN < 2) {
          toast.error("Roll count must be at least 2.");
          return;
        }
        next = rows.map((row, i) => {
          if (!row || typeof row !== "object") return row;
          const v = rollingPopulationStdDevAtIndex(rows, src, i, rollN);
          return { ...row, [out]: v };
        });
      } else {
        const sigma = populationStandardDeviation(nums);
        const value = Number.isFinite(sigma) ? sigma : null;
        next = rows.map((row) => (row && typeof row === "object" ? { ...row, [out]: value } : row));
      }
      if (setDataTypes) {
        setDataTypes((prev) => ({ ...(prev || {}), [out]: "number" }));
      }
      const operation = createSheetOperation("computed.column", {
        ...(mathEditingOpId ? { id: mathEditingOpId } : {}),
        column: out,
        expression: { kind: "standard-deviation", mode: statsStdMode, sourceColumn: src, window: statsStdMode === "rolling" ? Number(statsRollCount) : null },
      });
      const wasEditing = Boolean(mathEditingOpId);
      if (mathDestination === "new_sheet" && !wasEditing) {
        const sheetName = statsStdMode === "rolling" ? `${out} rolling σ` : `${out} σ`;
        addNewSheetAndActivate?.((newId) => {
          setSheetData?.(newId, next);
          setDataSheets?.((prev) => {
            const p = prev || {};
            const sheet = p[newId];
            if (!sheet) return prev;
            return {
              ...p,
              [newId]: {
                ...sheet,
                name: sheetName.slice(0, 80),
                operationHistory: [...(Array.isArray(sheet.operationHistory) ? sheet.operationHistory : []), operation],
              },
            };
          });
        });
        toast.success(
          statsStdMode === "rolling"
            ? "Added rolling standard deviation column in a new sheet."
            : "Added standard deviation column in a new sheet.",
        );
        setMathDialogOpen(false);
      } else {
        replaceCurrentSheetData?.(next);
        setConnectedData?.(next);
        commitActiveSheetMathOperation(operation);
        toast.success(
          wasEditing
            ? statsStdMode === "rolling"
              ? "Updated rolling standard deviation column."
              : "Updated standard deviation column."
            : statsStdMode === "rolling"
              ? "Added rolling standard deviation column to current sheet."
              : "Added standard deviation column to current sheet.",
        );
        startNewMathOperation();
        setMathDialogOpen(false);
      }
    }, [
      connectedData,
      statsStdSourceCol,
      statsStdOutCol,
      statsStdMode,
      statsRollCount,
      mathDestination,
      mathEditingOpId,
      nextFreeResultColumnName,
      addNewSheetAndActivate,
      replaceCurrentSheetData,
      setConnectedData,
      setDataSheets,
      setDataTypes,
      setSheetData,
      commitActiveSheetMathOperation,
      startNewMathOperation,
    ]);

    const applyStatsCumsum = useCallback(() => {
      const rows = Array.isArray(connectedData) ? [...connectedData] : [];
      if (!rows.length) {
        toast.error("Load sheet data before running a column calculation.");
        return;
      }
      const src = String(statsCumsumSourceCol || "").trim();
      const out = String(statsCumsumOutCol || "").trim() || "cumsum";
      if (!src || !out) {
        toast.error("Choose a source column and output column name.");
        return;
      }
      const nums = columnNumericValuesForStats(rows, src);
      if (!nums.length) {
        toast.error("Selected column has no numeric values.");
        return;
      }
      let running = 0;
      const next = rows.map((row) => {
        if (!row || typeof row !== "object") return row;
        const n = parseCellFiniteForStat(row, src);
        if (n == null) return { ...row, [out]: null };
        running += n;
        return { ...row, [out]: running };
      });
      if (setDataTypes) {
        setDataTypes((prev) => ({ ...(prev || {}), [out]: "number" }));
      }
      const operation = createSheetOperation("computed.column", {
        ...(mathEditingOpId ? { id: mathEditingOpId } : {}),
        column: out,
        expression: { kind: "cumulative-sum", sourceColumn: src },
      });
      const wasEditing = Boolean(mathEditingOpId);
      if (mathDestination === "new_sheet" && !wasEditing) {
        const sheetName = `${out} cumsum`.slice(0, 80);
        addNewSheetAndActivate?.((newId) => {
          setSheetData?.(newId, next);
          setDataSheets?.((prev) => {
            const p = prev || {};
            const sheet = p[newId];
            if (!sheet) return prev;
            return {
              ...p,
              [newId]: {
                ...sheet,
                name: sheetName,
                operationHistory: [...(Array.isArray(sheet.operationHistory) ? sheet.operationHistory : []), operation],
              },
            };
          });
        });
        toast.success("Added cumulative sum column in a new sheet.");
        setMathDialogOpen(false);
      } else {
        replaceCurrentSheetData?.(next);
        setConnectedData?.(next);
        commitActiveSheetMathOperation(operation);
        toast.success(wasEditing ? "Updated cumulative sum column." : "Added cumulative sum column to current sheet.");
        startNewMathOperation();
        setMathDialogOpen(false);
      }
    }, [
      connectedData,
      statsCumsumSourceCol,
      statsCumsumOutCol,
      mathDestination,
      mathEditingOpId,
      addNewSheetAndActivate,
      replaceCurrentSheetData,
      setConnectedData,
      setDataSheets,
      setDataTypes,
      setSheetData,
      commitActiveSheetMathOperation,
      startNewMathOperation,
    ]);

    const applyStatsBucket = useCallback(async () => {
      const rows = Array.isArray(connectedData) ? [...connectedData] : [];
      if (!rows.length) {
        setBucketApplyState({
          busy: false,
          progress: 0,
          label: "",
          error: "Load sheet data before bucketing.",
          fieldErrors: {},
        });
        return;
      }
      const tab = captureEditorAsBucketTab(activeBucketTab);
      const validation = getBucketTabValidationErrors(tab, {
        suggestedNumericSize: statsBucketColumnProfile.suggestedSize,
      });
      if (!validation.ok) {
        setBucketApplyState({
          busy: false,
          progress: 0,
          label: "",
          error: validation.message,
          fieldErrors: validation.fieldErrors,
        });
        return;
      }

      const ok = await runModalApplyProgress(
        setBucketApplyState,
        [
          { progress: 25, label: "Grouping rows…" },
          { progress: 55, label: "Running aggregations…" },
          { progress: 85, label: "Creating bucket sheet…" },
        ],
        async () => {
          const bucketConfig = bucketRowsConfigFromTab(tab, statsBucketColumnProfile.suggestedSize || 1);
          const next = aggregateBucketRows(rows, bucketConfig);
          if (!next.length) {
            throw new Error("No bucket rows were generated. Check your bucket column and aggregations.");
          }
          const operation = createSheetOperation("bucket.sheet", bucketOperationPayloadFromTab(tab, activeSheetId));
          const savedSheetName = String(tab.savedSheetName || "").trim();
          const sheetName = String(tab.sheetName || "").trim();
          const isNewSheetName = Boolean(savedSheetName) && savedSheetName !== sheetName;

          const writeBucketSheet = (targetSheetId, op, { appendHistory }) => {
            setSheetData?.(targetSheetId, next);
            setDataSheets?.((prev) => {
              const p = prev || {};
              const sheet = p[targetSheetId];
              if (!sheet) return prev;
              const history = Array.isArray(sheet.operationHistory) ? sheet.operationHistory : [];
              return {
                ...p,
                [targetSheetId]: {
                  ...sheet,
                  name: sheetName.slice(0, 80),
                  data: next,
                  rowCount: next.length,
                  fullRowCount: next.length,
                  sourceSheetId: activeSheetId || sheet.sourceSheetId,
                  operationHistory: appendHistory ? [...history, op] : history,
                },
              };
            });
          };

          if (tab.operationId && tab.targetSheetId && !isNewSheetName) {
            setDataSheets?.((prev) => {
              const updated = replaceSheetOperation(prev, tab.targetSheetId, tab.operationId, operation);
              const sheet = updated?.[tab.targetSheetId];
              if (!sheet) return updated;
              return {
                ...updated,
                [tab.targetSheetId]: {
                  ...sheet,
                  name: sheetName.slice(0, 80),
                  data: next,
                  rowCount: next.length,
                  fullRowCount: next.length,
                  sourceSheetId: activeSheetId || sheet.sourceSheetId,
                },
              };
            });
            setBucketTabs((prev) =>
              prev.map((t) =>
                t.id === tab.id
                  ? {
                      ...captureEditorAsBucketTab(t),
                      savedSheetName: sheetName,
                      sheetName,
                      operationId: tab.operationId,
                      targetSheetId: tab.targetSheetId,
                    }
                  : t,
              ),
            );
            toast.success(`Updated bucket sheet with ${next.length.toLocaleString()} row${next.length === 1 ? "" : "s"}.`);
            return true;
          }

          if (tab.operationId && tab.targetSheetId && isNewSheetName) {
            const history = Array.isArray(dataSheets?.[tab.targetSheetId]?.operationHistory)
              ? dataSheets[tab.targetSheetId].operationHistory
              : [];
            const restoredTab = bucketTabFromOperation(
              history.find((op) => op?.id === tab.operationId),
              tab.targetSheetId,
              dataSheets?.[tab.targetSheetId]?.name,
            );
            await new Promise((resolve) => {
              addNewSheetAndActivate?.((newId) => {
                writeBucketSheet(newId, operation, { appendHistory: true });
                setBucketTabs((prev) => [
                  ...prev.map((t) => (t.id === tab.id && restoredTab ? restoredTab : t)),
                  {
                    ...captureEditorAsBucketTab(tab),
                    id: operation.id,
                    operationId: operation.id,
                    targetSheetId: newId,
                    savedSheetName: sheetName,
                    sheetName,
                  },
                ]);
                setActiveBucketTabId(operation.id);
                resolve();
              });
            });
            toast.success(`Created bucket sheet "${sheetName}" with ${next.length.toLocaleString()} rows.`);
            return true;
          }

          await new Promise((resolve) => {
            addNewSheetAndActivate?.((newId) => {
              writeBucketSheet(newId, operation, { appendHistory: true });
              setBucketTabs((prev) =>
                prev.map((t) =>
                  t.id === tab.id
                    ? {
                        ...captureEditorAsBucketTab(t),
                        id: operation.id,
                        operationId: operation.id,
                        targetSheetId: newId,
                        savedSheetName: sheetName,
                        sheetName,
                      }
                    : t,
                ),
              );
              setActiveBucketTabId(operation.id);
              resolve();
            });
          });
          toast.success(`Created bucket sheet with ${next.length.toLocaleString()} row${next.length === 1 ? "" : "s"}.`);
          return true;
        },
      );

      if (ok) {
        setBucketApplyState(EMPTY_MODAL_APPLY_STATE);
        setMathDialogOpen(false);
      }
    }, [
      activeBucketTab,
      activeSheetId,
      addNewSheetAndActivate,
      captureEditorAsBucketTab,
      connectedData,
      dataSheets,
      setDataSheets,
      setSheetData,
      statsBucketColumnProfile.suggestedSize,
    ]);

    const collectColumnNames = (rows) => {
      const set = new Set();
      for (const r of Array.isArray(rows) ? rows : []) {
        if (!r || typeof r !== "object") continue;
        for (const k of Object.keys(r)) {
          if (k === "_origIndex") continue;
          set.add(k);
        }
      }
      return Array.from(set).sort();
    };

    const stableStringify = (v) => {
      if (v === null) return "null";
      if (v === undefined) return "undefined";
      const t = typeof v;
      if (t === "number") return Number.isFinite(v) ? String(v) : "NaN";
      if (t === "string" || t === "boolean") return String(v);
      if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
      if (t === "object") {
        const keys = Object.keys(v).sort();
        return `{${keys.map((k) => `${k}:${stableStringify(v[k])}`).join(",")}}`;
      }
      return String(v);
    };

    const applyCombineSheets = useCallback(async () => {
      const leftSheet = combineLeftSheetId ? dataSheets?.[combineLeftSheetId] : null;
      const rightSheet = combineRightSheetId ? dataSheets?.[combineRightSheetId] : null;
      const leftData = leftSheet?.data;
      const rightData = rightSheet?.data;

      if (!leftSheet || !rightSheet) {
        toast.error("Pick two sheets to combine.");
        return;
      }
      if (!Array.isArray(leftData) || leftData.length === 0 || !Array.isArray(rightData) || rightData.length === 0) {
        toast.error("Both selected sheets must have loaded data.");
        return;
      }
      if (combineLeftSheetId === combineRightSheetId) {
        toast.error("Left and right sheets must be different.");
        return;
      }

      const joinType = combineJoinType;
      const leftCols = collectColumnNames(leftData);
      const rightCols = collectColumnNames(rightData);

      if (leftCols.length === 0 || rightCols.length === 0) {
        toast.error("Could not infer columns for one of the sheets.");
        return;
      }

      const leftKeyCol = String(combineLeftKeyCol || "").trim();
      const rightKeyCol = String(combineRightKeyCol || "").trim();

      if (joinType !== "cross") {
        if (!leftKeyCol || !rightKeyCol) {
          toast.error("Select join keys for both sheets (or use Cross join).");
          return;
        }
        if (!leftCols.includes(leftKeyCol) || !rightCols.includes(rightKeyCol)) {
          toast.error("Selected join keys must exist on each sheet.");
          return;
        }
      }

      if (combineMergeMode === "athena") {
        if (joinType === "cross") {
          toast.error("Full dataset does not support cross join. Choose “Loaded sheets only” or use Inner/Left.");
          return;
        }
        if (joinType !== "inner" && joinType !== "left") {
          toast.error(
            "Full dataset supports Inner and Left only. Choose “Loaded sheets only” for Right/Full, or change join type.",
          );
          return;
        }
        const leftProv = leftSheet?.provenance;
        const rightProv = rightSheet?.provenance;
        if (!leftProv || !rightProv || leftProv.kind !== "compose" || rightProv.kind !== "compose") {
          toast.error("Full dataset combine needs both sheets built from Data Lake pulls (saved compose provenance).");
          return;
        }
        if (String(leftProv.lake || "") !== String(rightProv.lake || "")) {
          toast.error("Sheets must be from the same lake for full dataset combine.");
          return;
        }
        if (!addNewSheetAndActivate || !setSheetData) {
          toast.error("Sheet actions are unavailable.");
          return;
        }

        const joinTypeApi = joinType === "left" ? "left" : "inner";

        const cteSafeName = (name, id) => {
          let t = String(name || id || "sheet").replace(/[^a-zA-Z0-9_]+/g, "_");
          if (/^[0-9]/.test(t)) t = `s_${t}`;
          const u = t.slice(0, 60);
          return /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(u) ? u : `sheet_${String(id).replace(/\W/g, "")}`.slice(0, 60);
        };

        const sheetGraph = {};
        const walk = (id) => {
          if (sheetGraph[id]) return;
          const s = dataSheets[id];
          const prov = s?.provenance;
          if (!s || !prov || prov.kind !== "compose") return;
          sheetGraph[id] = { name: cteSafeName(s.name, id), provenance: prov };
          for (const d of prov.serverSheetJoins || []) {
            if (d?.targetSheetId && dataSheets[d.targetSheetId]) walk(d.targetSheetId);
          }
        };
        walk(combineLeftSheetId);
        walk(combineRightSheetId);

        if (!sheetGraph[combineLeftSheetId] || !sheetGraph[combineRightSheetId]) {
          toast.error("Could not build a CTE graph for the selected sheets.");
          return;
        }

        setCombineBusy(true);
        let tick = null;
        const joinAthenaStarted =
          typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
        try {
          setCombineProgressLabel("Submitting join to Athena…");
          setCombineProgress(10);
          tick = setInterval(() => {
            setCombineProgress((p) => Math.min(p + 2, 92));
          }, 500);

          const res = await fetch("/api/data-lake/join-sheets-cte", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({
              lake: leftProv.lake,
              table: leftProv.table,
              compose: leftProv.composeSpec,
              filters: leftProv.composeFilters || null,
              joins: [
                {
                  targetSheetId: combineRightSheetId,
                  joinType: joinTypeApi,
                  leftColumn: leftKeyCol,
                  rightColumn: rightKeyCol,
                },
              ],
              sheetGraph,
            }),
          });
          const j = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(j.error || res.statusText || "Join failed");

          if (tick) clearInterval(tick);
          tick = null;
          setCombineProgressLabel("Mapping results…");
          setCombineProgress(96);

          const rawRows = Array.isArray(j.rows) ? j.rows : [];
          const colNames = Array.isArray(j.columns) ? j.columns : [];
          const outRows = athenaRowsToObjects(colNames, rawRows);
          const joinAthenaElapsedMs = Math.max(
            0,
            (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now()) - joinAthenaStarted,
          );

          const joinCard = {
            id: genRequestCardId(),
            kind: "join",
            createdAt: Date.now(),
            elapsedMs: joinAthenaElapsedMs,
            table: String(leftProv.table || ""),
            lake: String(leftProv.lake || ""),
            loadedRowCount: outRows.length,
            join: {
              mode: "server",
              joinType: joinTypeApi,
              leftSheetId: combineLeftSheetId,
              rightSheetId: combineRightSheetId,
              leftSheetLabel: String(leftSheet?.name || combineLeftSheetId),
              rightSheetLabel: String(rightSheet?.name || combineRightSheetId),
              leftColumn: leftKeyCol,
              rightColumn: rightKeyCol,
            },
          };

          const newProv = {
            kind: "compose",
            lake: leftProv.lake,
            table: leftProv.table,
            composeSpec: leftProv.composeSpec,
            composeFilters: leftProv.composeFilters || null,
            serverSheetJoins: [
              ...(Array.isArray(leftProv.serverSheetJoins) ? leftProv.serverSheetJoins : []),
              {
                targetSheetId: combineRightSheetId,
                joinType: joinTypeApi,
                leftColumn: leftKeyCol,
                rightColumn: rightKeyCol,
              },
            ],
            browserSheetJoins: [],
          };

          const defaultName = `Combine · ${String(leftSheet?.name || combineLeftSheetId)} ⟕ ${String(rightSheet?.name || combineRightSheetId)}`;
          const outName = String(combineOutputName || "").trim() || defaultName;

          if (combineDestination === "replace") {
            if (!activeSheetId) throw new Error("Missing active sheet.");
            replaceCurrentSheetData?.(outRows);
            setConnectedData?.(outRows);
            setDataSheets?.((prev) => {
              const p = prev || {};
              const sheet = p[activeSheetId] || { name: outName, data: [] };
              const existing = Array.isArray(sheet.requestCards) ? sheet.requestCards : [];
              return {
                ...p,
                [activeSheetId]: {
                  ...sheet,
                  name: outName.slice(0, 80),
                  provenance: newProv,
                  requestCards: [...existing, joinCard],
                },
              };
            });
            toast.success(`Combined on Athena (${outRows.length} rows).`);
          } else {
            addNewSheetAndActivate((newId) => {
              setSheetData(newId, outRows);
              setDataSheets?.((prev) => {
                const p = prev || {};
                const sheet = p[newId];
                if (!sheet) return prev;
                return {
                  ...p,
                  [newId]: {
                    ...sheet,
                    name: outName.slice(0, 80),
                    provenance: newProv,
                    requestCards: [joinCard],
                  },
                };
              });
            });
            toast.success(`Combined on Athena into a new sheet (${outRows.length} rows).`);
          }

          setCombineProgress(100);
          setCombineProgressLabel("Done");
          setCombineSheetsDialogOpen(false);
        } catch (e) {
          toast.error(e?.message || "Full dataset combine failed.");
        } finally {
          if (tick) clearInterval(tick);
          setCombineBusy(false);
          setCombineProgress(0);
          setCombineProgressLabel("");
        }
        return;
      }

      try {
        const combineBrowserStarted =
          typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
        const rightSuffixRaw = rightSheet?.name || combineRightSheetId || "right";
        const rightSuffix = String(rightSuffixRaw).replace(/[^a-zA-Z0-9_]/g, "_") || "right";

        const getRightOutKey = (col) => {
          return leftCols.includes(col) ? `${col}__${rightSuffix}` : col;
        };

        const outRows = [];

        if (joinType === "cross") {
          const rightOutKeys = rightCols.map((c) => getRightOutKey(c));
          for (const l of leftData) {
            const outBase = {};
            for (const lc of leftCols) outBase[lc] = l?.[lc] ?? null;

            for (const r of rightData) {
              const row = { ...outBase };
              for (let i = 0; i < rightCols.length; i++) {
                const rc = rightCols[i];
                row[rightOutKeys[i]] = r?.[rc] ?? null;
              }
              outRows.push(row);
            }
          }
        } else {
          const rightKeyIndex = new Map();
          for (let i = 0; i < rightData.length; i++) {
            const r = rightData[i];
            const v = r?.[rightKeyCol];
            const keyStr = v === null || v === undefined ? "NULL" : typeof v === "object" ? JSON.stringify(v) : String(v);
            if (!rightKeyIndex.has(keyStr)) rightKeyIndex.set(keyStr, []);
            rightKeyIndex.get(keyStr).push({ idx: i, row: r });
          }

          const rightMatchedIdxs = new Set();

          const rightAddedCols = rightCols.filter((c) => c !== rightKeyCol);
          const rightAddedOutKeys = rightAddedCols.map((c) => getRightOutKey(c));

          const leftKeyOutCol = leftKeyCol;

          const buildLeftBase = (l) => {
            const out = {};
            for (const lc of leftCols) out[lc] = l?.[lc] ?? null;
            return out;
          };

          const buildLeftNullBaseForKey = (rightRow) => {
            const out = {};
            for (const lc of leftCols) out[lc] = null;
            out[leftKeyOutCol] = rightRow?.[rightKeyCol] ?? null;
            return out;
          };

          for (const l of leftData) {
            const lKeyVal = l?.[leftKeyCol];
            const lKeyStr =
              lKeyVal === null || lKeyVal === undefined ? "NULL" : typeof lKeyVal === "object" ? JSON.stringify(lKeyVal) : String(lKeyVal);
            const matches = rightKeyIndex.get(lKeyStr) || [];

            if (matches.length > 0) {
              for (const m of matches) {
                rightMatchedIdxs.add(m.idx);
                const row = buildLeftBase(l);
                for (let i = 0; i < rightAddedCols.length; i++) {
                  row[rightAddedOutKeys[i]] = m.row?.[rightAddedCols[i]] ?? null;
                }
                outRows.push(row);
              }
            } else if (joinType === "left" || joinType === "full") {
              const row = buildLeftBase(l);
              for (let i = 0; i < rightAddedOutKeys.length; i++) row[rightAddedOutKeys[i]] = null;
              outRows.push(row);
            }
          }

          if (joinType === "right" || joinType === "full") {
            for (let i = 0; i < rightData.length; i++) {
              if (rightMatchedIdxs.has(i)) continue;
              const r = rightData[i];
              const row = buildLeftNullBaseForKey(r);
              for (let j = 0; j < rightAddedCols.length; j++) row[rightAddedOutKeys[j]] = r?.[rightAddedCols[j]] ?? null;
              outRows.push(row);
            }
          }
        }

        if (!outRows.length) {
          toast.error("Join produced no rows.");
          return;
        }

        const combineBrowserElapsedMs = Math.max(
          0,
          (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now()) - combineBrowserStarted,
        );
        const joinCard = {
          id: genRequestCardId(),
          kind: "join",
          createdAt: Date.now(),
          elapsedMs: combineBrowserElapsedMs,
          table: "",
          lake: "",
          loadedRowCount: outRows.length,
          join: {
            mode: "browser",
            crossJoin: joinType === "cross",
            joinType,
            leftSheetId: combineLeftSheetId,
            rightSheetId: combineRightSheetId,
            leftSheetLabel: String(leftSheet?.name || combineLeftSheetId),
            rightSheetLabel: String(rightSheet?.name || combineRightSheetId),
            leftColumn: joinType === "cross" ? "" : leftKeyCol,
            rightColumn: joinType === "cross" ? "" : rightKeyCol,
          },
        };

        const defaultName = `Combine · ${String(leftSheet?.name || combineLeftSheetId)} ⟕ ${String(rightSheet?.name || combineRightSheetId)}`;
        const outName = String(combineOutputName || "").trim() || defaultName;
        if (combineDestination === "new_sheet") {
          if (!addNewSheetAndActivate || !setSheetData) {
            toast.error("Sheet actions are unavailable.");
            return;
          }
          addNewSheetAndActivate((newId) => {
            setSheetData(newId, outRows);
            setDataSheets?.((prev) => {
              const p = prev || {};
              const sh = p[newId];
              if (!sh) return prev;
              return {
                ...p,
                [newId]: { ...sh, name: outName.slice(0, 80), provenance: null, requestCards: [joinCard] },
              };
            });
          });
          toast.success("Sheets combined into a new sheet (loaded rows only).");
        } else {
          replaceCurrentSheetData?.(outRows);
          setConnectedData?.(outRows);
          setDataSheets?.((prev) => {
            if (!activeSheetId) return prev;
            const p = prev || {};
            const sh = p[activeSheetId] || { name: outName, data: [] };
            const existing = Array.isArray(sh.requestCards) ? sh.requestCards : [];
            return {
              ...p,
              [activeSheetId]: {
                ...sh,
                name: outName.slice(0, 80),
                requestCards: [...existing, joinCard],
              },
            };
          });
          toast.success("Sheets combined in the current sheet (loaded rows only).");
        }
        setCombineSheetsDialogOpen(false);
      } catch (e) {
        toast.error("Combine failed.");
      }
    }, [
      addNewSheetAndActivate,
      activeSheetId,
      combineDestination,
      combineJoinType,
      combineLeftKeyCol,
      combineLeftSheetId,
      combineMergeMode,
      combineOutputName,
      combineRightKeyCol,
      combineRightSheetId,
      dataSheets,
      replaceCurrentSheetData,
      setConnectedData,
      setDataSheets,
      setSheetData,
    ]);

    const applyRemoveDuplicates = useCallback(() => {
      try {
        const rows = Array.isArray(connectedData) ? [...connectedData] : [];
        if (!rows.length) {
          toast.error("Load sheet data before removing duplicates.");
          return;
        }

        // Row-level dedupe (JSON-stable signature). Extendable later to dedupe on selected columns.
        const cols = collectColumnNames(rows);
        const seen = new Set();
        const unique = [];

        for (const r of rows) {
          const sig = cols.map((c) => `${c}:${stableStringify(r?.[c])}`).join("|");
          if (seen.has(sig)) continue;
          seen.add(sig);
          unique.push(r);
        }

        replaceCurrentSheetData?.(unique);
        setConnectedData?.(unique);
        toast.success("Duplicates removed.");
        setRemoveDupsDialogOpen(false);
      } catch (e) {
        toast.error("Failed to remove duplicates.");
      }
    }, [connectedData, replaceCurrentSheetData, setConnectedData]);

    useEffect(() => {
      if (!refineQueryOpen) return;
      const cols = sheetColumnsForProps;
      setRefineSelectedCols(new Set(cols));
      setRefineNewSheetName("");
      const firstCol = cols[0] || "";
      setRefineWhereClauses(firstCol ? [createRefineWhereClause(firstCol, dataTypes, connectedData)] : []);
    }, [refineQueryOpen, sheetColumnsForProps, dataTypes, connectedData]);

    const updateRefineWhereClause = useCallback((id, patch) => {
      setRefineWhereClauses((prev) => prev.map((clause) => (clause.id === id ? { ...clause, ...patch } : clause)));
    }, []);

    const removeRefineWhereClause = useCallback((id) => {
      setRefineWhereClauses((prev) => prev.filter((clause) => clause.id !== id));
    }, []);

    const addRefineWhereClause = useCallback(
      (column) => {
        setRefineWhereClauses((prev) => [...prev, createRefineWhereClause(column, dataTypes, connectedData)]);
      },
      [dataTypes, connectedData],
    );

    const commitRefineResult = useCallback(
      ({ projected, scope, filters, cols, elapsedMs }) => {
        const baseSheet = dataSheets[activeSheetId];
        const refineOperation = createSheetOperation(
          "refine.query",
          buildRefineQueryOperation({
            scope,
            sourceSheetId: activeSheetId,
            selectColumns: cols,
            filters,
            destination: refineDestination,
          }),
        );
        const refineCard = buildRefineRequestCard({
          baseSheet,
          sourceSheetId: activeSheetId,
          cols,
          filters,
          scope,
          elapsedMs,
          rowCount: projected.length,
        });

        const writeRefinedSheet = (targetSheetId, { name, provenance, sourceSheetId, resetHistory, scope: refineScopeLocal }) => {
          const isDerivedPreview = refineScopeLocal === "preview" && refineDestination === "new_sheet";
          setSheetData?.(targetSheetId, projected);
          setDataSheets?.((prev) => {
            const p = prev || {};
            const sh = p[targetSheetId];
            if (!sh) return prev;
            const history = resetHistory
              ? [refineOperation]
              : [...(Array.isArray(sh.operationHistory) ? sh.operationHistory : []), refineOperation];
            const existingCards = Array.isArray(sh.requestCards) ? sh.requestCards : [];
            return {
              ...p,
              [targetSheetId]: {
                ...sh,
                name: name ? name.slice(0, 80) : sh.name,
                data: projected,
                rowCount: projected.length,
                fullRowCount: projected.length,
                provenance: isDerivedPreview ? null : provenance ?? sh.provenance ?? null,
                sourceSheetId: sourceSheetId ?? sh.sourceSheetId,
                storageMode: isDerivedPreview ? "derived" : sh.storageMode || "inline",
                rehydrationStatus: isDerivedPreview ? "complete" : sh.rehydrationStatus,
                operationHistory: history,
                requestCards: resetHistory ? [refineCard] : [...existingCards, refineCard],
              },
            };
          });
        };

        if (refineDestination === "new_sheet") {
          if (!addNewSheetAndActivate || !setSheetData) {
            toast.error("Sheet actions are unavailable.");
            return false;
          }
          const defaultNm = `Refined · ${String(baseSheet?.name || activeSheetId)}`;
          const nm = String(refineNewSheetName || "").trim() || defaultNm;
          addNewSheetAndActivate((newId) => {
            writeRefinedSheet(newId, {
              name: nm,
              provenance: scope === "athena" ? baseSheet?.provenance ?? null : null,
              sourceSheetId: activeSheetId,
              resetHistory: true,
              scope,
            });
          });
          toast.success(`Created new sheet (${projected.length} rows).`);
        } else {
          replaceCurrentSheetData?.(projected);
          setConnectedData?.(projected);
          writeRefinedSheet(activeSheetId, {
            provenance: baseSheet?.provenance ?? null,
            sourceSheetId: baseSheet?.sourceSheetId || activeSheetId,
            resetHistory: false,
            scope,
          });
          toast.success(`Updated sheet (${projected.length} rows).`);
        }
        setRefineQueryOpen(false);
        return true;
      },
      [
        activeSheetId,
        addNewSheetAndActivate,
        dataSheets,
        refineDestination,
        refineNewSheetName,
        replaceCurrentSheetData,
        setConnectedData,
        setDataSheets,
        setSheetData,
      ],
    );

    const applyRefineQuery = useCallback(async () => {
      const cols = Array.from(refineSelectedCols).filter(Boolean);
      if (!cols.length) {
        toast.error("Select at least one column.");
        return;
      }
      const rows = Array.isArray(connectedData) ? connectedData : [];
      if (!rows.length) {
        toast.error("Load sheet data first.");
        return;
      }

      const refineFilters = buildRefineFiltersFromClauses(refineWhereClauses, dataTypes, connectedData);

      if (refineScope === "preview") {
        const refinePreviewStarted =
          typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
        const projected = applyRefineQueryToRows(rows, { selectColumns: cols, filters: refineFilters });
        const refineElapsedMs = Math.max(
          0,
          (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now()) - refinePreviewStarted,
        );
        commitRefineResult({
          projected,
          scope: "preview",
          filters: refineFilters,
          cols,
          elapsedMs: refineElapsedMs,
        });
        return;
      }

      if (!activeSheetId) {
        toast.error("Missing active sheet.");
        return;
      }
      const sheet = dataSheets[activeSheetId];
      const prov = sheet?.provenance;
      if (!prov || prov.kind !== "compose") {
        toast.error("Full-dataset refine needs a sheet created from a Data Lake pull (saved provenance).");
        return;
      }

      function cteSafeName(name, id) {
        let t = String(name || id || "sheet").replace(/[^a-zA-Z0-9_]+/g, "_");
        if (/^[0-9]/.test(t)) t = `s_${t}`;
        const u = t.slice(0, 60);
        return /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(u) ? u : `sheet_${String(id).replace(/\W/g, "")}`.slice(0, 60);
      }

      const graph = {};
      const walk = (id) => {
        if (graph[id]) return;
        const s = dataSheets[id];
        if (!s?.provenance) return;
        graph[id] = { name: cteSafeName(s.name, id), provenance: s.provenance };
        for (const d of s.provenance.serverSheetJoins || []) {
          if (d?.targetSheetId && dataSheets[d.targetSheetId]) walk(d.targetSheetId);
        }
      };
      walk(activeSheetId);

      if (!graph[activeSheetId]) {
        toast.error("Could not build sheet graph for Athena.");
        return;
      }

      setRefineBusy(true);
      setRefineProgressLabel("Sending query to Athena…");
      setRefineProgress(8);
      const refineAthenaStarted =
        typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
      let tick = setInterval(() => {
        setRefineProgress((p) => Math.min(p + 2, 90));
      }, 450);
      try {
        const res = await fetch("/api/data-lake/sheet-refine-athena", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sheetGraph: graph,
            rootSheetId: activeSheetId,
            selectColumns: cols,
            refineFilters,
          }),
        });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.error || res.statusText || "Request failed");
        if (tick) clearInterval(tick);
        tick = null;
        setRefineProgressLabel("Mapping column names…");
        setRefineProgress(96);
        const rawRows = Array.isArray(j.rows) ? j.rows : [];
        const colNames = Array.isArray(j.columns) ? j.columns : [];
        const outRows = athenaRowsToObjects(colNames, rawRows);
        const refineAthenaElapsedMs = Math.max(
          0,
          (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now()) - refineAthenaStarted,
        );
        commitRefineResult({
          projected: outRows,
          scope: "athena",
          filters: refineFilters,
          cols,
          elapsedMs: refineAthenaElapsedMs,
        });
        setRefineProgress(100);
        setRefineProgressLabel("Done");
      } catch (e) {
        toast.error(e?.message || "Refine query failed.");
      } finally {
        if (tick) clearInterval(tick);
        setRefineBusy(false);
        setRefineProgress(0);
        setRefineProgressLabel("");
      }
    }, [
      activeSheetId,
      commitRefineResult,
      connectedData,
      dataSheets,
      dataTypes,
      refineScope,
      refineSelectedCols,
      refineWhereClauses,
    ]);

    const dateColumns = useMemo(() => {
      if (!connectedData.length) return [];
      const first = connectedData[0];
      return colKeys.filter((key) => {
        const v = first[key];
        return v != null && typeof v === 'string' && DATE_LIKE.test(v);
      });
    }, [connectedData, colKeys]);

    const numberTypedFields = useMemo(() => {
      const fields = new Set();
      for (const c of connectedCols || []) {
        const field = c && typeof c === "object" && "field" in c ? c.field : c;
        if (!field) continue;
        const fromCol = typeof c === "object" && c != null ? c.cellDataType : null;
        const t = dataTypes?.[field] || fromCol;
        if (isNumberLikeSheetDataType(t)) fields.add(field);
      }
      for (const [field, t] of Object.entries(dataTypes || {})) {
        if (isNumberLikeSheetDataType(t) && field) fields.add(field);
      }
      return fields;
    }, [connectedCols, dataTypes]);

    const idOrderColumn = useMemo(() => findSheetIdOrderColumn(dataTypes), [dataTypes]);

    const displayData = useMemo(() => {
      const typedRows = coerceNumberColumnsInRows(connectedData || [], numberTypedFields);
      const withIndex = typedRows.map((r, i) => ({ ...r, _origIndex: i }));
      let out = withIndex;
      const { dateColumn, dateFrom, dateTo, sortKey, sortDir, categoryFilters } = filterState;
      if (dateColumn && (dateFrom || dateTo)) {
        out = out.filter((row) => {
          const raw = row[dateColumn];
          if (raw == null || raw === '') return false;
          const t = typeof raw === 'string' && DATE_LIKE.test(raw) ? new Date(raw).getTime() : Number(raw);
          if (Number.isNaN(t)) return true;
          if (dateFrom) {
            const from = new Date(dateFrom).getTime();
            if (t < from) return false;
          }
          if (dateTo) {
            const to = new Date(dateTo).getTime();
            if (t > to) return false;
          }
          return true;
        });
      }
      const catKeys = Object.keys(categoryFilters || {}).filter((k) => (categoryFilters[k] || []).length > 0);
      if (catKeys.length > 0) {
        out = out.filter((row) =>
          catKeys.every((col) => {
            const allowed = categoryFilters[col];
            const val = row[col];
            const s = val != null ? String(val) : '';
            return allowed.includes(s);
          })
        );
      }
      if (sortKey) {
        out = [...out].sort((a, b) => {
          const va = a[sortKey];
          const vb = b[sortKey];
          if (va == null && vb == null) return 0;
          if (va == null) return 1;
          if (vb == null) return -1;

          const ka = dateBucketToSortKey(va);
          const kb = dateBucketToSortKey(vb);
          const cmp = ka != null && kb != null ? ka - kb : String(va).localeCompare(String(vb), undefined, { numeric: true });
          return sortDir === "asc" ? cmp : -cmp;
        });
      } else if (idOrderColumn) {
        // Default stable order from _id-typed column (unless user picked an explicit Sort & filter sort).
        out = sortRowsByIdColumn(out, idOrderColumn);
      }
      return out;
    }, [connectedData, filterState, numberTypedFields, idOrderColumn]);

    const columnDefsWithMeta = useMemo(() => {
      const cols = (connectedCols || []).map((c) => {
        const field = c && typeof c === 'object' && 'field' in c ? c.field : c;
        const fl = field && field.toLowerCase();
        const isTokenId = fl && (TOKEN_ID_FIELDS.has(fl) || fl.endsWith('_conditionid') || fl.endsWith('_condition_id') || fl.endsWith('_asset_id') || fl === 'id' || fl.endsWith('id'));
        const fmt = isTokenId ? (p) => (p?.value != null ? String(p.value) : '') : undefined;
        const declaredType = (field && dataTypes?.[field]) || (typeof c === 'object' && c != null ? c.cellDataType : null);
        const agType = declaredType ? toAgGridCellDataType(declaredType) : null;
        // Token/condition IDs stay as text strings; sheet `_id` order type stays numeric in the grid.
        const forceText = isTokenId && !isSheetIdDataType(declaredType);
        return typeof c === 'object' && c !== null
          ? {
              ...c,
              ...(agType ? { cellDataType: forceText ? "text" : agType } : {}),
              valueFormatter: forceText ? fmt : c.valueFormatter,
            }
          : { field: c, ...(agType ? { cellDataType: forceText ? "text" : agType } : {}), valueFormatter: forceText ? fmt : undefined };
      });
      cols.push({ field: '_origIndex', hide: true, suppressColumnsToolPanel: true });
      return cols;
    }, [connectedCols, dataTypes]);

    const distinctByColumn = useMemo(() => {
      const map = {};
      colKeys.forEach((key) => {
        const set = new Set();
        (connectedData || []).forEach((row) => {
          const v = row[key];
          if (v != null && v !== '') set.add(String(v));
        });
        map[key] = Array.from(set).sort();
      });
      return map;
    }, [connectedData, colKeys]);

    const resetFilters = useCallback(() => {
      setFilterState({
        dateColumn: null,
        dateFrom: '',
        dateTo: '',
        sortKey: null,
        sortDir: 'asc',
        categoryFilters: {},
      });
      toast('Filters reset to original data');
    }, []);

    const setCategoryFilter = useCallback((col, values) => {
      setFilterState((prev) => ({
        ...prev,
        categoryFilters: { ...(prev.categoryFilters || {}), [col]: values },
      }));
    }, []);

    // Export: data to download (displayData without internal _origIndex)
    const exportData = useMemo(() => {
      if (!displayData || !displayData.length) return [];
      return displayData.map(({ _origIndex, ...row }) => row);
    }, [displayData]);

    const downloadFile = useCallback((blob, filename) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    }, []);

    const downloadCSV = useCallback(() => {
      if (!exportData.length) {
        toast.error('No data to export');
        return;
      }
      const cols = colKeys.length ? colKeys : Object.keys(exportData[0] || {});
      const escape = (v) => {
        const s = v == null ? '' : String(v);
        if (s.includes(',') || s.includes('"') || s.includes('\n')) return `"${s.replace(/"/g, '""')}"`;
        return s;
      };
      const header = cols.map(escape).join(',');
      const rows = exportData.map((row) => cols.map((c) => escape(row[c])).join(','));
      const csv = [header, ...rows].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      downloadFile(blob, `export-${Date.now()}.csv`);
      toast.success('CSV downloaded');
    }, [exportData, colKeys, downloadFile]);

    const downloadJSON = useCallback(() => {
      if (!exportData.length) {
        toast.error('No data to export');
        return;
      }
      const json = JSON.stringify(exportData, null, 2);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
      downloadFile(blob, `export-${Date.now()}.json`);
      toast.success('JSON downloaded');
    }, [exportData, downloadFile]);

    const downloadXLSX = useCallback(() => {
      if (!exportData.length) {
        toast.error('No data to export');
        return;
      }
      const ws = XLSX.utils.json_to_sheet(exportData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
      XLSX.writeFile(wb, `export-${Date.now()}.xlsx`);
      toast.success('Excel file downloaded');
    }, [exportData]);

    const gridApiRef = useRef(null);
    const didInitialColumnAutoSizeRef = useRef(false);

    useEffect(() => {
        didInitialColumnAutoSizeRef.current = false;
    }, [activeSheetId]);

    // Apply settings across all columns. Do not use flex + fitGridWidth on Connect sheets — they block drag resize.
    const defaultColDef = useMemo(
        () => ({
            filter: true,
            editable: true,
            resizable: true,
            suppressAutoSize: false,
            minWidth: fillViewport ? 72 : 80,
        }),
        [fillViewport],
    );

    const autoSizeStrategy = useMemo(
        () =>
            fillViewport
                ? undefined
                : {
                      type: "fitGridWidth",
                      defaultMinWidth: 100,
                  },
        [fillViewport],
    );

    const onGridReady = useCallback((event) => {
        gridApiRef.current = event.api;
    }, []);

    const onFirstDataRendered = useCallback(
        (event) => {
            const api = event.api;
            if (!api || !fillViewport || didInitialColumnAutoSizeRef.current) return;
            if (!(displayData?.length > 0)) return;
            didInitialColumnAutoSizeRef.current = true;
            autoSizeAgGridColumnsToContent(api);
        },
        [displayData, fillViewport],
    );

    // Purple flash when live feed upserts land on the sheet the user is viewing.
    const lastFlashedLiveKeyRef = useRef(null);
    useEffect(() => {
        const liveFlash = activeSheet?.liveFlash;
        const revision = liveFlash?.revision;
        if (!activeSheetId || revision == null || !liveFlash?.rows) return;
        const flashKey = `${activeSheetId}:${revision}`;
        if (lastFlashedLiveKeyRef.current === flashKey) return;

        let cancelled = false;
        let raf2 = 0;
        const raf1 = requestAnimationFrame(() => {
            raf2 = requestAnimationFrame(() => {
                if (cancelled) return;
                const api = gridApiRef.current;
                if (!api) return;
                lastFlashedLiveKeyRef.current = flashKey;
                flashLiveSheetInGrid(api, liveFlash, { ensureVisible: true });
            });
        });
        return () => {
            cancelled = true;
            cancelAnimationFrame(raf1);
            if (raf2) cancelAnimationFrame(raf2);
        };
    }, [activeSheetId, activeSheet?.liveFlash, displayData]);

    const gridOptions = useMemo(
        () => ({
            singleClickEdit: true,
            stopEditingWhenCellsLoseFocus: true,
            // Accept numeric strings for number-typed columns (JSON/Athena often leave counts/sums as strings).
            dataTypeDefinitions: {
              number: {
                extendsDataType: "number",
                baseDataType: "number",
                valueParser: (params) => {
                  const raw = params?.newValue;
                  if (raw == null) return null;
                  if (typeof raw === "string" && raw.trim() === "") return null;
                  return parseNumberTypedCell(raw);
                },
                valueFormatter: (params) => {
                  const v = params?.value;
                  if (v == null || v === "") return "";
                  if (typeof v === "number" && Number.isFinite(v)) return String(v);
                  const n = parseNumberTypedCell(v);
                  return n != null ? String(n) : "";
                },
                dataTypeMatcher: (value) =>
                  typeof value === "number" ||
                  (typeof value === "string" && parseNumberTypedCell(value) != null),
              },
            },
            onCellClicked: () =>
                toast(`Hit Enter to accept change`, {
                    duration: 5000,
                }),
            ...(fillViewport ? { rowHeight: 22, headerHeight: 24 } : {}),
        }),
        [fillViewport],
    );

    const updateCellData = (row, field, newValue) => {
        if (field === '_origIndex' || field === '_lychee_row_id') return;
        if (newValue === "PRETTY PLEASE DELETE ROW") {
            handleDeleteRow(row);
            return;
        }
        const identity = sheetRowIdentityFields(row);
        const identityKey = sheetRowIdentityKey(row);
        const origIndex = row && row._origIndex;
        if (origIndex == null && !identityKey) return;
        setConnectedData((prevData) => {
          const newData = (prevData || []).map((item, index) => {
            if (identityKey && sheetRowIdentityKey(item) === identityKey) {
              return { ...item, [field]: newValue };
            }
            if (!identityKey && index === origIndex) {
              return { ...item, [field]: newValue };
            }
            return item;
          });
          return newData;
        });
        if (activeSheetId && setDataSheets && identityKey) {
          setDataSheets((prev) => {
            const sheet = prev?.[activeSheetId];
            if (!sheet) return prev;
            const nextOverlay = mergeUserRowOverlays(sheet.userRowOverlay, {
              [identityKey]: { [field]: newValue, ...(identity || {}) },
            });
            return { ...prev, [activeSheetId]: { ...sheet, userRowOverlay: nextOverlay } };
          });
        }
        appendActiveSheetOperation("manual.cell.patch", {
          rowKey: identityKey || origIndex,
          column: field,
          value: newValue,
          ...(identity ? { identity } : {}),
        });
        toast('Data updated. Chart updated!', { duration: 5000 });
    };

    const handleAddRow = () => {
        const newRow = {};
        colKeys.forEach((key) => { newRow[key] = ''; });
        setConnectedData([...(connectedData || []), newRow])

        toast(`New Row added!`, {
            duration: 5000
        })   
    }

    const handleAddColumn = (name) => {
        let newCols = [...connectedCols, { field: name }];
        setConnectedCols(newCols);
        //adding col to data as well
        if(connectedData.length > 0){
            setConnectedData(prevData => {
                // Create a new array with updated data
                const newData = prevData.map((item, index) => {
                    return { ...item, [name]: '' }; // Update the specific field value
                });
                return newData;
              });
        }else{
            setConnectedData(prevData => {
                return prevData.map(item => {
                  return { ...item, [name]: '' };
                }).concat([{ [name]: '' }]);
              });
        }
        setColAddOpen(false)
        appendActiveSheetOperation("computed.column", {
            column: name,
            expression: { kind: "manual-empty-column" },
        });

        toast(`New Column added!`, {
            duration: 5000
        })   
    }

    const handleInputChange = (event) => {
        setColumnName(event.target.value);
      };
    
    const handleSubmit = () => {
        if (!columnName?.trim()) return;
        handleAddColumn(columnName.trim());
        setColumnName('');
    };

    const handleDeleteRow = (row) => {
        const origIndex = row && row._origIndex;
        if (origIndex == null) return;
        setConnectedData((prevData) => prevData.filter((_, index) => index !== origIndex));
        appendActiveSheetOperation("manual.row.delete", { rowKey: origIndex });
        toast('Row deleted!', { duration: 5000 });
    };

    const setConnectDataLakePullState = contextStateV2?.setConnectDataLakePullState;

    const handleClearSheet = useCallback(() => {
        if (!activeSheetId) return;
        const result = removeDataSheetFromWorkspace({
            sheetId: activeSheetId,
            dataSheets,
            activeSheetId,
            setDataSheets,
            setActiveSheetId,
            setChartSheets,
            liveStreamActions,
        });
        if (!result) return;

        setConnectDataLakePullState?.({
            loading: false,
            label: "",
            progress: 0,
            error: null,
            largePullView: null,
        });

        if (
            fillViewport &&
            viewing === "connectDataHome" &&
            !connectHomeAnySheetHasData(result.dataSheets, result.connectedData)
        ) {
            setConnectHomeAnalyzeActive?.(false);
            requestConnectComposeScroll?.();
        }

        toast(result.resetToEmptySheet ? "Sheet cleared!" : "Sheet removed!", {
            duration: 3000,
        });
    }, [
        activeSheetId,
        dataSheets,
        fillViewport,
        liveStreamActions,
        requestConnectComposeScroll,
        setActiveSheetId,
        setChartSheets,
        setConnectDataLakePullState,
        setConnectHomeAnalyzeActive,
        setDataSheets,
        viewing,
    ]);
    

    useEffect(()=>{
        startNew && setConnectedData([])
    }, [startNew])

    return (
        <div
            className={cn(
                "w-full min-w-0 text-foreground",
                fillViewport ? connectGridViewportShellClass : "h-full",
            )}
            style={fillViewport ? { width: "100%" } : { height: "100%", width: "100%" }}
        >
            <Alert className="mt-4 sm:hidden">
                <div className="flex gap-2 place-items-center"><TrafficCone className="w-8 h-8"/>
                    <div className="">
                        <p className="text-xs">Looks like you&apos;re on-the-go!</p>
                        <p className="text-xs text-muted-foreground">I tried to keep it mobile-friendly, but Lychee really flexes its muscles on bigger screens.</p>
                    </div>
                </div>
            </Alert>  
            {(activeSheetId || isSheetLoading) && (
            <Tabs defaultValue="table" className={cn(fillViewport ? connectGridViewportTabsClass : "w-full min-w-0")}>
              {isSheetLoading ? (
                <GridToolbarSkeleton compact={fillViewport} />
              ) : (
              <>
              <div
                className={cn(
                  "flex flex-wrap items-center gap-2 border-b py-2",
                  fillViewport && connectGridToolbarCompactClass,
                  fillViewport && connectGridToolbarButtonCompactClass,
                )}
              >
                <TabsList className={cn("h-9", fillViewport && "h-7 p-0.5")}>
                  <TabsTrigger value="table" className={cn("text-xs", fillViewport && "px-2 py-1 text-[11px]")}>
                    Table
                  </TabsTrigger>
                  <TabsTrigger
                    value="sort-filter"
                    className={cn("gap-1 text-xs", fillViewport && "px-2 py-1 text-[11px]")}
                  >
                    <Filter className={cn("h-3.5 w-3.5", fillViewport && "h-3 w-3")} />
                    Sort & filter
                  </TabsTrigger>
                </TabsList>
                <div className="h-4 w-px shrink-0 bg-border" />
                {/* Sheet Properties dropdown (keeps existing Add Column dialog code) */}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" className="h-8 text-xs gap-1">
                      Sheet Properties
                      <ChevronDown className="h-3.5 w-3.5" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-56">
                    <DropdownMenuItem
                      className="text-xs"
                      onSelect={(e) => {
                        e.preventDefault();
                        setColAddOpen(true);
                      }}
                    >
                      + Add Column
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="text-xs"
                      onSelect={(e) => {
                        e.preventDefault();
                        handleAddRow?.();
                      }}
                    >
                      + Add Row
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-xs"
                      onSelect={(e) => {
                        e.preventDefault();
                        setSheetPropsDialogOpen(true);
                      }}
                    >
                      Column Properties
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                <Dialog open={colAddOpen} onOpenChange={setColAddOpen}>
                  <DialogContent className="sm:max-w-[425px]">
                    <DialogHeader>
                      <DialogTitle>Add Column</DialogTitle>
                      <DialogDescription>Name your column</DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-4 py-4">
                      <div className="grid grid-cols-4 items-center gap-4">
                        <Label htmlFor="name" className="text-right">Name</Label>
                        <Input
                          id="name"
                          value={columnName}
                          onChange={handleInputChange}
                          className="col-span-3"
                          onKeyDown={(e) => e.key === 'Enter' && handleSubmit()}
                        />
                      </div>
                    </div>
                    <DialogFooter>
                      <Button type="button" onClick={() => handleSubmit()}>Save changes</Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>

                <Dialog open={sheetPropsDialogOpen} onOpenChange={setSheetPropsDialogOpen}>
                  <DialogContent className="sm:max-w-2xl">
                    <DialogHeader>
                      <DialogTitle>Column Properties</DialogTitle>
                      <DialogDescription>
                        Manage column order, names, types, and deletes.
                      </DialogDescription>
                    </DialogHeader>
                    <div className="max-h-[60vh] overflow-y-auto pr-1">
                      <DragDropContext onDragEnd={onDragEnd}>
                        <Droppable droppableId="columns">
                          {(provided) => (
                            <div
                              ref={provided.innerRef}
                              {...provided.droppableProps}
                              className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-2"
                            >
                              {(connectedCols || []).length ? (
                                (connectedCols || []).map((col, index) => {
                                  const colName = String(getColField(col) || "");
                                  const t = dataTypes?.[colName] || "text";
                                  const isEditing = editingColIndex === index;

                                  return (
                                    <Draggable key={`${colName}::${index}`} draggableId={String(colName)} index={index}>
                                      {(dragProvided) => (
                                        <div
                                          ref={dragProvided.innerRef}
                                          {...dragProvided.draggableProps}
                                          className="rounded-md border bg-muted/20 px-3 py-2"
                                        >
                                          <div className="flex items-start justify-between gap-2">
                                            <div className="flex items-center gap-2 min-w-0 flex-1">
                                              <GripVertical
                                                className="text-slate-400 w-4 h-4 shrink-0"
                                                {...dragProvided.dragHandleProps}
                                              />
                                              <div className="min-w-0">
                                                {isEditing ? (
                                                  <Input
                                                    className="h-7 text-xs font-mono"
                                                    value={editingColName}
                                                    onChange={(e) => setEditingColName(e.target.value)}
                                                    onKeyDown={(e) => e.key === "Enter" && handleSaveColumnName(index)}
                                                  />
                                                ) : (
                                                  <p className="font-mono text-xs font-medium truncate" title={colName}>
                                                    {colName}
                                                  </p>
                                                )}
                                              </div>
                                            </div>

                                            <div className="flex items-center gap-2">
                                              {isEditing ? (
                                                <div
                                                  className="bg-lychee_green/30 p-2 rounded-full flex place-items-center place-content-center text-foreground cursor-pointer hover:bg-lychee_green/40 hover:text-muted-foreground"
                                                  onClick={() => handleSaveColumnName(index)}
                                                >
                                                  Save
                                                </div>
                                              ) : (
                                                <div
                                                  className="bg-yellow-400/30 p-2 w-6 h-6 rounded-full flex place-items-center place-content-center text-foreground cursor-pointer hover:bg-lychee_green/40 hover:text-muted-foreground"
                                                  onClick={() => {
                                                    setEditingColIndex(index);
                                                    setEditingColName(colName);
                                                  }}
                                                  title="Rename column"
                                                >
                                                  <Pencil className="w-3 h-3" />
                                                </div>
                                              )}
                                              <div
                                                className="bg-red-400/30 p-2 w-6 h-6 rounded-full flex place-items-center place-content-center text-foreground cursor-pointer hover:bg-lychee_green/40 hover:text-muted-foreground"
                                                onClick={() => handleDeleteColumn(index)}
                                                title="Delete column"
                                              >
                                                <Trash className="w-3 h-3" />
                                              </div>
                                            </div>
                                          </div>

                                          <div className="mt-2 flex items-center justify-between gap-2">
                                            <p className="text-[11px] text-muted-foreground shrink-0">type</p>
                                            <select
                                              value={t}
                                              onChange={(e) => handleTypeChange(index, e.target.value)}
                                              className="h-7 text-xs rounded-md border bg-background px-2"
                                            >
                                              <option value="text">Text</option>
                                              <option value="number">Number</option>
                                              <option value="id">_id</option>
                                              <option value="boolean">Boolean</option>
                                              <option value="date">Date</option>
                                              <option value="dateString">DateString</option>
                                              <option value="object">Object</option>
                                            </select>
                                          </div>
                                        </div>
                                      )}
                                    </Draggable>
                                  );
                                })
                              ) : (
                                <p className="text-xs text-muted-foreground col-span-2">No columns found.</p>
                              )}
                              {provided.placeholder}
                            </div>
                          )}
                        </Droppable>
                      </DragDropContext>
                    </div>
                    <DialogFooter className="gap-2 sm:gap-0">
                      <Button type="button" variant="outline" onClick={() => setSheetPropsDialogOpen(false)}>
                        Close
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>

                {isProvenancePreviewSheet ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100">
                    <span>
                      Preview loaded from saved project.
                      {activeSheet?.fullRowCount != null ? ` Full sheet has ${Number(activeSheet.fullRowCount).toLocaleString()} rows.` : ""}
                    </span>
                    {Array.isArray(activeSheet?.operationHistory) && activeSheet.operationHistory.length > 0 ? (
                      <span className="text-amber-800/80 dark:text-amber-200/80">
                        {activeSheet.operationHistory.length} saved operation{activeSheet.operationHistory.length === 1 ? "" : "s"}.
                      </span>
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs bg-background"
                      disabled={rehydrateBusy}
                      onClick={rehydrateActiveSheet}
                    >
                      {rehydrateBusy ? "Reloading..." : "Reload full data"}
                    </Button>
                  </div>
                ) : null}

                <TooltipProvider delayDuration={200}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-8 w-8 shrink-0"
                        aria-label="Mathematics Operations"
                        onClick={() => {
                          startNewMathOperation();
                          setMathDialogOpen(true);
                        }}
                      >
                        <Sigma className="h-4 w-4" aria-hidden />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="text-xs">
                      Mathematics Operations
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
                <TooltipProvider delayDuration={200}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-8 w-8 shrink-0"
                        aria-label="If / else"
                        onClick={() => setIfElseDialogOpen(true)}
                      >
                        <Code className="h-4 w-4" aria-hidden />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="text-xs">
                      If / else
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
                <Dialog open={ifElseDialogOpen} onOpenChange={setIfElseDialogOpen}>
                  <DialogContent className="max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden sm:max-w-2xl">
                    <DialogHeader>
                      <DialogTitle>If / else</DialogTitle>
                      <DialogDescription>
                        Set conditional values per row and write the result as a new column.
                      </DialogDescription>
                    </DialogHeader>
                    <div className="min-h-0 space-y-3 overflow-y-auto py-2 pr-1">
                      <div className="flex items-center gap-2 overflow-x-auto pb-1">
                        <Tabs
                          value={activeIfElseTabId || ifElseTabs[0]?.id || ""}
                          onValueChange={setActiveIfElseTabId}
                          className="min-w-0 flex-1"
                        >
                          <TabsList className="h-auto w-fit max-w-full flex-wrap justify-start p-0.5">
                            {ifElseTabs.map((tab) => (
                              <TabsTrigger
                                key={tab.id}
                                value={tab.id}
                                className="h-7 max-w-[9rem] truncate px-2 text-xs"
                              >
                                {tab.column || tab.savedColumn || "New column"}
                              </TabsTrigger>
                            ))}
                          </TabsList>
                        </Tabs>
                        <Button type="button" variant="outline" size="sm" className="h-7 shrink-0 text-xs" onClick={addIfElseTab}>
                          + Column
                        </Button>
                      </div>
                      {activeIfElseTab ? (
                        <>
                          <div className="space-y-1">
                            <Label className="text-xs">Resulting column name</Label>
                            <Input
                              className={cn(
                                "h-9 text-xs",
                                ifElseApplyState.fieldErrors.column && APPLY_FIELD_ERROR_CLASS,
                              )}
                              value={activeIfElseTab.column}
                              onChange={(e) => {
                                updateActiveIfElseTab({ column: e.target.value });
                                if (ifElseApplyState.error) setIfElseApplyState(EMPTY_MODAL_APPLY_STATE);
                              }}
                              spellCheck={false}
                              placeholder={nextFreeResultColumnName()}
                            />
                            {ifElseApplyState.fieldErrors.column ? (
                              <p className="text-[10px] text-destructive">{ifElseApplyState.fieldErrors.column}</p>
                            ) : null}
                            {activeIfElseTab.savedColumn &&
                            String(activeIfElseTab.column || "").trim() &&
                            activeIfElseTab.savedColumn !== String(activeIfElseTab.column || "").trim() ? (
                              <p className="text-[10px] text-muted-foreground">
                                Applying will create a new column tab and keep &quot;{activeIfElseTab.savedColumn}&quot; unchanged.
                              </p>
                            ) : null}
                          </div>
                          <div className="space-y-3">
                            {(Array.isArray(activeIfElseTab.clauses) ? activeIfElseTab.clauses : []).map((clause, idx) => {
                              const condition = clause.condition || {};
                              return (
                                <div key={clause.id} className="space-y-2 rounded-lg border border-border/70 p-2">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                      {idx === 0 ? "If" : `Else if ${idx}`}
                                    </span>
                                    {(activeIfElseTab.clauses || []).length > 1 ? (
                                      <button
                                        type="button"
                                        className="inline-flex h-2 w-2 items-center justify-center rounded-full bg-red-500 hover:bg-red-600"
                                        aria-label={`Remove condition ${idx + 1}`}
                                        onClick={() => removeIfElseClause(clause.id)}
                                      />
                                    ) : null}
                                  </div>
                                  <div className="grid gap-2 sm:grid-cols-[1.1fr_0.7fr_0.8fr_1.1fr]">
                                    <Select value={condition.leftColumn || "__"} onValueChange={(v) => {
                                      updateIfElseClause(clause.id, { condition: { leftColumn: v === "__" ? "" : v } });
                                      if (ifElseApplyState.error) setIfElseApplyState(EMPTY_MODAL_APPLY_STATE);
                                    }}>
                                      <SelectTrigger className={cn(
                                        "h-9 text-xs",
                                        ifElseApplyState.fieldErrors[`clause.${clause.id}.leftColumn`] && APPLY_FIELD_ERROR_CLASS,
                                      )}>
                                        <SelectValue placeholder="Column" />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="__">—</SelectItem>
                                        {sheetColumnNamesForMath.map((c) => (
                                          <SelectItem key={`ifelse-left-${clause.id}-${c}`} value={c} className="font-mono text-xs">
                                            {c}
                                          </SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                    <Select value={condition.operator || "="} onValueChange={(v) => updateIfElseClause(clause.id, { condition: { operator: v } })}>
                                      <SelectTrigger className="h-9 text-xs">
                                        <SelectValue />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="=">=</SelectItem>
                                        <SelectItem value="!=">!=</SelectItem>
                                        <SelectItem value=">">&gt;</SelectItem>
                                        <SelectItem value=">=">&gt;=</SelectItem>
                                        <SelectItem value="<">&lt;</SelectItem>
                                        <SelectItem value="<=">&lt;=</SelectItem>
                                        <SelectItem value="contains">contains</SelectItem>
                                        <SelectItem value="not_contains">does not contain</SelectItem>
                                        <SelectItem value="is_empty">is empty</SelectItem>
                                        <SelectItem value="is_not_empty">is not empty</SelectItem>
                                      </SelectContent>
                                    </Select>
                                    <Select value={condition.rightKind || "raw"} onValueChange={(v) => updateIfElseClause(clause.id, { condition: { rightKind: v } })}>
                                      <SelectTrigger className="h-9 text-xs">
                                        <SelectValue />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="raw">Raw</SelectItem>
                                        <SelectItem value="column">Column</SelectItem>
                                      </SelectContent>
                                    </Select>
                                    {condition.rightKind === "column" ? (
                                      <Select value={condition.rightColumn || "__"} onValueChange={(v) => {
                                        updateIfElseClause(clause.id, { condition: { rightColumn: v === "__" ? "" : v } });
                                        if (ifElseApplyState.error) setIfElseApplyState(EMPTY_MODAL_APPLY_STATE);
                                      }}>
                                        <SelectTrigger className={cn(
                                          "h-9 text-xs",
                                          ifElseApplyState.fieldErrors[`clause.${clause.id}.rightColumn`] && APPLY_FIELD_ERROR_CLASS,
                                        )}>
                                          <SelectValue placeholder="Column" />
                                        </SelectTrigger>
                                        <SelectContent>
                                          <SelectItem value="__">—</SelectItem>
                                          {sheetColumnNamesForMath.map((c) => (
                                            <SelectItem key={`ifelse-right-${clause.id}-${c}`} value={c} className="font-mono text-xs">
                                              {c}
                                            </SelectItem>
                                          ))}
                                        </SelectContent>
                                      </Select>
                                    ) : (
                                      <Input
                                        className={cn(
                                          "h-9 text-xs",
                                          ifElseApplyState.fieldErrors[`clause.${clause.id}.rightValue`] && APPLY_FIELD_ERROR_CLASS,
                                        )}
                                        value={condition.rightValue ?? ""}
                                        onChange={(e) => {
                                          updateIfElseClause(clause.id, { condition: { rightValue: e.target.value } });
                                          if (ifElseApplyState.error) setIfElseApplyState(EMPTY_MODAL_APPLY_STATE);
                                        }}
                                        placeholder='Value or ["Rain", "Wind"]'
                                        disabled={["is_empty", "is_not_empty"].includes(condition.operator)}
                                      />
                                    )}
                                  </div>
                                  {renderMathOperandEditor("Then", clause.then, (next) => updateIfElseClause(clause.id, { then: next }))}
                                </div>
                              );
                            })}
                            <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={addIfElseClause}>
                              + Else if
                            </Button>
                            {renderMathOperandEditor("Else", activeIfElseTab.elseResult, (next) => updateActiveIfElseTab({ elseResult: next }))}
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Preview equation</Label>
                            <div className="min-h-9 rounded-md border border-border/60 bg-muted/20 px-2 py-1 text-xs flex items-center font-mono leading-snug">
                              <span className="line-clamp-2">
                                {`${activeIfElseTab.column || nextFreeResultColumnName()} = if ${activeIfElseTab.clauses?.[0]?.condition?.leftColumn || "column"} ${activeIfElseTab.clauses?.[0]?.condition?.operator || "="} ${activeIfElseTab.clauses?.[0]?.condition?.rightKind === "column" ? (activeIfElseTab.clauses?.[0]?.condition?.rightColumn || "column") : (activeIfElseTab.clauses?.[0]?.condition?.rightValue || "value")} then ... else ...`}
                              </span>
                            </div>
                          </div>
                        </>
                      ) : null}
                      <div className="space-y-1">
                        <Label className="text-xs">Apply to</Label>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            className="h-8 text-xs"
                            variant={mathDestination === "current_sheet" ? "default" : "outline"}
                            onClick={() => setMathDestination("current_sheet")}
                          >
                            Current sheet
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            className="h-8 text-xs"
                            variant={mathDestination === "new_sheet" ? "default" : "outline"}
                            onClick={() => setMathDestination("new_sheet")}
                          >
                            New sheet
                          </Button>
                        </div>
                      </div>
                    </div>
                    <div className="space-y-2 border-t border-border/60 px-1 pt-2">
                      {ifElseApplyState.busy ? (
                        <ConnectProgressWithLabel
                          label={ifElseApplyState.label || "Applying…"}
                          progress={ifElseApplyState.progress}
                        />
                      ) : null}
                      {ifElseApplyState.error ? (
                        <Alert variant="destructive" className="py-2">
                          <AlertTitle className="text-xs">Could not apply</AlertTitle>
                          <AlertDescription className="text-xs">{ifElseApplyState.error}</AlertDescription>
                        </Alert>
                      ) : null}
                    </div>
                    <DialogFooter className="gap-2 sm:gap-0">
                      <Button type="button" variant="outline" onClick={() => setIfElseDialogOpen(false)} disabled={ifElseApplyState.busy}>
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        onClick={() => void applyIfElseOperation()}
                        disabled={ifElseApplyState.busy}
                      >
                        {ifElseApplyState.busy ? "Applying…" : "Apply to sheet"}
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
                <Dialog
                  open={mathDialogOpen}
                  onOpenChange={(open) => {
                    setMathDialogOpen(open);
                    if (!open) setMathEditingOpId(null);
                  }}
                >
                  <DialogContent className="max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden sm:max-w-5xl">
                    <DialogHeader>
                      <DialogTitle>Mathematics Operations</DialogTitle>
                      <DialogDescription>
                        Build row-wise calculations, statistical transforms, and quant workflows on your sheet data.
                      </DialogDescription>
                    </DialogHeader>
                    <div className="min-h-0 grid gap-3 overflow-hidden md:grid-cols-[minmax(0,1fr)_240px]">
                      <div className="min-h-0 space-y-3 overflow-y-auto py-2 pr-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-medium text-foreground">
                            {mathEditingOpId ? "Edit operation" : "New operation"}
                          </p>
                          <Button
                            type="button"
                            size="sm"
                            variant={mathEditingOpId ? "default" : "outline"}
                            className="h-7 text-xs"
                            onClick={startNewMathOperation}
                          >
                            New operation
                          </Button>
                        </div>
                      <Tabs
                        value={mathDialogTab}
                        onValueChange={(v) => {
                          setMathDialogTab(v);
                          if (v !== "stats") {
                            setStatsStdDevActive(false);
                            setStatsCumsumActive(false);
                            setStatsBucketActive(false);
                          }
                          if (v === "basic" && mathOp === "pct_growth") setMathOp("subtract");
                        }}
                        className="w-full"
                      >
                        <TabsList className="w-fit flex-wrap p-0.5 h-auto bg-slate-100 dark:bg-slate-800">
                          <TabsTrigger value="basic" className="h-7 px-2 text-xs">
                            Basic
                          </TabsTrigger>
                          <TabsTrigger value="functions" className="h-7 px-2 text-xs">
                            Functions
                          </TabsTrigger>
                          <TabsTrigger value="stats" className="h-7 px-2 text-xs">
                            Stats
                          </TabsTrigger>
                          <TabsTrigger value="summary" className="h-7 px-2 text-xs">
                            Summary row
                          </TabsTrigger>
                          <TabsTrigger value="multi_summary" className="h-7 px-2 text-xs">
                            Multi-sheet summary
                          </TabsTrigger>
                          <TabsTrigger value="quant" className="h-7 px-2 text-xs">
                            Quant Operations
                          </TabsTrigger>
                        </TabsList>
                        <TabsContent value="basic" className="mt-2 space-y-3">
                          <div className="space-y-1">
                            <Label className="text-xs">Operation</Label>
                            <Select value={mathOp} onValueChange={setMathOp}>
                              <SelectTrigger className="h-9 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="add">Add (A + B)</SelectItem>
                                <SelectItem value="subtract">Subtract (A − B)</SelectItem>
                                <SelectItem value="multiply">Multiply (A × B)</SelectItem>
                                <SelectItem value="divide">{"Divide (A \u00f7 B)"}</SelectItem>
                                <SelectItem value="abs">Absolute value (|A|)</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className={`grid gap-3 ${mathOp === "abs" ? "" : "sm:grid-cols-2"}`}>
                            <div className="space-y-1">
                              <Label className="text-xs">Column A</Label>
                              <Select
                                value={mathBasicColA || "__"}
                                onValueChange={(v) => setMathBasicColA(v === "__" ? "" : v)}
                              >
                                <SelectTrigger className="h-9 text-xs">
                                  <SelectValue placeholder="Select column" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="__">—</SelectItem>
                                  <MathOperandSelectItems
                                    sheetColumnGroups={mathSheetColumnGroups}
                                    summaryOptions={summarySelectOptions}
                                    keyPrefix="math-basic-a"
                                  />
                                </SelectContent>
                              </Select>
                            </div>
                            {mathOp !== "abs" ? (
                              <div className="space-y-1">
                                <Label className="text-xs">Column B</Label>
                                <Select
                                  value={mathBasicColB || "__"}
                                  onValueChange={(v) => setMathBasicColB(v === "__" ? "" : v)}
                                >
                                  <SelectTrigger className="h-9 text-xs">
                                    <SelectValue placeholder="Select column" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="__">—</SelectItem>
                                    <MathOperandSelectItems
                                      sheetColumnGroups={mathSheetColumnGroups}
                                      summaryOptions={summarySelectOptions}
                                      keyPrefix="math-basic-b"
                                    />
                                  </SelectContent>
                                </Select>
                              </div>
                            ) : null}
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">New column name</Label>
                            <Input
                              className="h-9 text-xs"
                              value={mathOutCol}
                              onChange={(e) => setMathOutCol(e.target.value)}
                              spellCheck={false}
                              placeholder={nextFreeResultColumnName()}
                            />
                          </div>
                          {mathBasicColA && (mathOp === "abs" || mathBasicColB) ? (
                            <div className="space-y-1">
                              <Label className="text-xs">Preview</Label>
                              <div className="rounded-md border border-border/60 bg-muted/20 px-2 py-1.5 text-xs font-mono text-muted-foreground">
                                {mathOp === "abs"
                                  ? `${mathOutCol || nextFreeResultColumnName()} = |${
                                      formatMathOperandLabel(mathBasicColA)
                                    }| (per row)`
                                  : `${mathOutCol || nextFreeResultColumnName()} = ${
                                      formatMathOperandLabel(mathBasicColA)
                                    } ${
                                      mathOp === "add" ? "+" : mathOp === "subtract" ? "−" : mathOp === "multiply" ? "×" : "÷"
                                    } ${
                                      formatMathOperandLabel(mathBasicColB)
                                    } (per row)`}
                              </div>
                            </div>
                          ) : null}
                        </TabsContent>
                        <TabsContent value="functions" className="mt-2">
                          <div className="space-y-3">
                            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-2 items-end">
                              <div className="space-y-1">
                                <Label className="text-xs">Resulting column name</Label>
                                <Input
                                  className="h-9 text-xs"
                                  value={mathOutCol}
                                  onChange={(e) => setMathOutCol(e.target.value)}
                                  spellCheck={false}
                                  placeholder={nextFreeResultColumnName()}
                                />
                              </div>
                              <div className="h-9 px-2 flex items-center text-sm font-semibold text-muted-foreground">=</div>
                              <div className="space-y-1">
                                <Label className="text-xs">Operation type</Label>
                                <Select
                                  value={mathFunctionType}
                                  onValueChange={(v) => {
                                    setMathFunctionType(v);
                                    if (v === "column" && mathOp === "pct_growth") setMathOp("subtract");
                                  }}
                                >
                                  <SelectTrigger className="h-9 text-xs">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="row_operation">Basic row operation</SelectItem>
                                    <SelectItem value="column">Column</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                            </div>

                            {mathFunctionType === "column" ? (
                              <>
                                <div className="space-y-1">
                                  <Label className="text-xs">Operation</Label>
                                  <Select value={mathOp} onValueChange={setMathOp}>
                                    <SelectTrigger className="h-9 text-xs">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="add">Add (A + B)</SelectItem>
                                      <SelectItem value="subtract">Subtract (A − B)</SelectItem>
                                      <SelectItem value="multiply">Multiply (A × B)</SelectItem>
                                      <SelectItem value="divide">{"Divide (A \u00f7 B)"}</SelectItem>
                                    </SelectContent>
                                  </Select>
                                </div>
                                <div className="grid gap-3 sm:grid-cols-2">
                                  <div className="space-y-1">
                                    <Label className="text-xs">Column A</Label>
                                    <Select value={mathBasicColA || "__"} onValueChange={(v) => setMathBasicColA(v === "__" ? "" : v)}>
                                      <SelectTrigger className="h-9 text-xs">
                                        <SelectValue placeholder="Select column" />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="__">—</SelectItem>
                                        <MathOperandSelectItems
                                          sheetColumnGroups={mathSheetColumnGroups}
                                          summaryOptions={summarySelectOptions}
                                          keyPrefix="math-fn-basic-a"
                                        />
                                      </SelectContent>
                                    </Select>
                                  </div>
                                  <div className="space-y-1">
                                    <Label className="text-xs">Column B</Label>
                                    <Select value={mathBasicColB || "__"} onValueChange={(v) => setMathBasicColB(v === "__" ? "" : v)}>
                                      <SelectTrigger className="h-9 text-xs">
                                        <SelectValue placeholder="Select column" />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="__">—</SelectItem>
                                        <MathOperandSelectItems
                                          sheetColumnGroups={mathSheetColumnGroups}
                                          summaryOptions={summarySelectOptions}
                                          keyPrefix="math-fn-basic-b"
                                        />
                                      </SelectContent>
                                    </Select>
                                  </div>
                                </div>
                              </>
                            ) : (
                              <div className="grid gap-2 sm:grid-cols-[1.3fr_0.8fr_1fr_0.6fr_1fr] items-end">
                                <div className="space-y-1">
                                  <Label className="text-xs">Column</Label>
                                  <Select value={mathBaseCol || "__"} onValueChange={(v) => setMathBaseCol(v === "__" ? "" : v)}>
                                    <SelectTrigger className="h-9 text-xs">
                                      <SelectValue placeholder="Select column" />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="__">—</SelectItem>
                                      <MathOperandSelectItems
                                        sheetColumnGroups={mathSheetColumnGroups}
                                        summaryOptions={summarySelectOptions}
                                        keyPrefix="math-base"
                                      />
                                    </SelectContent>
                                  </Select>
                                </div>
                                {mathBaseCol ? (
                                  <div className="space-y-1">
                                    <Label className="text-xs">Mode</Label>
                                    <Select value={mathReferenceMode} onValueChange={setMathReferenceMode}>
                                      <SelectTrigger className="h-9 text-xs">
                                        <SelectValue />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="row_wise">Row-wise</SelectItem>
                                      </SelectContent>
                                    </Select>
                                  </div>
                                ) : null}
                                {mathBaseCol && mathReferenceMode === "row_wise" ? (
                                <div className="space-y-1">
                                  <Label className="text-xs">Anchor</Label>
                                  <Select value={mathCurrentRowRef} onValueChange={setMathCurrentRowRef}>
                                    <SelectTrigger className="h-9 text-xs">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="current_row">Current row</SelectItem>
                                    </SelectContent>
                                  </Select>
                                </div>
                                ) : null}
                                {mathBaseCol && mathReferenceMode === "row_wise" && mathCurrentRowRef === "current_row" ? (
                                <div className="space-y-1">
                                  <Label className="text-xs">Op</Label>
                                  <Select value={mathOp} onValueChange={setMathOp}>
                                    <SelectTrigger className="h-9 text-xs">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="add">+</SelectItem>
                                      <SelectItem value="subtract">-</SelectItem>
                                      <SelectItem value="divide">/</SelectItem>
                                      <SelectItem value="multiply">x</SelectItem>
                                      <SelectItem value="pct_growth">
                                        % ((current − relative) / relative)
                                      </SelectItem>
                                    </SelectContent>
                                  </Select>
                                </div>
                                ) : null}
                                {mathBaseCol && mathReferenceMode === "row_wise" && mathCurrentRowRef === "current_row" ? (
                                <div className="space-y-1 min-w-0">
                                  <Label className="text-[10px] leading-tight">relative row/reference val</Label>
                                  <Select
                                    value={mathRelativeRowRef}
                                    onValueChange={(v) => {
                                      setMathRelativeRowRef(v);
                                      if (isRelativeRowOffsetRef(v)) {
                                        setMathReferenceValFixed(false);
                                      }
                                    }}
                                  >
                                    <SelectTrigger className="h-9 text-xs">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent className="max-h-72">
                                      <SelectGroup>
                                        <SelectLabel className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                          Relative row
                                        </SelectLabel>
                                        <SelectItem value="prev_row">Prev row</SelectItem>
                                        <SelectItem value="next_row">Next row</SelectItem>
                                      </SelectGroup>
                                      <SelectSeparator />
                                      <MathOperandSelectItems
                                        sheetColumnGroups={mathSheetColumnGroups}
                                        summaryOptions={summarySelectOptions}
                                        keyPrefix="math-rel"
                                      />
                                    </SelectContent>
                                  </Select>
                                  {!isRelativeRowOffsetRef(mathRelativeRowRef) ? (
                                    <div className="flex items-start gap-2 pt-1">
                                      <Checkbox
                                        id="math-reference-val-fixed"
                                        checked={mathReferenceValFixed}
                                        onCheckedChange={(v) => setMathReferenceValFixed(v === true)}
                                      />
                                      <Label
                                        htmlFor="math-reference-val-fixed"
                                        className="text-[10px] font-normal leading-snug text-muted-foreground"
                                      >
                                        Reference val — use one fixed value from this selection for every row
                                        (e.g. a population mean), instead of matching row-by-row.
                                      </Label>
                                    </div>
                                  ) : null}
                                </div>
                                ) : null}
                              </div>
                            )}

                            <div className="space-y-1">
                              <Label className="text-xs">Preview equation</Label>
                              <div className="min-h-9 rounded-md border border-border/60 bg-muted/20 px-2 py-1 text-xs flex items-center font-mono leading-snug">
                                {mathFunctionType === "column" ? (
                                  `${mathOutCol || nextFreeResultColumnName()} = ${
                                    formatMathOperandLabel(mathBasicColA) || "Column A"
                                  } ${
                                    mathOp === "add" ? "+" : mathOp === "subtract" ? "−" : mathOp === "multiply" ? "×" : "÷"
                                  } ${
                                    formatMathOperandLabel(mathBasicColB) || "Column B"
                                  } (per row)${mathAsPercent ? " × 100" : ""}`
                                ) : mathOp === "pct_growth" ? (
                                  <span className="line-clamp-2">
                                    {isSummaryRefKey(mathRelativeRowRef)
                                      ? `${mathOutCol || nextFreeResultColumnName()} = (${formatMathOperandLabel(mathBaseCol) || "col"} − ${summaryRefDisplayLabel(mathRelativeRowRef)}) / ${summaryRefDisplayLabel(mathRelativeRowRef)}${mathAsPercent ? " × 100" : ""}${mathReferenceValFixed ? " · fixed ref" : ""}`
                                      : isRelativeRowOffsetRef(mathRelativeRowRef)
                                        ? `${mathOutCol || nextFreeResultColumnName()} = (${formatMathOperandLabel(mathBaseCol) || "col"} − ${formatMathOperandLabel(mathBaseCol) || "col"}@${mathRelativeRowRef === "next_row" ? "next" : "prev"}) / ${formatMathOperandLabel(mathBaseCol) || "col"}@${mathRelativeRowRef === "next_row" ? "next" : "prev"}${mathAsPercent ? " × 100" : ""} · first/last row → blank`
                                        : `${mathOutCol || nextFreeResultColumnName()} = (${formatMathOperandLabel(mathBaseCol) || "col"} − ${formatMathOperandLabel(mathRelativeRowRef) || "ref"}) / ${formatMathOperandLabel(mathRelativeRowRef) || "ref"}${mathAsPercent ? " × 100" : ""}${mathReferenceValFixed ? " · fixed ref" : ""}`}
                                  </span>
                                ) : (
                                  `${mathOutCol || nextFreeResultColumnName()} = ${
                                    formatMathOperandLabel(mathBaseCol) || "column"
                                  } (current row) ${
                                    mathOp === "add" ? "+" : mathOp === "subtract" ? "-" : mathOp === "multiply" ? "x" : "/"
                                  } ${
                                    isSummaryRefKey(mathRelativeRowRef)
                                      ? `Σ ${summaryRefDisplayLabel(mathRelativeRowRef)}`
                                      : isRelativeRowOffsetRef(mathRelativeRowRef)
                                        ? mathRelativeRowRef === "next_row"
                                          ? "next row"
                                          : "prev row"
                                        : formatMathOperandLabel(mathRelativeRowRef) || "reference"
                                  }${mathAsPercent ? " × 100" : ""}${
                                    mathReferenceValFixed && !isRelativeRowOffsetRef(mathRelativeRowRef)
                                      ? " · fixed ref"
                                      : ""
                                  }`
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <Checkbox
                                id="math-as-percent"
                                checked={mathAsPercent}
                                onCheckedChange={(v) => setMathAsPercent(v === true)}
                              />
                              <Label htmlFor="math-as-percent" className="text-xs font-normal leading-snug">
                                % mode (multiply result by 100)
                              </Label>
                            </div>
                          </div>
                        </TabsContent>
                        <TabsContent value="stats" className="mt-2 space-y-4">
                          {!statsStdDevActive && !statsCumsumActive && !statsBucketActive ? (
                            <div className="flex justify-center gap-3 py-2 flex-wrap">
                              <TooltipProvider delayDuration={200}>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="icon"
                                      className="h-14 w-14 rounded-lg"
                                      aria-label="Standard deviation"
                                      onClick={() => {
                                        setStatsStdDevActive(true);
                                        setStatsCumsumActive(false);
                                        setStatsBucketActive(false);
                                        setStatsStdOutCol((prev) => (String(prev || "").trim() ? prev : nextFreeResultColumnName()));
                                        if (!statsStdSourceCol && sheetColumnNamesForMath.length > 0) {
                                          setStatsStdSourceCol(sheetColumnNamesForMath[0]);
                                        }
                                      }}
                                    >
                                      <Sigma className="h-7 w-7" aria-hidden />
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent side="bottom" className="text-xs">
                                    standard deviation
                                  </TooltipContent>
                                </Tooltip>
                              </TooltipProvider>
                              <TooltipProvider delayDuration={200}>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button
                                      type="button"
                                      variant="outline"
                                      className="h-14 w-14 rounded-lg px-1"
                                      aria-label="Cumulative sum"
                                      onClick={() => {
                                        setStatsCumsumActive(true);
                                        setStatsStdDevActive(false);
                                        setStatsBucketActive(false);
                                        setStatsCumsumOutCol((prev) => (String(prev || "").trim() ? prev : "cumsum"));
                                        if (!statsCumsumSourceCol && sheetColumnNamesForMath.length > 0) {
                                          setStatsCumsumSourceCol(sheetColumnNamesForMath[0]);
                                        }
                                      }}
                                    >
                                      <span className="font-mono text-[11px] leading-tight">cumsum()</span>
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent side="bottom" className="text-xs">
                                    cumulative
                                  </TooltipContent>
                                </Tooltip>
                              </TooltipProvider>
                              <TooltipProvider delayDuration={200}>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button
                                      type="button"
                                      variant="outline"
                                      className="h-14 w-14 rounded-lg px-1"
                                      aria-label="Bucket"
                                      onClick={() => {
                                        setStatsBucketActive(true);
                                        setStatsStdDevActive(false);
                                        setStatsCumsumActive(false);
                                        const firstCol = sheetColumnNamesForMath[0] || "";
                                        setStatsBucketColumn((prev) => (prev && sheetColumnNamesForMath.includes(prev) ? prev : firstCol));
                                        setStatsBucketOutputColumn((prev) => (String(prev || "").trim() ? prev : "bucket"));
                                        setStatsBucketSheetName((prev) => (String(prev || "").trim() ? prev : "Bucketed sheet"));
                                      }}
                                    >
                                      <span className="font-mono text-[11px] leading-tight">Bucket</span>
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent side="bottom" className="text-xs">
                                    group rows into a new sheet
                                  </TooltipContent>
                                </Tooltip>
                              </TooltipProvider>
                            </div>
                          ) : statsStdDevActive ? (
                            <div className="space-y-3">
                              <div className="space-y-1">
                                <Label className="text-xs">Source column</Label>
                                <Select
                                  value={statsStdSourceCol || "__"}
                                  onValueChange={(v) => setStatsStdSourceCol(v === "__" ? "" : v)}
                                >
                                  <SelectTrigger className="h-9 text-xs">
                                    <SelectValue placeholder="Select column" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="__">—</SelectItem>
                                    {sheetColumnNamesForMath.map((c) => (
                                      <SelectItem key={`stats-src-${c}`} value={c} className="font-mono text-xs">
                                        {c}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                              {statsStdSourceCol ? (
                                <div className="space-y-1">
                                  <Label className="text-xs">Calculation</Label>
                                  <div className="flex flex-wrap gap-2">
                                    <Button
                                      type="button"
                                      size="sm"
                                      className="h-8 text-xs"
                                      variant={statsStdMode === "full" ? "default" : "outline"}
                                      onClick={() => setStatsStdMode("full")}
                                    >
                                      Full column
                                    </Button>
                                    <Button
                                      type="button"
                                      size="sm"
                                      className="h-8 text-xs"
                                      variant={statsStdMode === "rolling" ? "default" : "outline"}
                                      onClick={() => {
                                        setStatsStdMode("rolling");
                                        if (!String(statsRollCount || "").trim()) setStatsRollCount("4");
                                      }}
                                    >
                                      Rolling
                                    </Button>
                                  </div>
                                </div>
                              ) : null}
                              {statsStdMode === "rolling" && statsStdSourceCol ? (
                                <TooltipProvider delayDuration={200}>
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <div className="space-y-1 outline-none" tabIndex={0}>
                                        <Label className="text-xs">(roll count)</Label>
                                        <Input
                                          className="h-9 text-xs"
                                          inputMode="numeric"
                                          autoComplete="off"
                                          value={statsRollCount}
                                          onChange={(e) => setStatsRollCount(e.target.value.replace(/\D/g, ""))}
                                          spellCheck={false}
                                          placeholder="e.g. 4"
                                        />
                                      </div>
                                    </TooltipTrigger>
                                    <TooltipContent side="bottom" className="max-w-xs text-xs">
                                      How many rows to include in rolling
                                    </TooltipContent>
                                  </Tooltip>
                                </TooltipProvider>
                              ) : null}
                              {statsStdSourceCol && statsStdNumericValues.length === 0 ? (
                                <Alert variant="destructive" className="py-2">
                                  <AlertTitle className="text-xs">Not a numeric column</AlertTitle>
                                  <AlertDescription className="text-xs">
                                    This column has no numeric values. Choose a column with numbers to compute standard deviation.
                                  </AlertDescription>
                                </Alert>
                              ) : null}
                              <div className="space-y-1">
                                <Label className="text-xs">New column name</Label>
                                <Input
                                  className="h-9 text-xs"
                                  value={statsStdOutCol}
                                  onChange={(e) => setStatsStdOutCol(e.target.value)}
                                  spellCheck={false}
                                  placeholder={nextFreeResultColumnName()}
                                />
                              </div>
                              {statsStdSourceCol && statsStdNumericValues.length > 0 ? (
                                <div className="space-y-1">
                                  <Label className="text-xs">Preview</Label>
                                  <div className="rounded-md border border-border/60 bg-muted/20 px-2 py-1.5 text-xs font-mono text-muted-foreground">
                                    {statsStdMode === "full" ? (
                                      <>
                                        σ({statsStdSourceCol}) ={" "}
                                        {Number(populationStandardDeviation(statsStdNumericValues)).toLocaleString(undefined, {
                                          maximumFractionDigits: 8,
                                        })}{" "}
                                        <span className="text-[11px]">(same value in every row)</span>
                                      </>
                                    ) : statsRollCountParsed ? (
                                      <span className="text-[11px] leading-snug">
                                        Rolling σ with N = {statsRollCountParsed}: rows 1–{statsRollCountParsed - 1} are blank;
                                        from row {statsRollCountParsed}, each value is population σ of the last{" "}
                                        {statsRollCountParsed} rows in {statsStdSourceCol} (including the current row).
                                      </span>
                                    ) : (
                                      <span className="text-[11px]">
                                        Enter roll count: whole number ≥ 2, digits only.
                                      </span>
                                    )}
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          ) : statsBucketActive ? (
                            <div className="space-y-3">
                              <Alert className="py-2">
                                <AlertTitle className="text-xs">Bucket creates a new sheet</AlertTitle>
                                <AlertDescription className="text-xs">
                                  This groups the selected sheet into bucket rows. The current sheet will not be changed.
                                </AlertDescription>
                              </Alert>
                              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                                <Tabs
                                  value={activeBucketTabId || bucketTabs[0]?.id || ""}
                                  onValueChange={handleBucketTabChange}
                                  className="min-w-0 flex-1"
                                >
                                  <TabsList className="h-auto w-fit max-w-full flex-wrap justify-start p-0.5">
                                    {bucketTabs.map((tab) => (
                                      <TabsTrigger
                                        key={tab.id}
                                        value={tab.id}
                                        className="h-7 max-w-[10rem] truncate px-2 text-xs"
                                      >
                                        {tab.sheetName || tab.savedSheetName || "New bucket"}
                                      </TabsTrigger>
                                    ))}
                                  </TabsList>
                                </Tabs>
                                <Button type="button" variant="outline" size="sm" className="h-7 shrink-0 text-xs" onClick={addBucketTab}>
                                  + Bucket
                                </Button>
                              </div>
                              <div className="grid gap-3 sm:grid-cols-2">
                                <div className="space-y-1">
                                  <Label className="text-xs">Column to bucket</Label>
                                  <Select
                                    value={statsBucketColumn || "__"}
                                    onValueChange={(v) => {
                                      const next = v === "__" ? "" : v;
                                      setStatsBucketColumn(next);
                                      setStatsBucketOutputColumn((prev) => (String(prev || "").trim() && prev !== "bucket" ? prev : next || "bucket"));
                                      setStatsBucketNumericSize("");
                                      if (bucketApplyState.error) setBucketApplyState(EMPTY_MODAL_APPLY_STATE);
                                    }}
                                  >
                                    <SelectTrigger className={cn(
                                      "h-9 text-xs",
                                      bucketApplyState.fieldErrors.bucketColumn && APPLY_FIELD_ERROR_CLASS,
                                    )}>
                                      <SelectValue placeholder="Select bucket column" />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="__">—</SelectItem>
                                      {sheetColumnNamesForMath.map((c) => (
                                        <SelectItem key={`bucket-col-${c}`} value={c} className="font-mono text-xs">
                                          {c}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </div>
                                <div className="space-y-1">
                                  <Label className="text-xs">New bucket column name</Label>
                                  <Input
                                    className={cn(
                                      "h-9 text-xs",
                                      bucketApplyState.fieldErrors.bucketOutputColumn && APPLY_FIELD_ERROR_CLASS,
                                    )}
                                    value={statsBucketOutputColumn}
                                    onChange={(e) => {
                                      setStatsBucketOutputColumn(e.target.value);
                                      if (bucketApplyState.error) setBucketApplyState(EMPTY_MODAL_APPLY_STATE);
                                    }}
                                    placeholder={statsBucketColumn || "bucket"}
                                    spellCheck={false}
                                  />
                                </div>
                              </div>
                              {statsBucketColumn ? (
                                <div className="space-y-2 rounded-md border border-border/70 p-2">
                                  <div className="grid gap-3 sm:grid-cols-2">
                                    <div className="space-y-1">
                                      <Label className="text-xs">Bucket style</Label>
                                      <Select value={statsBucketMode} onValueChange={setStatsBucketMode}>
                                        <SelectTrigger className="h-9 text-xs">
                                          <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                          <SelectItem value="category">Exact values</SelectItem>
                                          <SelectItem value="number" disabled={!statsBucketColumnProfile.isNumeric}>
                                            Numeric ranges
                                          </SelectItem>
                                          <SelectItem value="time" disabled={!statsBucketColumnProfile.isTemporal}>
                                            Time intervals
                                          </SelectItem>
                                        </SelectContent>
                                      </Select>
                                      <p className="text-[10px] text-muted-foreground">
                                        {statsBucketColumnProfile.isTemporal
                                          ? "Detected as time-like. Choose the time window."
                                          : statsBucketColumnProfile.isNumeric
                                            ? `Detected numeric range ${formatBucketNumber(statsBucketColumnProfile.min)} to ${formatBucketNumber(statsBucketColumnProfile.max)}.`
                                            : "Buckets will use each distinct value."}
                                      </p>
                                    </div>
                                    {statsBucketMode === "time" ? (
                                      <div className="space-y-1">
                                        <Label className="text-xs">Time bucket</Label>
                                        <Select value={statsBucketTimeInterval} onValueChange={setStatsBucketTimeInterval}>
                                          <SelectTrigger className="h-9 text-xs">
                                            <SelectValue />
                                          </SelectTrigger>
                                          <SelectContent>
                                            {BUCKET_TIME_INTERVALS.map((opt) => (
                                              <SelectItem key={opt.value} value={opt.value}>
                                                {opt.label}
                                              </SelectItem>
                                            ))}
                                          </SelectContent>
                                        </Select>
                                      </div>
                                    ) : statsBucketMode === "number" ? (
                                      <div className="space-y-1">
                                        <Label className="text-xs">Range size</Label>
                                        <div className="flex gap-2">
                                          <Input
                                            className={cn(
                                              "h-9 min-w-0 text-xs",
                                              bucketApplyState.fieldErrors.numericBucketSize && APPLY_FIELD_ERROR_CLASS,
                                            )}
                                            inputMode="decimal"
                                            value={statsBucketNumericSize}
                                            onChange={(e) => {
                                              setStatsBucketNumericSize(e.target.value.replace(/[^0-9.\-]/g, ""));
                                              if (bucketApplyState.error) setBucketApplyState(EMPTY_MODAL_APPLY_STATE);
                                            }}
                                            placeholder={String(statsBucketColumnProfile.suggestedSize || 1)}
                                          />
                                          <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            className="h-9 shrink-0 text-xs"
                                            onClick={() => {
                                              const curr = Number(statsBucketNumericSize) || statsBucketColumnProfile.suggestedSize || 1;
                                              setStatsBucketNumericSize(String(niceBucketSize(curr / 2)));
                                            }}
                                          >
                                            More granular
                                          </Button>
                                          <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            className="h-9 shrink-0 text-xs"
                                            onClick={() => {
                                              const curr = Number(statsBucketNumericSize) || statsBucketColumnProfile.suggestedSize || 1;
                                              setStatsBucketNumericSize(String(niceBucketSize(curr * 2)));
                                            }}
                                          >
                                            Wider
                                          </Button>
                                        </div>
                                        <p className="text-[10px] text-muted-foreground">
                                          Suggested: {formatBucketNumber(statsBucketColumnProfile.suggestedSize)} per bucket.
                                        </p>
                                      </div>
                                    ) : (
                                      <div className="space-y-1">
                                        <Label className="text-xs">Exact value buckets</Label>
                                        <div className="rounded-md border border-border/60 bg-muted/20 px-2 py-2 text-xs text-muted-foreground">
                                          One output row per distinct {statsBucketColumn} value.
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              ) : null}
                              <div className="space-y-2">
                                <Label className="text-xs">Additional group by columns</Label>
                                <p className="text-[10px] text-muted-foreground">
                                  Group rows by these columns in addition to the bucket. Each unique combination gets its own output rows and aggregations.
                                </p>
                                <div className="grid max-h-32 gap-2 overflow-auto rounded-md border border-border/70 p-2 sm:grid-cols-2">
                                  {sheetColumnNamesForMath
                                    .filter(
                                      (col) =>
                                        col !== statsBucketColumn &&
                                        col !== statsBucketOutputColumn,
                                    )
                                    .map((col) => (
                                      <label key={`bucket-group-${col}`} className="flex min-w-0 items-center gap-2 text-xs">
                                        <Checkbox
                                          checked={statsBucketGroupByCols.has(col)}
                                          onCheckedChange={() => toggleStatsBucketGroupBy(col)}
                                        />
                                        <span className="truncate font-mono">{col}</span>
                                      </label>
                                    ))}
                                </div>
                              </div>
                              <div className="space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <Label className="text-xs">Aggregations</Label>
                                  <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={addStatsBucketAggregation}>
                                    + Add aggregation
                                  </Button>
                                </div>
                                <div className="space-y-2">
                                  {normalizedStatsBucketAggregations.map((agg, idx) => (
                                    <div key={agg.id} className="rounded-lg border border-border/70 p-2">
                                      <div className="mb-2 flex items-center justify-between gap-2">
                                        <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                          Aggregation {idx + 1}
                                        </span>
                                        {normalizedStatsBucketAggregations.length > 1 ? (
                                          <button
                                            type="button"
                                            className="inline-flex h-2 w-2 rounded-full bg-red-500 hover:bg-red-600"
                                            aria-label={`Remove aggregation ${idx + 1}`}
                                            onClick={() => removeStatsBucketAggregation(agg.id)}
                                          />
                                        ) : null}
                                      </div>
                                      <div className="grid gap-2 sm:grid-cols-4">
                                        <div className="space-y-1">
                                          <Label className="text-[10px] text-muted-foreground">Type</Label>
                                          <Select
                                            value={agg.type}
                                            onValueChange={(v) => {
                                              const baseName =
                                                v === "subgroup_by"
                                                  ? (agg.valueColumn || "subgroup")
                                                  : v === "weighted_average"
                                                    ? "weighted_avg"
                                                    : v === "product_ratio"
                                                      ? "VWAP_price"
                                                      : v === "average"
                                                        ? "avg"
                                                        : v === "count_distinct"
                                                          ? "distinct_count"
                                                          : v === "conditional_rate"
                                                            ? "rate"
                                                            : v === "conditional_count"
                                                              ? "conditional_count"
                                                              : v === "std_dev"
                                                                ? "std_dev"
                                                                : v;
                                              updateStatsBucketAggregation(agg.id, {
                                                type: v,
                                                outputColumn: agg.outputColumn || baseName,
                                                ...(["conditional_count", "conditional_rate"].includes(v)
                                                  ? {
                                                      filterEnabled: true,
                                                      filterColumn: agg.filterColumn || sheetColumnNamesForMath[0] || "",
                                                      filterOperator: agg.filterOperator || "=",
                                                    }
                                                  : null),
                                              });
                                            }}
                                          >
                                            <SelectTrigger className={cn(
                                              "h-8 text-xs",
                                              bucketApplyState.fieldErrors[`agg.${agg.id}.outputColumn`] && APPLY_FIELD_ERROR_CLASS,
                                            )}>
                                              <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                              <SelectItem value="count">Count rows</SelectItem>
                                              <SelectItem value="count_distinct">Count distinct</SelectItem>
                                              <SelectItem value="average">Mean</SelectItem>
                                              <SelectItem value="median">Median</SelectItem>
                                              <SelectItem value="sum">Sum</SelectItem>
                                              <SelectItem value="min">Min</SelectItem>
                                              <SelectItem value="max">Max</SelectItem>
                                              <SelectItem value="std_dev">Standard deviation</SelectItem>
                                              <SelectItem value="conditional_count">Conditional count</SelectItem>
                                              <SelectItem value="conditional_rate">Conditional rate</SelectItem>
                                              <SelectItem value="weighted_average">Value weighted avg</SelectItem>
                                              <SelectItem value="product_ratio">SUM(A * B) / aggregation</SelectItem>
                                              <SelectItem value="subgroup_by">Sub-group by (legacy)</SelectItem>
                                            </SelectContent>
                                          </Select>
                                        </div>
                                        <div className="space-y-1">
                                          <Label className="text-[10px] text-muted-foreground">
                                            {agg.type === "subgroup_by"
                                              ? "Sub-group column"
                                              : agg.type === "count"
                                                ? "Count column (optional)"
                                                : ["conditional_count", "conditional_rate"].includes(agg.type)
                                                  ? "Condition column"
                                                  : "Value column"}
                                          </Label>
                                          <Select
                                            value={
                                              agg.type === "count"
                                                ? (agg.valueColumn || "__rows__")
                                                : ["conditional_count", "conditional_rate"].includes(agg.type)
                                                  ? (agg.filterColumn || "__")
                                                  : (agg.valueColumn || "__")
                                            }
                                            onValueChange={(v) => {
                                              const col = v === "__rows__" || v === "__" ? "" : v;
                                              if (["conditional_count", "conditional_rate"].includes(agg.type)) {
                                                updateStatsBucketAggregation(agg.id, {
                                                  filterColumn: col,
                                                  filterEnabled: true,
                                                });
                                                return;
                                              }
                                              updateStatsBucketAggregation(agg.id, {
                                                valueColumn: col,
                                                ...(agg.type === "subgroup_by"
                                                  ? { outputColumn: agg.outputColumn || col || "subgroup" }
                                                  : null),
                                              });
                                              if (bucketApplyState.error) setBucketApplyState(EMPTY_MODAL_APPLY_STATE);
                                            }}
                                          >
                                            <SelectTrigger className={cn(
                                              "h-8 text-xs",
                                              bucketApplyState.fieldErrors[
                                                ["conditional_count", "conditional_rate"].includes(agg.type)
                                                  ? `agg.${agg.id}.filterColumn`
                                                  : `agg.${agg.id}.valueColumn`
                                              ] && APPLY_FIELD_ERROR_CLASS,
                                            )}>
                                              <SelectValue placeholder="Column" />
                                            </SelectTrigger>
                                            <SelectContent>
                                              {agg.type === "count" ? <SelectItem value="__rows__">Rows in bucket</SelectItem> : null}
                                              {agg.type !== "count" && !["conditional_count", "conditional_rate"].includes(agg.type) ? (
                                                <SelectItem value="__">—</SelectItem>
                                              ) : null}
                                              {sheetColumnNamesForMath.map((c) => (
                                                <SelectItem key={`bucket-agg-val-${agg.id}-${c}`} value={c} className="font-mono text-xs">
                                                  {c}
                                                </SelectItem>
                                              ))}
                                            </SelectContent>
                                          </Select>
                                        </div>
                                        {agg.type === "weighted_average" || agg.type === "product_ratio" ? (
                                          <div className="space-y-1">
                                            <Label className="text-[10px] text-muted-foreground">
                                              {agg.type === "product_ratio" ? "Multiplier column" : "Weight column"}
                                            </Label>
                                            <Select
                                              value={agg.weightColumn || "__"}
                                              onValueChange={(v) => updateStatsBucketAggregation(agg.id, { weightColumn: v === "__" ? "" : v })}
                                            >
                                              <SelectTrigger className="h-8 text-xs">
                                                <SelectValue placeholder="Weight" />
                                              </SelectTrigger>
                                              <SelectContent>
                                                <SelectItem value="__">—</SelectItem>
                                                {sheetColumnNamesForMath.map((c) => (
                                                  <SelectItem key={`bucket-agg-weight-${agg.id}-${c}`} value={c} className="font-mono text-xs">
                                                    {c}
                                                  </SelectItem>
                                                ))}
                                              </SelectContent>
                                            </Select>
                                          </div>
                                        ) : (
                                          <div className="hidden sm:block" />
                                        )}
                                        <div className="space-y-1">
                                          <Label className="text-[10px] text-muted-foreground">Generated column</Label>
                                          <Input
                                            className={cn(
                                              "h-8 text-xs",
                                              bucketApplyState.fieldErrors[`agg.${agg.id}.outputColumn`] && APPLY_FIELD_ERROR_CLASS,
                                            )}
                                            value={agg.outputColumn}
                                            onChange={(e) => {
                                              updateStatsBucketAggregation(agg.id, { outputColumn: e.target.value });
                                              if (bucketApplyState.error) setBucketApplyState(EMPTY_MODAL_APPLY_STATE);
                                            }}
                                            placeholder={agg.type === "weighted_average" ? "weighted_avg" : agg.type}
                                            spellCheck={false}
                                          />
                                        </div>
                                      </div>
                                      {agg.type === "product_ratio" ? (
                                        <div className="mt-2 space-y-1 rounded-md border border-border/50 bg-muted/10 p-2">
                                          <Label className="text-[10px] text-muted-foreground">
                                            Divide by generated aggregation
                                          </Label>
                                          <Select
                                            value={agg.denominatorColumn || "__"}
                                            onValueChange={(v) => updateStatsBucketAggregation(agg.id, { denominatorColumn: v === "__" ? "" : v })}
                                          >
                                            <SelectTrigger className="h-8 text-xs">
                                              <SelectValue placeholder="Select denominator" />
                                            </SelectTrigger>
                                            <SelectContent>
                                              <SelectItem value="__">—</SelectItem>
                                              {normalizedStatsBucketAggregations
                                                .filter((other, otherIdx) => otherIdx < idx && other.outputColumn)
                                                .map((other, otherIdx) => (
                                                  <SelectItem key={`bucket-agg-denom-${agg.id}-${other.id}`} value={other.outputColumn}>
                                                    {`Aggregation ${otherIdx + 1}: ${other.outputColumn}`}
                                                  </SelectItem>
                                                ))}
                                            </SelectContent>
                                          </Select>
                                          <p className="text-[10px] text-muted-foreground">
                                            Example: SUM(yes_price * volume) / total_volume = VWAP_price.
                                          </p>
                                        </div>
                                      ) : null}
                                      {agg.type !== "subgroup_by" && !["conditional_count", "conditional_rate"].includes(agg.type) ? (
                                      <div className="mt-2 space-y-2 rounded-md border border-border/50 bg-muted/10 p-2">
                                        <label className="flex items-center gap-2 text-xs">
                                          <Checkbox
                                            checked={!!agg.filterEnabled}
                                            onCheckedChange={(checked) =>
                                              updateStatsBucketAggregation(agg.id, {
                                                filterEnabled: !!checked,
                                                filterColumn: agg.filterColumn || sheetColumnNamesForMath[0] || "",
                                                filterOperator: agg.filterOperator || "=",
                                              })
                                            }
                                          />
                                          <span>Where condition for this aggregation</span>
                                        </label>
                                        {agg.filterEnabled ? (
                                          <div className="grid gap-2 sm:grid-cols-[1fr_0.7fr_1fr]">
                                            <div className="space-y-1">
                                              <Label className="text-[10px] text-muted-foreground">Where column</Label>
                                              <Select
                                                value={agg.filterColumn || "__"}
                                                onValueChange={(v) => updateStatsBucketAggregation(agg.id, { filterColumn: v === "__" ? "" : v })}
                                              >
                                                <SelectTrigger className="h-8 text-xs">
                                                  <SelectValue placeholder="Column" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                  <SelectItem value="__">—</SelectItem>
                                                  {sheetColumnNamesForMath.map((c) => (
                                                    <SelectItem key={`bucket-agg-filter-col-${agg.id}-${c}`} value={c} className="font-mono text-xs">
                                                      {c}
                                                    </SelectItem>
                                                  ))}
                                                </SelectContent>
                                              </Select>
                                            </div>
                                            <div className="space-y-1">
                                              <Label className="text-[10px] text-muted-foreground">Op</Label>
                                              <Select
                                                value={agg.filterOperator || "="}
                                                onValueChange={(v) => updateStatsBucketAggregation(agg.id, { filterOperator: v })}
                                              >
                                                <SelectTrigger className="h-8 text-xs">
                                                  <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                  {BUCKET_AGG_FILTER_OPERATORS.map((op) => (
                                                    <SelectItem key={op.value} value={op.value}>
                                                      {op.label}
                                                    </SelectItem>
                                                  ))}
                                                </SelectContent>
                                              </Select>
                                            </div>
                                            <div className="space-y-1">
                                              <Label className="text-[10px] text-muted-foreground">Value</Label>
                                              <Input
                                                className="h-8 text-xs"
                                                value={agg.filterValue ?? ""}
                                                onChange={(e) => updateStatsBucketAggregation(agg.id, { filterValue: e.target.value })}
                                                placeholder="e.g. 100"
                                                disabled={["is_empty", "is_not_empty"].includes(agg.filterOperator)}
                                              />
                                            </div>
                                          </div>
                                        ) : null}
                                      </div>
                                      ) : agg.type === "subgroup_by" ? (
                                        <p className="mt-2 text-[10px] text-muted-foreground">
                                          Nests rows within each bucket by this column. Prefer &quot;Additional group by columns&quot; above for new workflows.
                                        </p>
                                      ) : (
                                        <div className="mt-2 space-y-2 rounded-md border border-border/50 bg-muted/10 p-2">
                                          <div className="grid gap-2 sm:grid-cols-[0.7fr_1fr]">
                                            <div className="space-y-1">
                                              <Label className="text-[10px] text-muted-foreground">Op</Label>
                                              <Select
                                                value={agg.filterOperator || "="}
                                                onValueChange={(v) => updateStatsBucketAggregation(agg.id, { filterOperator: v, filterEnabled: true })}
                                              >
                                                <SelectTrigger className="h-8 text-xs">
                                                  <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                  {BUCKET_AGG_FILTER_OPERATORS.map((op) => (
                                                    <SelectItem key={op.value} value={op.value}>
                                                      {op.label}
                                                    </SelectItem>
                                                  ))}
                                                </SelectContent>
                                              </Select>
                                            </div>
                                            <div className="space-y-1">
                                              <Label className="text-[10px] text-muted-foreground">Value</Label>
                                              <Input
                                                className={cn(
                                                  "h-8 text-xs",
                                                  bucketApplyState.fieldErrors[`agg.${agg.id}.filterValue`] && APPLY_FIELD_ERROR_CLASS,
                                                )}
                                                value={agg.filterValue ?? ""}
                                                onChange={(e) => updateStatsBucketAggregation(agg.id, { filterValue: e.target.value, filterEnabled: true })}
                                                placeholder="e.g. yes"
                                                disabled={["is_empty", "is_not_empty"].includes(agg.filterOperator)}
                                              />
                                            </div>
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </div>
                              <div className="space-y-2">
                                <Label className="text-xs">Transfer columns as-is</Label>
                                <p className="text-[10px] text-muted-foreground">
                                  These values are copied from the first row in each group. Use this for labels that are stable inside a bucket. This is not the same as group by.
                                </p>
                                <div className="grid max-h-32 gap-2 overflow-auto rounded-md border border-border/70 p-2 sm:grid-cols-2">
                                  {sheetColumnNamesForMath
                                    .filter(
                                      (col) =>
                                        col !== statsBucketColumn &&
                                        col !== statsBucketOutputColumn &&
                                        !statsBucketGroupByCols.has(col),
                                    )
                                    .map((col) => (
                                      <label key={`bucket-pass-${col}`} className="flex min-w-0 items-center gap-2 text-xs">
                                        <Checkbox
                                          checked={statsBucketPassthroughCols.has(col)}
                                          onCheckedChange={() => toggleStatsBucketPassthrough(col)}
                                        />
                                        <span className="truncate font-mono">{col}</span>
                                      </label>
                                    ))}
                                </div>
                              </div>
                              <div className="space-y-1">
                                <Label className="text-xs">New sheet name</Label>
                                <Input
                                  className={cn(
                                    "h-9 text-xs",
                                    bucketApplyState.fieldErrors.sheetName && APPLY_FIELD_ERROR_CLASS,
                                  )}
                                  value={statsBucketSheetName}
                                  onChange={(e) => {
                                    setStatsBucketSheetName(e.target.value);
                                    if (bucketApplyState.error) setBucketApplyState(EMPTY_MODAL_APPLY_STATE);
                                  }}
                                  placeholder="Bucketed sheet"
                                  spellCheck={false}
                                />
                                {bucketApplyState.fieldErrors.sheetName ? (
                                  <p className="text-[10px] text-destructive">{bucketApplyState.fieldErrors.sheetName}</p>
                                ) : null}
                                {activeBucketTab?.savedSheetName &&
                                String(statsBucketSheetName || "").trim() &&
                                activeBucketTab.savedSheetName !== String(statsBucketSheetName || "").trim() ? (
                                  <p className="text-[10px] text-muted-foreground">
                                    Applying will create a new bucket tab and keep &quot;{activeBucketTab.savedSheetName}&quot; unchanged.
                                  </p>
                                ) : null}
                              </div>
                              {statsBucketPreviewRows.length ? (
                                <div className="space-y-1">
                                  <Label className="text-xs">Preview</Label>
                                  <div className="rounded-md border border-border/60 bg-muted/20 px-2 py-1.5 text-[11px] font-mono text-muted-foreground">
                                    {statsBucketPreviewRows.map((row) => JSON.stringify(row)).join(" · ")}
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          ) : (
                            <div className="space-y-3">
                              <div className="space-y-1">
                                <Label className="text-xs">Source column</Label>
                                <Select
                                  value={statsCumsumSourceCol || "__"}
                                  onValueChange={(v) => setStatsCumsumSourceCol(v === "__" ? "" : v)}
                                >
                                  <SelectTrigger className="h-9 text-xs">
                                    <SelectValue placeholder="Select column" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="__">—</SelectItem>
                                    {sheetColumnNamesForMath.map((c) => (
                                      <SelectItem key={`stats-cumsum-src-${c}`} value={c} className="font-mono text-xs">
                                        {c}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                              {statsCumsumSourceCol && statsCumsumNumericValues.length === 0 ? (
                                <Alert variant="destructive" className="py-2">
                                  <AlertTitle className="text-xs">Not a numeric column</AlertTitle>
                                  <AlertDescription className="text-xs">
                                    This column has no numeric values. Choose a column with numbers to compute a cumulative sum.
                                  </AlertDescription>
                                </Alert>
                              ) : null}
                              <div className="space-y-1">
                                <Label className="text-xs">New column name</Label>
                                <Input
                                  className="h-9 text-xs"
                                  value={statsCumsumOutCol}
                                  onChange={(e) => setStatsCumsumOutCol(e.target.value)}
                                  spellCheck={false}
                                  placeholder="cumsum"
                                />
                              </div>
                              {statsCumsumSourceCol && statsCumsumPreviewHead ? (
                                <div className="space-y-1">
                                  <Label className="text-xs">Preview</Label>
                                  <div className="rounded-md border border-border/60 bg-muted/20 px-2 py-1.5 text-xs font-mono text-muted-foreground">
                                    {statsCumsumOutCol || "cumsum"} = cumsum({statsCumsumSourceCol}) → first values:{" "}
                                    {statsCumsumPreviewHead.map((x) => Number(x).toLocaleString(undefined, { maximumFractionDigits: 8 })).join(", ")}
                                    …
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          )}
                        </TabsContent>
                        <TabsContent value="summary" className="mt-2 space-y-3">
                          <SummaryRowEditor
                            draft={summaryDraft}
                            onChange={setSummaryDraft}
                            columnNames={sheetColumnNamesForMath}
                          />
                        </TabsContent>
                        <TabsContent value="multi_summary" className="mt-2 space-y-3">
                          <MultiSheetSummaryEditor
                            draft={multiSummaryDraft}
                            onChange={setMultiSummaryDraft}
                            dataSheets={dataSheets}
                          />
                        </TabsContent>
                        <TabsContent value="quant" className="mt-2 space-y-3">
                          <QuantOperationsPanel
                            rows={connectedData}
                            columnNames={sheetColumnNamesForMath}
                            nextFreeColumnName={nextFreeResultColumnName()}
                            mathDestination={mathDestination}
                            onMathDestinationChange={setMathDestination}
                            activeSheetId={activeSheetId}
                            activeSheet={activeSheet}
                            dataSheets={dataSheets}
                            addNewSheetAndActivate={addNewSheetAndActivate}
                            setSheetData={setSheetData}
                            setDataSheets={setDataSheets}
                            setConnectedData={setConnectedData}
                            replaceCurrentSheetData={replaceCurrentSheetData}
                            appendActiveSheetOperation={appendActiveSheetOperation}
                            setDataTypes={setDataTypes}
                            addNewChartAndActivate={addNewChartAndActivate}
                            setLoadedChartBuilderSnapshot={setLoadedChartBuilderSnapshot}
                            onClose={() => setMathDialogOpen(false)}
                            onBusyChange={setQuantBusy}
                            onCanSubmitChange={setQuantCanSubmit}
                          />
                        </TabsContent>
                      </Tabs>
                      {mathDialogTab !== "quant" &&
                      mathDialogTab !== "summary" &&
                      mathDialogTab !== "multi_summary" &&
                      !(mathDialogTab === "stats" && statsBucketActive) ? (
                        <div className="space-y-1">
                          <Label className="text-xs">Apply to</Label>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              size="sm"
                              className="h-8 text-xs"
                              variant={mathDestination === "current_sheet" ? "default" : "outline"}
                              onClick={() => setMathDestination("current_sheet")}
                            >
                              Current sheet
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              className="h-8 text-xs"
                              variant={mathDestination === "new_sheet" ? "default" : "outline"}
                              onClick={() => setMathDestination("new_sheet")}
                            >
                              New sheet
                            </Button>
                          </div>
                        </div>
                      ) : null}
                      </div>
                      <aside className="flex min-h-0 flex-col border-t border-border/60 pt-3 md:border-l md:border-t-0 md:pl-3 md:pt-2">
                        <p className="mb-2 text-xs font-medium text-foreground">Current operations</p>
                        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5">
                          {mathPanelEquations.length === 0 ? (
                            <p className="text-[11px] leading-relaxed text-muted-foreground">
                              Applied Basic, Functions, Stats, Summary, Multi-sheet summary, and Quant ops appear here. Click one to edit it on the left.
                            </p>
                          ) : (
                            mathPanelEquations.map((entry) => {
                              const kind =
                                entry?.op?.expression?.kind || entry?.op?.payload?.expression?.kind || "";
                              const type = String(entry?.type || "");
                              let section = "Op";
                              if (type === "summary.row") section = "Summary";
                              else if (type === "summary.multi_sheet") section = "Multi summary";
                              else if (type === "bucket.sheet" || type === "band.sheet") section = "Stats";
                              else if (type.startsWith("quant.")) section = "Quant";
                              else if (kind === "relative-row") section = "Functions";
                              else if (kind === "binary") section = "Basic";
                              else if (kind === "standard-deviation" || kind === "cumulative-sum") section = "Stats";
                              const selected = mathEditingOpId != null && String(mathEditingOpId) === String(entry.id);
                              return (
                                <button
                                  key={entry.id}
                                  type="button"
                                  className={cn(
                                    "w-full rounded-md border px-2 py-1.5 text-left transition-colors",
                                    selected
                                      ? "border-primary bg-primary/10 text-foreground"
                                      : "border-border/60 bg-muted/15 text-foreground hover:bg-muted/40",
                                  )}
                                  onClick={() => openMathEquationEntry(entry)}
                                >
                                  <span className="block text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                                    {section}
                                  </span>
                                  <span className="block truncate text-xs">{entry.label}</span>
                                </button>
                              );
                            })
                          )}
                        </div>
                      </aside>
                    </div>
                    {statsBucketActive ? (
                      <div className="space-y-2 border-t border-border/60 px-1 pt-2">
                        {bucketApplyState.busy ? (
                          <ConnectProgressWithLabel
                            label={bucketApplyState.label || "Creating bucket sheet…"}
                            progress={bucketApplyState.progress}
                          />
                        ) : null}
                        {bucketApplyState.error ? (
                          <Alert variant="destructive" className="py-2">
                            <AlertTitle className="text-xs">Could not create bucket sheet</AlertTitle>
                            <AlertDescription className="text-xs">{bucketApplyState.error}</AlertDescription>
                          </Alert>
                        ) : null}
                      </div>
                    ) : null}
                    <DialogFooter className={cn("gap-2 sm:gap-0", mathDialogTab === "quant" && "hidden")}>
                      <Button type="button" variant="outline" onClick={() => setMathDialogOpen(false)} disabled={bucketApplyState.busy || quantBusy}>
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        onClick={() => {
                          if (mathDialogTab === "summary") applySummaryRow();
                          else if (mathDialogTab === "multi_summary") applyMultiSheetSummary();
                          else if (mathDialogTab === "stats") {
                            if (statsBucketActive) void applyStatsBucket();
                            else if (statsCumsumActive) applyStatsCumsum();
                            else applyStatsStdDev();
                          } else applySheetMathOperation();
                        }}
                        disabled={
                          bucketApplyState.busy ||
                          quantBusy ||
                          (mathDialogTab === "summary" &&
                            !(Array.isArray(summaryDraft?.metrics) && summaryDraft.metrics.length > 0)) ||
                          (mathDialogTab === "multi_summary" &&
                            (!(Array.isArray(multiSummaryDraft?.sourceSheetIds) &&
                              multiSummaryDraft.sourceSheetIds.length > 0) ||
                              !(Array.isArray(multiSummaryDraft?.metrics) &&
                                multiSummaryDraft.metrics.length > 0))) ||
                          (mathDialogTab === "stats" &&
                            ((!statsStdDevActive && !statsCumsumActive && !statsBucketActive) ||
                              (statsStdDevActive && !statsStdCanSubmit) ||
                              (statsCumsumActive && !statsCumsumCanSubmit))) ||
                          (mathDialogTab === "basic" &&
                            (!String(mathBasicColA || "").trim() ||
                              (mathOp !== "abs" && !String(mathBasicColB || "").trim()) ||
                              !String(mathOutCol || "").trim())) ||
                          (mathDialogTab === "functions" &&
                            (!String(mathOutCol || "").trim() ||
                              (mathFunctionType === "row_operation" && !String(mathBaseCol || "").trim()) ||
                              (mathFunctionType === "column" &&
                                (!String(mathBasicColA || "").trim() || !String(mathBasicColB || "").trim()))))
                        }
                      >
                        {statsBucketActive && bucketApplyState.busy
                          ? "Creating…"
                          : mathEditingOpId
                            ? mathDialogTab === "summary"
                              ? "Update summary"
                              : mathDialogTab === "multi_summary"
                                ? "Update multi-sheet summary"
                              : mathDialogTab === "stats" && statsBucketActive
                                ? "Update bucket sheet"
                                : "Update operation"
                            : mathDialogTab === "summary"
                              ? summaryDraft?.destination === "new_sheet"
                                ? "Create summary sheet"
                                : "Add summary to this view"
                              : mathDialogTab === "multi_summary"
                                ? "Create multi-sheet summary"
                              : mathDialogTab === "stats" && statsBucketActive
                                ? "Create bucket sheet"
                                : "Apply to sheet"}
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>

                {/* Combine sheets */}
                <TooltipProvider delayDuration={200}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-8 w-8 shrink-0"
                        aria-label="Combine Sheets"
                        onClick={() => {
                          const entries = Object.entries(dataSheets || {}).filter(([, s]) => Array.isArray(s?.data) && s.data.length > 0);
                          if (entries.length < 2) {
                            toast.error("Load at least two sheets before combining.");
                            return;
                          }
                          setCombineSheetsDialogOpen(true);
                          setCombineMergeMode("browser");
                          setCombineDestination("new_sheet");
                          setCombineBusy(false);
                          setCombineProgress(0);
                          setCombineProgressLabel("");
                          setCombineOutputName("");
                          setCombineLeftSheetId(entries[0][0]);
                          setCombineRightSheetId(entries[1][0]);
                          setCombineJoinType("inner");
                          setCombineLeftKeyCol("");
                          setCombineRightKeyCol("");
                        }}
                      >
                        <BarChart2 className="h-4 w-4" aria-hidden />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="text-xs">
                      Combine Sheets
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>

                <Dialog open={combineSheetsDialogOpen} onOpenChange={setCombineSheetsDialogOpen}>
                  <DialogContent className="sm:max-w-[520px]">
                    <DialogHeader>
                      <DialogTitle>Combine Sheets</DialogTitle>
                      <DialogDescription>
                        Join two sheets. Use loaded rows only for any join type, or run Inner/Left on the full dataset in Athena
                        (same lake, compose provenance; row cap depends on your plan — subscribers pull larger result sets).
                      </DialogDescription>
                    </DialogHeader>

                    {(() => {
                      const leftSheet = combineLeftSheetId ? dataSheets?.[combineLeftSheetId] : null;
                      const rightSheet = combineRightSheetId ? dataSheets?.[combineRightSheetId] : null;
                      const leftRows = Array.isArray(leftSheet?.data) ? leftSheet.data : [];
                      const rightRows = Array.isArray(rightSheet?.data) ? rightSheet.data : [];

                      const leftCols = collectColumnNames(leftRows);
                      const rightCols = collectColumnNames(rightRows);
                      const suffix = String(rightSheet?.name || combineRightSheetId || "right").replace(/[^a-zA-Z0-9_]/g, "_") || "right";

                      const leftKeyValue = combineLeftKeyCol;
                      const rightKeyValue = combineRightKeyCol;

                      return (
                        <div className="space-y-3">
                          <div className="space-y-2">
                            <Label className="text-xs">Combine using</Label>
                            <div className="flex flex-wrap gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant={combineMergeMode === "browser" ? "default" : "outline"}
                                className="h-8 text-xs"
                                disabled={combineBusy}
                                onClick={() => setCombineMergeMode("browser")}
                              >
                                Loaded sheets only
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant={combineMergeMode === "athena" ? "default" : "outline"}
                                className="h-8 text-xs"
                                disabled={combineBusy}
                                onClick={() => setCombineMergeMode("athena")}
                              >
                                Full dataset (Athena)
                              </Button>
                            </div>
                            <p className="text-[10px] text-muted-foreground leading-snug">
                              {combineMergeMode === "browser"
                                ? "Merges the rows already shown in each sheet. No Athena query."
                                : "Rebuilds SQL from saved lake provenance on the server. Inner or Left only."}
                            </p>
                          </div>
                          <div className="space-y-2">
                            <Label className="text-xs">Save result to</Label>
                            <div className="flex flex-wrap gap-2">
                              <Button
                                type="button"
                                size="sm"
                                className="h-8 text-xs"
                                variant={combineDestination === "replace" ? "default" : "outline"}
                                disabled={combineBusy}
                                onClick={() => setCombineDestination("replace")}
                              >
                                Replace current sheet ({String(dataSheets?.[activeSheetId]?.name || activeSheetId || "—")})
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                className="h-8 text-xs"
                                variant={combineDestination === "new_sheet" ? "default" : "outline"}
                                disabled={combineBusy}
                                onClick={() => setCombineDestination("new_sheet")}
                              >
                                Create new sheet
                              </Button>
                            </div>
                            <div className="space-y-1">
                              <Label className="text-[10px] text-muted-foreground">Output sheet name</Label>
                              <Input
                                className="h-8 text-xs"
                                value={combineOutputName}
                                onChange={(e) => setCombineOutputName(e.target.value)}
                                placeholder="e.g. joined_markets_trades"
                                spellCheck={false}
                                disabled={combineBusy}
                              />
                            </div>
                          </div>
                          <div className="space-y-1.5">
                            <Label className="text-xs">Join type</Label>
                            <Select value={combineJoinType} onValueChange={setCombineJoinType}>
                              <SelectTrigger className="h-9 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="inner">Inner</SelectItem>
                                <SelectItem value="left">Left</SelectItem>
                                <SelectItem value="right">Right</SelectItem>
                                <SelectItem value="full">Full</SelectItem>
                                <SelectItem value="cross">Cross</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>

                          <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                              <Label className="text-xs">Left sheet</Label>
                              <Select value={combineLeftSheetId || ""} onValueChange={setCombineLeftSheetId}>
                                <SelectTrigger className="h-9 text-xs">
                                  <SelectValue placeholder="Left sheet" />
                                </SelectTrigger>
                                <SelectContent>
                                  {Object.entries(dataSheets || {})
                                    .filter(([, s]) => Array.isArray(s?.data) && s.data.length > 0)
                                    .map(([id, s]) => (
                                      <SelectItem key={id} value={id}>
                                        {s?.name || id}
                                      </SelectItem>
                                    ))}
                                </SelectContent>
                              </Select>
                            </div>

                            <div className="space-y-1.5">
                              <Label className="text-xs">Right sheet</Label>
                              <Select value={combineRightSheetId || ""} onValueChange={setCombineRightSheetId}>
                                <SelectTrigger className="h-9 text-xs">
                                  <SelectValue placeholder="Right sheet" />
                                </SelectTrigger>
                                <SelectContent>
                                  {Object.entries(dataSheets || {})
                                    .filter(([, s]) => Array.isArray(s?.data) && s.data.length > 0)
                                    .map(([id, s]) => (
                                      <SelectItem key={id} value={id}>
                                        {s?.name || id}
                                      </SelectItem>
                                    ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>

                          {combineJoinType !== "cross" && (
                            <div className="grid grid-cols-2 gap-3">
                              <div className="space-y-1.5">
                                <Label className="text-xs">Left join key</Label>
                                <Select
                                  value={leftKeyValue || ""}
                                  onValueChange={(v) => setCombineLeftKeyCol(v)}
                                >
                                  <SelectTrigger className="h-9 text-xs">
                                    <SelectValue placeholder="Pick key" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {leftCols.map((c) => (
                                      <SelectItem key={c} value={c}>
                                        {c}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>

                              <div className="space-y-1.5">
                                <Label className="text-xs">Right join key</Label>
                                <Select
                                  value={rightKeyValue || ""}
                                  onValueChange={(v) => setCombineRightKeyCol(v)}
                                >
                                  <SelectTrigger className="h-9 text-xs">
                                    <SelectValue placeholder="Pick key" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {rightCols.map((c) => (
                                      <SelectItem key={c} value={c}>
                                        {c}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                            </div>
                          )}

                          <div className="text-xs text-muted-foreground leading-snug">
                            {combineJoinType === "cross"
                              ? "Cross join creates every pair of rows (Cartesian product)."
                              : `Match rows where ${combineLeftKeyCol || "leftKey"} = ${combineRightKeyCol || "rightKey"}. (Right-side overlapping column names will be suffixed like name__${suffix}.)`}
                          </div>
                          {combineBusy ? (
                            <ConnectProgressWithLabel
                              label={combineProgressLabel || "Working…"}
                              progress={combineProgress}
                              className="pt-1"
                            />
                          ) : null}
                        </div>
                      );
                    })()}

                    <DialogFooter className="gap-2 sm:gap-0">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setCombineSheetsDialogOpen(false)}
                        disabled={combineBusy}
                      >
                        Cancel
                      </Button>
                      <Button type="button" onClick={() => void applyCombineSheets()} disabled={combineBusy}>
                        {combineBusy ? "Running…" : "Combine"}
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>

                {/* Remove duplicates */}
                <TooltipProvider delayDuration={200}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-8 w-8 shrink-0"
                        aria-label="Remove duplicates"
                        onClick={() => setRemoveDupsDialogOpen(true)}
                      >
                        <RotateCcw className="h-4 w-4" aria-hidden />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="text-xs">
                      Remove duplicates
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>

                <TooltipProvider delayDuration={200}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-8 w-8 shrink-0"
                        aria-label="Refine query"
                        onClick={() => {
                          if (!Array.isArray(connectedData) || connectedData.length === 0) {
                            toast.error("Load sheet data before refining.");
                            return;
                          }
                          setRefineScope("preview");
                          setRefineDestination("replace");
                          setRefineQueryOpen(true);
                        }}
                      >
                        <Database className="h-4 w-4" aria-hidden />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="text-xs">
                      Refine query
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>

                <TooltipProvider delayDuration={200}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-8 w-8 shrink-0"
                        aria-label="View sheet as JSON"
                        onClick={() => {
                          if (!Array.isArray(connectedData)) {
                            toast.error("No sheet data to show.");
                            return;
                          }
                          setSheetJsonViewerOpen(true);
                        }}
                      >
                        <FileJson className="h-4 w-4" aria-hidden />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="text-xs">
                      View sheet as JSON
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>

                <Dialog open={sheetJsonViewerOpen} onOpenChange={handleSheetJsonViewerOpenChange}>
                  <DialogContent className="sm:max-w-[min(90vw,720px)] max-h-[min(85dvh,640px)] flex flex-col gap-3">
                    <DialogHeader className="pr-32">
                      <DialogTitle>Sheet as JSON</DialogTitle>
                      <DialogDescription>
                        {(() => {
                          const nm =
                            activeSheetId && dataSheets?.[activeSheetId]?.name
                              ? String(dataSheets[activeSheetId].name)
                              : null;
                          const n = activeSheetRowsForJson.length;
                          const mode = sheetJsonEditing
                            ? `editable snapshot of ${n} row${n === 1 ? "" : "s"} loaded in the grid. Apply writes the sheet the same way as a cell edit.`
                            : `snapshot of ${n} row${n === 1 ? "" : "s"} loaded in the grid.`;
                          return nm
                            ? `Active sheet “${nm}” — ${mode}`
                            : `Active sheet — ${mode}`;
                        })()}
                      </DialogDescription>
                      <div className="absolute right-12 top-5 flex items-center gap-1.5">
                        <TooltipProvider delayDuration={200}>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                className="h-8 w-8"
                                aria-label="Copy sheet JSON"
                                onClick={copySheetJson}
                              >
                                <Copy className="h-4 w-4" aria-hidden />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent side="bottom" className="text-xs">
                              Copy JSON
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                        <TooltipProvider delayDuration={200}>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                type="button"
                                variant={sheetJsonEditing ? "default" : "outline"}
                                size="icon"
                                className="h-8 w-8"
                                aria-label={sheetJsonEditing ? "Editing sheet JSON" : "Edit sheet JSON"}
                                aria-pressed={sheetJsonEditing}
                                onClick={() => {
                                  if (sheetJsonEditing) return;
                                  startSheetJsonEdit();
                                }}
                              >
                                <Pencil className="h-4 w-4" aria-hidden />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent side="bottom" className="text-xs">
                              {sheetJsonEditing ? "Editing JSON" : "Edit JSON"}
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                        <TooltipProvider delayDuration={200}>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                className="h-8 w-8"
                                aria-label="Download sheet JSON"
                                onClick={downloadSheetJson}
                              >
                                <Download className="h-4 w-4" aria-hidden />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent side="bottom" className="text-xs">
                              Download JSON
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      </div>
                    </DialogHeader>
                    {!sheetJsonEditing ? (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                          <span>
                            Showing {sheetJsonLoadedCount.toLocaleString()} of {activeSheetRowsForJson.length.toLocaleString()} rows
                          </span>
                          <span>{sheetJsonLoadPct}%</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-slate-900 transition-[width] duration-200 dark:bg-slate-100"
                            style={{ width: `${sheetJsonLoadPct}%` }}
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="text-[10px] text-muted-foreground">
                        Editing all {activeSheetRowsForJson.length.toLocaleString()} loaded row{activeSheetRowsForJson.length === 1 ? "" : "s"} as JSON.
                      </div>
                    )}
                    {sheetJsonEditing ? (
                      <Textarea
                        value={sheetJsonDraft}
                        onChange={(event) => {
                          setSheetJsonDraft(event.target.value);
                          if (sheetJsonEditError) setSheetJsonEditError("");
                        }}
                        onKeyDown={(event) => {
                          if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                            event.preventDefault();
                            applySheetJsonDraft();
                          }
                        }}
                        spellCheck={false}
                        aria-invalid={Boolean(sheetJsonEditError)}
                        aria-label="Sheet JSON editor"
                        className="h-[min(55dvh,480px)] min-h-[240px] flex-1 resize-none overflow-auto rounded-md border border-border/60 bg-muted/30 p-3 text-[11px] leading-snug font-mono"
                      />
                    ) : (
                      <pre
                        className="min-h-0 max-h-[min(55dvh,480px)] flex-1 overflow-auto rounded-md border border-border/60 bg-muted/30 p-3 text-[11px] leading-snug font-mono whitespace-pre break-words"
                        onScroll={handleSheetJsonScroll}
                      >
                        {`[\n`}
                        {visibleSheetJsonRows.map((row, idx) => {
                          let text = "";
                          try {
                            text = JSON.stringify(stripInternalGridFields(row), null, 2)
                              .split("\n")
                              .map((line) => `  ${line}`)
                              .join("\n");
                          } catch (e) {
                            text = `  ${JSON.stringify({ error: "Could not serialize row", detail: String(e?.message || e) })}`;
                          }
                          const hasMoreRows = idx < visibleSheetJsonRows.length - 1;
                          return `${text}${hasMoreRows ? "," : ""}\n`;
                        })}
                        {`]`}
                      </pre>
                    )}
                    <div className="min-h-4 text-[10px] text-muted-foreground">
                      {sheetJsonEditing
                        ? (sheetJsonEditError || "⌘/Ctrl+Enter applies the JSON to the sheet.")
                        : sheetJsonAppending
                          ? "Loading more JSON rows..."
                          : sheetJsonLoadedCount < activeSheetRowsForJson.length
                            ? `${(activeSheetRowsForJson.length - sheetJsonLoadedCount).toLocaleString()} more row${activeSheetRowsForJson.length - sheetJsonLoadedCount === 1 ? "" : "s"} available. Scroll to load more.`
                            : "All loaded rows are visible."}
                    </div>
                    <DialogFooter>
                      {sheetJsonEditing ? (
                        <>
                          <Button type="button" variant="outline" onClick={cancelSheetJsonEdit}>
                            Cancel
                          </Button>
                          <Button type="button" onClick={applySheetJsonDraft}>
                            Apply
                          </Button>
                        </>
                      ) : (
                        <Button type="button" variant="outline" onClick={() => setSheetJsonViewerOpen(false)}>
                          Close
                        </Button>
                      )}
                    </DialogFooter>
                  </DialogContent>
                </Dialog>

                <Dialog open={refineQueryOpen} onOpenChange={setRefineQueryOpen}>
                  <DialogContent className="sm:max-w-lg max-h-[min(90dvh,640px)] overflow-y-auto">
                    <DialogHeader>
                      <DialogTitle>Refine query</DialogTitle>
                      <DialogDescription>
                        Select columns and an optional filter. Run on loaded rows only, or re-query the full dataset in Athena
                        using this sheet&apos;s provenance (row cap depends on your plan). Choose whether to replace the active
                        sheet or open a new one with the result.
                      </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <Label className="text-xs">Apply result to</Label>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant={refineDestination === "replace" ? "default" : "outline"}
                            className="h-8 text-xs"
                            disabled={refineBusy}
                            onClick={() => setRefineDestination("replace")}
                          >
                            This sheet
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant={refineDestination === "new_sheet" ? "default" : "outline"}
                            className="h-8 text-xs"
                            disabled={refineBusy}
                            onClick={() => setRefineDestination("new_sheet")}
                          >
                            New sheet
                          </Button>
                        </div>
                        {refineDestination === "new_sheet" ? (
                          <div className="space-y-1">
                            <Label className="text-[10px] text-muted-foreground">New sheet name</Label>
                            <Input
                              className="h-8 text-xs"
                              value={refineNewSheetName}
                              onChange={(e) => setRefineNewSheetName(e.target.value)}
                              placeholder="e.g. priced_trades_refined"
                              spellCheck={false}
                              disabled={refineBusy}
                            />
                          </div>
                        ) : null}
                      </div>
                      <div className="space-y-2">
                        <Label className="text-xs">Run against</Label>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant={refineScope === "preview" ? "default" : "outline"}
                            className="h-8 text-xs"
                            onClick={() => setRefineScope("preview")}
                          >
                            This sheet only
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant={refineScope === "athena" ? "default" : "outline"}
                            className="h-8 text-xs"
                            onClick={() => setRefineScope("athena")}
                          >
                            Full dataset (Athena)
                          </Button>
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label className="text-xs">Columns to keep</Label>
                        <div className="max-h-40 overflow-y-auto rounded-md border border-border/60 p-2 space-y-2">
                          {sheetColumnsForProps.length === 0 ? (
                            <p className="text-xs text-muted-foreground">No columns found.</p>
                          ) : (
                            sheetColumnsForProps.map((col) => (
                              <label key={col} className="flex items-center gap-2 text-xs cursor-pointer select-none">
                                <Checkbox
                                  checked={refineSelectedCols.has(col)}
                                  onCheckedChange={() => {
                                    setRefineSelectedCols((prev) => {
                                      const n = new Set(prev);
                                      if (n.has(col)) n.delete(col);
                                      else n.add(col);
                                      return n;
                                    });
                                  }}
                                />
                                <span className="font-mono">{col}</span>
                              </label>
                            ))
                          )}
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label className="text-xs">Optional filter (WHERE)</Label>
                        <RefineWhereClausesEditor
                          clauses={refineWhereClauses}
                          columns={sheetColumnsForProps}
                          dataTypes={dataTypes}
                          rows={connectedData}
                          disabled={refineBusy}
                          onUpdateClause={updateRefineWhereClause}
                          onRemoveClause={removeRefineWhereClause}
                          onAddClause={addRefineWhereClause}
                        />
                      </div>
                      {refineBusy ? (
                        <ConnectProgressWithLabel label={refineProgressLabel || "Working…"} progress={refineProgress} />
                      ) : null}
                    </div>
                    <DialogFooter className="gap-2 sm:gap-0">
                      <Button type="button" variant="outline" onClick={() => setRefineQueryOpen(false)} disabled={refineBusy}>
                        Cancel
                      </Button>
                      <Button type="button" onClick={() => void applyRefineQuery()} disabled={refineBusy}>
                        {refineBusy ? "Running…" : "Run"}
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>

                <Dialog open={removeDupsDialogOpen} onOpenChange={setRemoveDupsDialogOpen}>
                  <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                      <DialogTitle>Remove duplicates</DialogTitle>
                      <DialogDescription>
                        Deduplicate rows in the current sheet (row-level, like SQL DISTINCT).
                      </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="gap-2 sm:gap-0">
                      <Button type="button" variant="outline" onClick={() => setRemoveDupsDialogOpen(false)}>
                        Cancel
                      </Button>
                      <Button type="button" onClick={applyRemoveDuplicates}>
                        Remove duplicates
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>

                <div className="ml-auto" />
                <TooltipProvider delayDuration={200}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span
                        className={cn(
                          "inline-flex shrink-0 items-center justify-center self-center",
                          fillViewport ? "h-7" : "h-9",
                        )}
                      >
                        <DestructiveIconButton ariaLabel="clear sheet" onClick={handleClearSheet} />
                      </span>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="text-xs">
                      clear sheet
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>
              <TabsContent value="sort-filter" className="mt-3">
                <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/30 p-3">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
                        <Filter className="h-3.5 w-3.5" />
                        Sort / Select / Filter
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent className="w-52" align="start">
                      <DropdownMenuLabel className="text-xs">Filter & date</DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      {dateColumns.length > 0 && (
                        <DropdownMenuSub>
                          <DropdownMenuSubTrigger className="text-xs">
                            <Calendar className="h-3.5 w-3.5 mr-2" />
                            Date range
                          </DropdownMenuSubTrigger>
                          <DropdownMenuPortal>
                            <DropdownMenuSubContent className="w-56 p-2">
                              <DropdownMenuLabel className="text-xs">Column</DropdownMenuLabel>
                              <Select value={filterState.dateColumn || ''} onValueChange={(v) => setFilterState((p) => ({ ...p, dateColumn: v || null }))}>
                                <SelectTrigger className="h-8 text-xs mt-1"><SelectValue placeholder="Pick column" /></SelectTrigger>
                                <SelectContent>
                                  {dateColumns.map((col) => (
                                    <SelectItem key={col} value={col} className="text-xs">{col}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              <Label className="text-[10px] text-muted-foreground mt-2 block">From</Label>
                              <Input type="date" className="h-8 text-xs mt-0.5" value={filterState.dateFrom} onChange={(e) => setFilterState((p) => ({ ...p, dateFrom: e.target.value }))} />
                              <Label className="text-[10px] text-muted-foreground mt-1 block">To</Label>
                              <Input type="date" className="h-8 text-xs mt-0.5" value={filterState.dateTo} onChange={(e) => setFilterState((p) => ({ ...p, dateTo: e.target.value }))} />
                            </DropdownMenuSubContent>
                          </DropdownMenuPortal>
                        </DropdownMenuSub>
                      )}
                      {colKeys.map((col) => {
                        const options = distinctByColumn[col] || [];
                        if (options.length === 0 || options.length > 100) return null;
                        return (
                          <DropdownMenuSub key={col}>
                            <DropdownMenuSubTrigger className="text-xs">
                              <span className="truncate">Filter: {col}</span>
                            </DropdownMenuSubTrigger>
                            <DropdownMenuPortal>
                              <DropdownMenuSubContent className="max-h-[220px] w-56 overflow-y-auto">
                                <DropdownMenuGroup>
                                  <DropdownMenuLabel className="text-xs">Values</DropdownMenuLabel>
                                  {(options.slice(0, 60)).map((val) => {
                                    const selected = filterState.categoryFilters?.[col] || [];
                                    const isChecked = selected.includes(val);
                                    return (
                                      <DropdownMenuCheckboxItem
                                        key={val}
                                        checked={isChecked}
                                        onCheckedChange={(checked) => {
                                          const next = checked ? [...selected, val] : selected.filter((x) => x !== val);
                                          setCategoryFilter(col, next);
                                        }}
                                      >
                                        <span className="truncate">{String(val).slice(0, 40)}{String(val).length > 40 ? '…' : ''}</span>
                                      </DropdownMenuCheckboxItem>
                                    );
                                  })}
                                  {options.length > 60 && <div className="px-2 py-1 text-[10px] text-muted-foreground">+{options.length - 60} more</div>}
                                </DropdownMenuGroup>
                              </DropdownMenuSubContent>
                            </DropdownMenuPortal>
                          </DropdownMenuSub>
                        );
                      })}
                    </DropdownMenuContent>
                  </DropdownMenu>

                  <div className="flex items-center gap-1.5">
                    <Label className="text-xs text-muted-foreground whitespace-nowrap">Sort by</Label>
                    <Select value={filterState.sortKey || ''} onValueChange={(v) => setFilterState((p) => ({ ...p, sortKey: v || null }))}>
                      <SelectTrigger className="h-8 w-[120px] text-xs"><SelectValue placeholder="Column" /></SelectTrigger>
                      <SelectContent>
                        {colKeys.map((col) => (
                          <SelectItem key={col} value={col} className="text-xs">{col}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {filterState.sortKey && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 w-8 p-0 shrink-0"
                        onClick={() => setFilterState((p) => ({ ...p, sortDir: p.sortDir === 'asc' ? 'desc' : 'asc' }))}
                        title={filterState.sortDir === 'asc' ? 'Descending' : 'Ascending'}
                      >
                        {filterState.sortDir === 'asc' ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />}
                      </Button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 ml-auto min-w-0">
                    {filterState.dateColumn && (filterState.dateFrom || filterState.dateTo) && (
                      <Badge variant="secondary" className="text-[10px] gap-1 pr-1 pl-2 py-0.5">
                        <Calendar className="h-3 w-3" />
                        {filterState.dateColumn}: {filterState.dateFrom || '…'} → {filterState.dateTo || '…'}
                        <button type="button" className="rounded-full hover:bg-muted p-0.5" onClick={() => setFilterState((p) => ({ ...p, dateColumn: null, dateFrom: '', dateTo: '' }))} aria-label="Remove date filter">
                          <X className="h-3 w-3" />
                        </button>
                      </Badge>
                    )}
                    {filterState.sortKey && (
                      <Badge variant="secondary" className="text-[10px] gap-1 pr-1 pl-2 py-0.5">
                        <ArrowUpDown className="h-3 w-3" />
                        {filterState.sortKey} {filterState.sortDir === 'asc' ? '↑' : '↓'}
                        <button type="button" className="rounded-full hover:bg-muted p-0.5" onClick={() => setFilterState((p) => ({ ...p, sortKey: null, sortDir: 'asc' }))} aria-label="Remove sort">
                          <X className="h-3 w-3" />
                        </button>
                      </Badge>
                    )}
                    {Object.entries(filterState.categoryFilters || {}).map(([col, values]) => {
                      if (!values?.length) return null;
                      return (
                        <Badge key={col} variant="secondary" className="text-[10px] gap-1 pr-1 pl-2 py-0.5">
                          {col}: {values.length} selected
                          <button type="button" className="rounded-full hover:bg-muted p-0.5" onClick={() => setCategoryFilter(col, [])} aria-label={`Remove filter ${col}`}>
                            <X className="h-3 w-3" />
                          </button>
                        </Badge>
                      );
                    })}
                  </div>
                </div>
              </TabsContent>
              </>
              )}
              <TabsContent value="table" className="mt-0" />
            </Tabs>
            )}
            {isSheetLoading ? (
              <GridSheetLoadingState
                fillViewport={fillViewport}
                compact={fillViewport}
                label={sheetLoadingLabel}
                progress={sheetLoadingProgress}
              />
            ) : (
            <div
                className={cn(
                    "flex min-h-0 flex-col gap-2",
                    fillViewport ? connectGridFillViewportClass : gridExpanded ? "h-[750px]" : "h-[550px]",
                )}
            >
                <div
                    className={cn(
                        agThemeClass,
                        fillViewport && connectGridAgCompactClass,
                        "min-h-0 flex-1 overflow-hidden",
                        showSummaryPane && "min-h-[40%]",
                    )}
                >
                <AgGridReact
                    defaultColDef={defaultColDef}
                    rowData={displayData}
                    columnDefs={columnDefsWithMeta}
                    pagination={true}
                    paginationPageSize={SHEET_GRID_PAGE_SIZE}
                    onGridReady={onGridReady}
                    onFirstDataRendered={onFirstDataRendered}
                    onCellValueChanged={(event) => {
                        const field = event.colDef?.field;
                        const newValue = event.newValue;
                        if (field && event.data) updateCellData(event.data, field, newValue);
                    }}
                    gridOptions={gridOptions}
                    {...(autoSizeStrategy ? { autoSizeStrategy } : {})}
                />
                </div>
                {showSummaryPane ? (
                  <div className="flex shrink-0 flex-col gap-1 border-t border-border/60 pt-2">
                    <div className="flex items-center justify-between gap-2 px-0.5">
                      <p className="text-[11px] font-medium text-muted-foreground">Summary</p>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-[10px]"
                          onClick={() => {
                            setMathDialogTab("summary");
                            setMathDialogOpen(true);
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-[10px] text-destructive"
                          onClick={clearSummaryRow}
                        >
                          Clear
                        </Button>
                      </div>
                    </div>
                    <div
                      className={cn(
                        agThemeClass,
                        fillViewport && connectGridAgCompactClass,
                        "h-[88px] overflow-hidden",
                      )}
                    >
                      <AgGridReact
                        defaultColDef={{ ...defaultColDef, editable: false, filter: false }}
                        rowData={[summaryComputed.row]}
                        columnDefs={summaryColumnDefs}
                        pagination={false}
                        headerHeight={24}
                        rowHeight={22}
                        domLayout="normal"
                        suppressCellFocus={true}
                      />
                    </div>
                  </div>
                ) : null}
            </div>
            )}
        </div>
    )



}

export default GridView;