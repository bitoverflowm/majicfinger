/**
 * Dev-only `/dashboard?pr1aReloadTest=1` harness. Loaded via dynamic import so
 * production builds do not include this module.
 */
"use client";

import {
  commitSheetRecords,
  rememberSheetRecords,
  restoreSheetRecords,
  savedBlocksByPage,
} from "@/components/dashboardComposer/sheetRecordCache";
import { liveTradeDatasetStore } from "@/lib/realtime/liveTradeDatasetStore";
import { liveTradeDatasetPollers } from "@/lib/realtime/liveTradeDatasetPoller";
import { tabIdFromPage } from "@/lib/workspaceDashboardDocument";

/**
 * @param {{
 *   pageId: string,
 *   owner: string,
 *   store: string,
 *   storageKey: string,
 *   dashboardName: string,
 *   blocksByPageRef: { current: Record<string, object[]> },
 *   setBlocksByPage: Function,
 *   setSaveNonce: Function,
 *   startSheetRealtime: Function,
 *   stopSheetRealtime: Function,
 *   readLocalDashboard: Function,
 *   writeLocalDashboard: Function,
 * }} ctx
 * @returns {() => void} cleanup
 */
export function installPr1aDashboardTest(ctx) {
  if (typeof window === "undefined") return () => {};
  let enabled = false;
  try {
    enabled = new URLSearchParams(window.location.search).get("pr1aReloadTest") === "1";
  } catch {
    enabled = false;
  }
  if (!enabled) return () => {};

  const {
    pageId,
    owner,
    store,
    storageKey,
    dashboardName,
    blocksByPageRef,
    setBlocksByPage,
    setSaveNonce,
    startSheetRealtime,
    stopSheetRealtime,
    readLocalDashboard,
    writeLocalDashboard,
  } = ctx;

  window.__pr1aDashboardTest = {
    pageId,
    owner,
    getBlocks: () => blocksByPageRef.current?.[pageId] || [],
    getStoreCount: (datasetId) => liveTradeDatasetStore.selectCount(datasetId),
    getStoreIds: (datasetId) => liveTradeDatasetStore.selectTradeIds(datasetId),
    hasTradeId: (datasetId, tradeId) => liveTradeDatasetStore.hasTradeId(datasetId, tradeId),
    getPollerStartCount: (datasetId) => liveTradeDatasetPollers.startCount(datasetId),
    isPollerRunning: (datasetId) => liveTradeDatasetPollers.isRunning(datasetId),
    setForceIdbFail(value) {
      window.__pr1aForceIdbFail = Boolean(value);
      if (!value) window.__pr1aForceIdbFailAfterChunk = null;
    },
    /** Fail cache write after chunk index `n` is stored (0 = after first chunk), before live snapshot switch. */
    setForceIdbFailAfterChunk(n) {
      if (n == null || n === false) {
        window.__pr1aForceIdbFailAfterChunk = null;
        return;
      }
      window.__pr1aForceIdbFail = false;
      window.__pr1aForceIdbFailAfterChunk = Math.max(0, Math.floor(Number(n)));
    },
    placeKalshiSheetChart(datasetId, records, opts = {}) {
      const id = String(datasetId || "").trim();
      const rows = Array.isArray(records) ? records : [];
      const ticker = String(opts.ticker || rows[0]?.ticker || "KXDASH10K").trim() || "KXDASH10K";
      const sheetId = String(opts.sheetId || "pr1a-sheet-10k").trim() || "pr1a-sheet-10k";
      const chartId = String(opts.chartId || "pr1a-chart-10k").trim() || "pr1a-chart-10k";
      const col = Number.isFinite(opts.col) ? Number(opts.col) : 0;
      const xSheet = 28 + col * 560;
      const xChart = 28 + col * 560;
      const ySheet = 120;
      const yChart = 500;
      liveTradeDatasetStore.ensureDataset(
        id,
        { venue: "kalshi", ticker, feedKind: "trades" },
        rows,
      );
      const pulledAt = Date.now();
      const columns = [
        { id: "trade_id" },
        { id: "created_time" },
        { id: "count_fp" },
        { id: "yes_price_dollars" },
        { id: "ticker" },
      ];
      const sheet = {
        id: sheetId,
        type: "sheet",
        x: xSheet,
        y: ySheet,
        w: 540,
        h: 360,
        title: `Trades · ${ticker}`,
        integrationId: "kalshiLive",
        table: "trades",
        datasetId: id,
        records: rows,
        rowCount: rows.length,
        pulledAt,
        columns,
      };
      const chart = {
        id: chartId,
        type: "chart",
        source: "sheet-chart",
        sourceSheetId: sheetId,
        x: xChart,
        y: yChart,
        w: 540,
        h: 360,
        title: `Trades · ${ticker}`,
        integrationId: "kalshiLive",
        table: "trades",
        datasetId: id,
        chartView: "trade-line",
        records: rows,
        rowCount: rows.length,
        pulledAt,
        columns,
      };
      rememberSheetRecords(owner, [{ pageId, block: { ...sheet, records: rows } }]);
      setBlocksByPage((prev) => ({
        ...prev,
        [pageId]: [...(prev[pageId] || []).filter((b) => b.id !== sheetId && b.id !== chartId), sheet, chart],
      }));
      return { sheetId, chartId, ticker, count: liveTradeDatasetStore.selectCount(id), pulledAt };
    },
    /** Place several Kalshi games (sheet+chart each) on one dashboard. */
    placeKalshiMultiGame(games) {
      const placed = [];
      for (let i = 0; i < (Array.isArray(games) ? games : []).length; i += 1) {
        const g = games[i];
        placed.push(
          this.placeKalshiSheetChart(g.datasetId, g.records, {
            ticker: g.ticker,
            sheetId: g.sheetId || `pr1a-sheet-${g.ticker || i}`,
            chartId: g.chartId || `pr1a-chart-${g.ticker || i}`,
            col: i,
          }),
        );
      }
      return placed;
    },
    startLive(sheetId) {
      startSheetRealtime(sheetId, pageId);
    },
    stopLive(sheetId) {
      stopSheetRealtime(sheetId);
    },
    applyLiveTrade(datasetId, row) {
      return liveTradeDatasetStore.applyBatch(datasetId, [row]);
    },
    removeSheetKeepChart(sheetId, chartId) {
      const list = blocksByPageRef.current?.[pageId] || [];
      const chart = list.find((b) => b.id === chartId);
      const datasetId = String(chart?.datasetId || "").trim();
      const history = datasetId ? liveTradeDatasetStore.getRows(datasetId) || [] : [];
      setBlocksByPage((prev) => ({
        ...prev,
        [pageId]: (prev[pageId] || [])
          .filter((b) => b.id !== sheetId)
          .map((b) =>
            b.id === chartId
              ? {
                  ...b,
                  records: history,
                  rowCount: history.length,
                  pulledAt: Number(b.pulledAt) || Date.now(),
                  columns: b.columns || [
                    { id: "trade_id" },
                    { id: "created_time" },
                    { id: "count_fp" },
                    { id: "yes_price_dollars" },
                    { id: "ticker" },
                  ],
                }
              : b,
          ),
      }));
      return { count: history.length, datasetId };
    },
    async flushLocalSave() {
      const list = blocksByPageRef.current?.[pageId] || [];
      const saved = savedBlocksByPage({ [pageId]: list });
      const capped = saved.blocksByPage[pageId] || [];
      const maxRecords = Math.max(0, ...capped.map((b) => (Array.isArray(b?.records) ? b.records.length : 0)));
      await commitSheetRecords(owner, saved.trimmed);
      const cacheVerify = [];
      for (const { block } of saved.trimmed) {
        const cappedBlock = capped.find((b) => b.id === block.id) || {
          ...block,
          records: Array.isArray(block.records) ? block.records.slice(0, 10000) : [],
        };
        const restored = await restoreSheetRecords(owner, pageId, cappedBlock);
        cacheVerify.push({
          id: block.id,
          type: block.type,
          restored: restored?.length || 0,
          capped: Array.isArray(cappedBlock.records) ? cappedBlock.records.length : 0,
          rowCount: Number(cappedBlock.rowCount) || 0,
        });
      }
      if (storageKey) {
        try {
          localStorage.setItem(storageKey, JSON.stringify(capped));
        } catch {
          /* quota */
        }
      }
      if (store) {
        try {
          const previous = readLocalDashboard(store) || {};
          const tabId = tabIdFromPage(pageId);
          const nextBlocks = { ...(previous.blocks || {}) };
          nextBlocks[tabId] = capped;
          writeLocalDashboard(store, {
            ...previous,
            name: previous.name || dashboardName || "Untitled",
            active_tab_id: previous.active_tab_id || tabId,
            welcome_removed: previous.welcome_removed,
            tabs: previous.tabs,
            blocks: nextBlocks,
            tables: previous.tables || [],
            charts: [],
          });
        } catch {
          /* ignore */
        }
      }
      try {
        window.dispatchEvent(new Event("pagehide"));
      } catch {
        /* ignore */
      }
      setSaveNonce((n) => n + 1);
      const cacheOk = cacheVerify.every((v) => v.restored > v.capped && v.restored === v.rowCount);
      return {
        ok: true,
        cacheOk,
        cacheVerify,
        trimmedCount: saved.trimmed.length,
        maxSavedRecords: maxRecords,
        bounded: maxRecords <= 10000,
        blockTypes: capped.map((b) => b.type),
      };
    },
  };

  return () => {
    try {
      delete window.__pr1aDashboardTest;
      delete window.__pr1aForceIdbFail;
      delete window.__pr1aForceIdbFailAfterChunk;
    } catch {
      /* ignore */
    }
  };
}
