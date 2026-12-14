"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { startSheetRealtimeTransport } from "@/components/dashboardComposer/sheetRealtimeTransport";
import { realtimeSessionKey, realtimeTargetForBlock } from "@/lib/realtime/sheetRealtime";
import { closedLifeMessage, sheetLife } from "@/lib/markets/marketLife";
import { liveTradeDatasetStore, resolveLiveTradeDatasetId } from "@/lib/realtime/liveTradeDatasetStore";

/** Persist live tape onto canvas blocks at most this often (UI reads session.liveRecords). */
const LIVE_COMMIT_MS = 1500;
/** Coalesce session tape patches so WorkspaceCanvas context does not churn every WS fill. */
const LIVE_UI_MS = 250;

/**
 * Live ticks update this session and are written onto the sheet, so stopping
 * the pull keeps the rows that arrived. Charts read the same cells / dataset.
 *
 * High-frequency trade WS ticks coalesce `realtimeById` updates (~250ms) and
 * debounce writing full history into `blocksByPage` (~1.5s) — otherwise every
 * fill rewrites the canvas context, triggers autosave, and makes Design mode unusable.
 *
 * Kalshi shared-dataset path: session carries datasetId + revision only; sheet/chart
 * read rows from liveTradeDatasetStore instead of cloning the tape into React context.
 *
 * @param {Record<string, object[]>} blocksByPage
 * @param {string} pageId
 * @param {(page: string, sheetId: string, cells: object | null, records: object[] | null, meta?: object) => void} onLiveCells
 * @param {{ ownerScope?: string }} [options]
 */
export function useSheetRealtime(blocksByPage, pageId, onLiveCells, options = {}) {
  const [realtimeById, setRealtimeById] = useState({});
  const stopsRef = useRef(new Map());
  const pagesRef = useRef(blocksByPage);
  pagesRef.current = blocksByPage;
  const pageRef = useRef(pageId);
  pageRef.current = pageId;
  const onLiveCellsRef = useRef(onLiveCells);
  onLiveCellsRef.current = onLiveCells;
  /** @type {React.MutableRefObject<Map<string, { timer: number, page: string, sheetId: string, cells: object | null, records: object[] | null, datasetId?: string, revision?: number }>>} */
  const pendingCommitRef = useRef(new Map());
  /** @type {React.MutableRefObject<Map<string, { timer: number, patch: Record<string, unknown> }>>} */
  const pendingUiRef = useRef(new Map());
  const ownerScopeRef = useRef(String(options.ownerScope || "local"));
  ownerScopeRef.current = String(options.ownerScope || "local");

  const flushCommit = useCallback((key) => {
    const pending = pendingCommitRef.current.get(key);
    if (!pending) return;
    window.clearTimeout(pending.timer);
    pendingCommitRef.current.delete(key);
    onLiveCellsRef.current?.(pending.page, pending.sheetId, pending.cells, pending.records, {
      datasetId: pending.datasetId,
      revision: pending.revision,
    });
  }, []);

  const flushSessionUi = useCallback((key) => {
    const pending = pendingUiRef.current.get(key);
    if (!pending) return;
    window.clearTimeout(pending.timer);
    pendingUiRef.current.delete(key);
    const patch = pending.patch;
    setRealtimeById((current) => {
      const session = current[key];
      if (!session?.running) return current;
      return { ...current, [key]: { ...session, ...patch } };
    });
  }, []);

  const scheduleCommit = useCallback(
    (page, sheetId, cells, records, meta = {}) => {
      const key = realtimeSessionKey(page, sheetId);
      const existing = pendingCommitRef.current.get(key);
      if (existing) {
        existing.cells = cells;
        existing.records = records;
        if (meta.datasetId) existing.datasetId = meta.datasetId;
        if (meta.revision != null) existing.revision = meta.revision;
        return;
      }
      const entry = {
        page,
        sheetId,
        cells,
        records: records ?? null,
        datasetId: meta.datasetId,
        revision: meta.revision,
        timer: 0,
      };
      entry.timer = window.setTimeout(() => flushCommit(key), LIVE_COMMIT_MS);
      pendingCommitRef.current.set(key, entry);
    },
    [flushCommit],
  );

  const scheduleSessionUi = useCallback(
    (key, patch) => {
      const existing = pendingUiRef.current.get(key);
      if (existing) {
        Object.assign(existing.patch, patch);
        return;
      }
      const entry = { patch: { ...patch }, timer: 0 };
      entry.timer = window.setTimeout(() => flushSessionUi(key), LIVE_UI_MS);
      pendingUiRef.current.set(key, entry);
    },
    [flushSessionUi],
  );

  const findBlock = useCallback((id) => {
    const pages = pagesRef.current || {};
    const onPage = (pages[pageRef.current] || []).find((block) => block.id === id);
    if (onPage) return onPage;
    for (const list of Object.values(pages)) {
      const found = (list || []).find((block) => block.id === id);
      if (found) return found;
    }
    return null;
  }, []);

  const stopSheetRealtime = useCallback((id) => {
    const key = String(id).includes(":") ? String(id) : realtimeSessionKey(pageRef.current, id);
    flushSessionUi(key);
    flushCommit(key);
    stopsRef.current.get(key)?.();
    stopsRef.current.delete(key);
    setRealtimeById((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }, [flushCommit, flushSessionUi]);

  const stopPageRealtime = useCallback((targetPageId) => {
    const prefix = `${targetPageId || ""}:`;
    for (const key of [...stopsRef.current.keys()]) {
      if (String(key).startsWith(prefix)) stopSheetRealtime(key);
    }
    setRealtimeById((current) => {
      const next = { ...current };
      let changed = false;
      for (const key of Object.keys(next)) {
        if (!String(key).startsWith(prefix)) continue;
        delete next[key];
        changed = true;
      }
      return changed ? next : current;
    });
  }, [stopSheetRealtime]);

  const startSheetRealtime = useCallback(
    (id, explicitPageId) => {
      const block = findBlock(id);
      const sheet = block?.type === "chart" ? findBlock(block.sourceSheetId) : block;
      if (!sheet || sheet.type !== "sheet") return;
      const def = realtimeTargetForBlock(sheet);
      if (!def) return;
      const page = explicitPageId || pageRef.current;
      const key = realtimeSessionKey(page, sheet.id);
      const life = sheetLife(sheet);
      stopsRef.current.get(key)?.();
      stopsRef.current.delete(key);
      if (life?.stopped) {
        setRealtimeById((current) => ({
          ...current,
          [key]: {
            running: false,
            closed: true,
            notice: closedLifeMessage(life.outcome),
            status: "Market closed",
            liveCells: current[key]?.liveCells || null,
          },
        }));
        return;
      }
      const datasetId = resolveLiveTradeDatasetId(sheet, ownerScopeRef.current);
      setRealtimeById((current) => ({
        ...current,
        [key]: {
          running: true,
          status: "Starting",
          liveCells: null,
          closesAt: life?.closeMs || null,
          closed: false,
          notice: "",
          ...(datasetId
            ? {
                datasetId,
                datasetRevision: liveTradeDatasetStore.getRevision(datasetId) || 0,
              }
            : {}),
        },
      }));
      let watch = 0;
      let committedRecords = null;
      let boundDatasetId = datasetId;
      const handle = startSheetRealtimeTransport(sheet, def, {
        ownerScope: ownerScopeRef.current,
        onStatus(status) {
          setRealtimeById((current) => {
            const session = current[key];
            if (!session?.running || session.status === status) return current;
            return { ...current, [key]: { ...session, status } };
          });
        },
        onCells(liveCells) {
          // Legacy path: Session UI coalesced; block persistence debounced.
          scheduleCommit(page, sheet.id, liveCells, committedRecords);
          scheduleSessionUi(key, { liveCells });
        },
        onRecords(liveRecords, options) {
          // Feeds that collect rows write them onto the sheet, so stopping keeps every row.
          if (options?.commit) committedRecords = liveRecords;
          if (options?.datasetId) {
            // Shared dataset path: do not clone the full tape into React context.
            boundDatasetId = options.datasetId;
            scheduleCommit(page, sheet.id, null, liveRecords, {
              datasetId: options.datasetId,
              revision: options.revision,
            });
            scheduleSessionUi(key, {
              datasetId: options.datasetId,
              datasetRevision: options.revision,
              // Keep a null liveRecords so consumers know to read the store.
              liveRecords: null,
            });
            return;
          }
          scheduleSessionUi(key, { liveRecords });
        },
        onDataset(event) {
          if (!event?.datasetId) return;
          boundDatasetId = event.datasetId;
          // Always publish revision so sheet + chart report the same number; skip row work when unchanged.
          scheduleSessionUi(key, {
            datasetId: event.datasetId,
            datasetRevision: event.revision,
          });
        },
        onFatal(status) {
          flushSessionUi(key);
          flushCommit(key);
          stopsRef.current.get(key)?.();
          stopsRef.current.delete(key);
          setRealtimeById((current) => ({
            ...current,
            [key]: {
              running: false,
              status,
              liveCells: current[key]?.liveCells || null,
              ...(boundDatasetId
                ? {
                    datasetId: boundDatasetId,
                    datasetRevision: liveTradeDatasetStore.getRevision(boundDatasetId) || current[key]?.datasetRevision || 0,
                  }
                : {}),
            },
          }));
        },
      });
      const stop = () => {
        window.clearInterval(watch);
        flushSessionUi(key);
        flushCommit(key);
        handle.stop();
      };
      if (life?.closeMs && life.closeMs > Date.now()) {
        watch = window.setInterval(() => {
          if (Date.now() < life.closeMs) return;
          stop();
          stopsRef.current.delete(key);
          setRealtimeById((current) => ({
            ...current,
            [key]: {
              running: false,
              closed: true,
              notice: closedLifeMessage(life.outcome),
              status: "Market closed",
              liveCells: current[key]?.liveCells || null,
              closesAt: life.closeMs,
              ...(boundDatasetId
                ? {
                    datasetId: boundDatasetId,
                    datasetRevision: liveTradeDatasetStore.getRevision(boundDatasetId) || current[key]?.datasetRevision || 0,
                  }
                : {}),
            },
          }));
        }, 15000);
      }
      stopsRef.current.set(key, stop);
    },
    [findBlock, flushCommit, flushSessionUi, scheduleCommit, scheduleSessionUi],
  );

  useEffect(() => {
    const liveIds = new Set();
    for (const [page, list] of Object.entries(blocksByPage || {})) {
      for (const block of list || []) liveIds.add(realtimeSessionKey(page, block.id));
    }
    for (const id of [...stopsRef.current.keys()]) {
      if (!liveIds.has(id)) stopSheetRealtime(id);
    }
  }, [blocksByPage, stopSheetRealtime]);

  useEffect(
    () => () => {
      for (const key of [...pendingUiRef.current.keys()]) flushSessionUi(key);
      for (const key of [...pendingCommitRef.current.keys()]) flushCommit(key);
      for (const stop of stopsRef.current.values()) stop();
      stopsRef.current.clear();
    },
    [flushCommit, flushSessionUi],
  );

  return { realtimeById, startSheetRealtime, stopSheetRealtime, stopPageRealtime };
}
