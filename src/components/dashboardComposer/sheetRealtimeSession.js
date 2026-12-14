"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { startSheetRealtimeTransport } from "@/components/dashboardComposer/sheetRealtimeTransport";
import { realtimeSessionKey, realtimeTargetForBlock } from "@/lib/realtime/sheetRealtime";
import { closedLifeMessage, sheetLife } from "@/lib/markets/marketLife";
import {
  liveTradeDatasetStore,
  resolveLiveTradeDatasetId,
  usesSharedLiveTradeDataset,
} from "@/lib/realtime/liveTradeDatasetStore";
import { liveTradeDatasetPollers } from "@/lib/realtime/liveTradeDatasetPoller";

/** Persist live tape onto canvas blocks at most this often (UI reads session.liveRecords). */
const LIVE_COMMIT_MS = 1500;
/** Coalesce session tape patches so WorkspaceCanvas context does not churn every WS fill. */
const LIVE_UI_MS = 250;

/**
 * Session keys are `${pageId}:${blockId}` and pageId itself may contain colons
 * (`welcome:welcome`). Never split on the first `:`.
 */
function blockIdFromSessionKey(key, pageId) {
  const k = String(key || "");
  const page = String(pageId || "");
  if (page && k.startsWith(`${page}:`)) return k.slice(page.length + 1);
  const i = k.lastIndexOf(":");
  return i >= 0 ? k.slice(i + 1) : k;
}

function pageIdFromSessionKey(key, fallbackPageId) {
  const k = String(key || "");
  const page = String(fallbackPageId || "");
  if (page && k.startsWith(`${page}:`)) return page;
  const i = k.lastIndexOf(":");
  return i >= 0 ? k.slice(0, i) : page;
}

/**
 * Live ticks update this session and are written onto the sheet, so stopping
 * the pull keeps the rows that arrived. Charts read the same cells / dataset.
 *
 * Kalshi shared-dataset path: the poller is keyed by datasetId (one transport),
 * sheet/chart attach as consumers, and the poller stops on explicit Live stop or
 * when the final consumer detaches.
 *
 * @param {Record<string, object[]>} blocksByPage
 * @param {string} pageId
 * @param {(page: string, sheetId: string, cells: object | null, records: object[] | null, meta?: object) => void} onLiveCells
 * @param {{ ownerScope?: string }} [options]
 */
export function useSheetRealtime(blocksByPage, pageId, onLiveCells, options = {}) {
  const [realtimeById, setRealtimeById] = useState({});
  /** Legacy (non-dataset) stops keyed by page:sheetId. */
  const stopsRef = useRef(new Map());
  /** datasetId → Set of consumer keys (page:blockId). */
  const datasetConsumersRef = useRef(new Map());
  const pagesRef = useRef(blocksByPage);
  pagesRef.current = blocksByPage;
  const pageRef = useRef(pageId);
  pageRef.current = pageId;
  const onLiveCellsRef = useRef(onLiveCells);
  onLiveCellsRef.current = onLiveCells;
  /** @type {React.MutableRefObject<Map<string, { timer: number, page: string, sheetId: string, cells: object | null, records: object[] | null, datasetId?: string, revision?: number, persistHistory?: boolean }>>} */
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
      persistHistory: pending.persistHistory,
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
      if (!session) return current;
      // Dataset sessions stay visible after stop (held history); legacy requires running.
      if (!session.datasetId && !session?.running) return current;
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
        if (meta.persistHistory) existing.persistHistory = true;
        return;
      }
      const entry = {
        page,
        sheetId,
        cells,
        records: records ?? null,
        datasetId: meta.datasetId,
        revision: meta.revision,
        persistHistory: Boolean(meta.persistHistory),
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

  /** Mirror dataset session UI onto every attached consumer key. */
  const scheduleDatasetConsumersUi = useCallback(
    (datasetId, patch) => {
      const consumers = datasetConsumersRef.current.get(datasetId);
      if (!consumers?.size) {
        scheduleSessionUi(liveTradeDatasetPollers.sessionKey(datasetId), patch);
        return;
      }
      for (const key of consumers) scheduleSessionUi(key, patch);
      scheduleSessionUi(liveTradeDatasetPollers.sessionKey(datasetId), patch);
    },
    [scheduleSessionUi],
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

  const resolveBindBlock = useCallback(
    (id) => {
      const block = findBlock(id);
      if (!block) return null;
      if (block.type === "sheet") return { consumer: block, transportBlock: block };
      if (block.type === "chart") {
        const sheet = findBlock(block.sourceSheetId);
        if (sheet?.type === "sheet") return { consumer: block, transportBlock: sheet };
        // Chart-alone: still bind when datasetId is present.
        if (String(block.datasetId || "").trim()) {
          return {
            consumer: block,
            transportBlock: {
              ...block,
              type: "sheet",
              integrationId: block.integrationId || "kalshiLive",
              table: block.table || "trades",
              pull: block.pull || {},
              columns: block.columns || [],
              records: liveTradeDatasetStore.getRows(block.datasetId) || block.records || [],
            },
          };
        }
      }
      return null;
    },
    [findBlock],
  );

  const stopLegacyRealtime = useCallback(
    (key) => {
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
    },
    [flushCommit, flushSessionUi],
  );

  const stopDatasetRealtime = useCallback(
    (datasetId, { persist = true } = {}) => {
      const id = String(datasetId || "").trim();
      if (!id) return;
      const consumers = [...(datasetConsumersRef.current.get(id) || [])];
      const dsKey = liveTradeDatasetPollers.sessionKey(id);
      for (const key of [...consumers, dsKey]) {
        flushSessionUi(key);
        // Drop pending live preview commits — do not flush a 50-row tick onto the block.
        const pending = pendingCommitRef.current.get(key);
        if (pending) {
          window.clearTimeout(pending.timer);
          pendingCommitRef.current.delete(key);
        }
      }
      liveTradeDatasetPollers.stopDataset(id);
      liveTradeDatasetStore.setStatus(id, { connection: "stopped", freshness: "held" });
      if (persist) {
        // Fresh full snapshot — do not pre-slice; IndexedDB retain via rememberSheetRecords,
        // server caps stay in savedBlocksByPage / SAVED_SHEET_ROWS.
        const history = liveTradeDatasetStore.getRows(id) || [];
        const revision = liveTradeDatasetStore.getRevision(id) || 0;
        const sheetKeys = consumers.filter((key) => {
          const blockId = blockIdFromSessionKey(key, pageRef.current);
          const block = findBlock(blockId);
          return block?.type === "sheet";
        });
        // Chart-only dashboards: persist held history onto the chart block when no sheet remains.
        const persistKeys =
          sheetKeys.length > 0
            ? sheetKeys
            : consumers.filter((key) => {
                const blockId = blockIdFromSessionKey(key, pageRef.current);
                const block = findBlock(blockId);
                return block?.type === "chart";
              });
        for (const key of persistKeys) {
          const page = pageIdFromSessionKey(key, pageRef.current);
          const sheetId = blockIdFromSessionKey(key, page);
          onLiveCellsRef.current?.(page, sheetId, null, history, {
            datasetId: id,
            revision,
            persistHistory: true,
          });
        }
      }
      datasetConsumersRef.current.delete(id);
      setRealtimeById((current) => {
        const next = { ...current };
        let changed = false;
        for (const key of [...consumers, dsKey]) {
          if (!next[key]) continue;
          next[key] = {
            ...next[key],
            running: false,
            status: "Stopped",
            datasetId: id,
            datasetRevision: liveTradeDatasetStore.getRevision(id) || next[key].datasetRevision || 0,
          };
          changed = true;
        }
        return changed ? next : current;
      });
    },
    [findBlock, flushSessionUi],
  );

  const stopSheetRealtime = useCallback(
    (id) => {
      const raw = String(id || "");
      const key = raw.includes(":") && raw.startsWith(`${pageRef.current}:`) ? raw : realtimeSessionKey(pageRef.current, id);
      // Explicit Live stop on a dataset-backed block stops the dataset poller.
      const blockId = blockIdFromSessionKey(key, pageRef.current);
      const block = findBlock(blockId) || findBlock(id);
      const datasetId =
        String(block?.datasetId || "").trim() ||
        (block ? resolveLiveTradeDatasetId(block, ownerScopeRef.current) : "") ||
        (raw.startsWith("ds:") ? raw.slice(3) : "");
      if (datasetId && (datasetConsumersRef.current.has(datasetId) || liveTradeDatasetPollers.isRunning(datasetId))) {
        stopDatasetRealtime(datasetId, { persist: true });
        return;
      }
      stopLegacyRealtime(key);
    },
    [findBlock, stopDatasetRealtime, stopLegacyRealtime],
  );

  const stopPageRealtime = useCallback(
    (targetPageId) => {
      const prefix = `${targetPageId || ""}:`;
      const datasetIds = new Set();
      for (const [datasetId, consumers] of datasetConsumersRef.current.entries()) {
        for (const key of consumers) {
          if (String(key).startsWith(prefix)) datasetIds.add(datasetId);
        }
      }
      for (const datasetId of datasetIds) stopDatasetRealtime(datasetId, { persist: true });
      for (const key of [...stopsRef.current.keys()]) {
        if (String(key).startsWith(prefix)) stopLegacyRealtime(key);
      }
      setRealtimeById((current) => {
        const next = { ...current };
        let changed = false;
        for (const key of Object.keys(next)) {
          if (!String(key).startsWith(prefix) && !String(key).startsWith("ds:")) continue;
          // Keep dataset held sessions for chart-alone history; clear running legacy.
          if (String(key).startsWith("ds:")) continue;
          if (next[key]?.datasetId) {
            next[key] = { ...next[key], running: false, status: next[key].status || "Stopped" };
          } else {
            delete next[key];
          }
          changed = true;
        }
        return changed ? next : current;
      });
    },
    [stopDatasetRealtime, stopLegacyRealtime],
  );

  const startSheetRealtime = useCallback(
    (id, explicitPageId) => {
      const bound = resolveBindBlock(id);
      if (!bound) return;
      const { consumer, transportBlock } = bound;
      const def = realtimeTargetForBlock(transportBlock);
      if (!def) return;
      const page = explicitPageId || pageRef.current;
      const consumerKey = realtimeSessionKey(page, consumer.id);
      const life = sheetLife(transportBlock);
      const datasetId = usesSharedLiveTradeDataset(transportBlock)
        ? resolveLiveTradeDatasetId(transportBlock, ownerScopeRef.current) ||
          String(consumer.datasetId || "").trim()
        : "";

      if (life?.stopped) {
        setRealtimeById((current) => ({
          ...current,
          [consumerKey]: {
            running: false,
            closed: true,
            notice: closedLifeMessage(life.outcome),
            status: "Market closed",
            liveCells: current[consumerKey]?.liveCells || null,
            ...(datasetId
              ? { datasetId, datasetRevision: liveTradeDatasetStore.getRevision(datasetId) || 0 }
              : {}),
          },
        }));
        return;
      }

      // ——— Shared dataset path: one poller per datasetId ———
      if (datasetId) {
        // Attach the clicked block plus sibling sheet/chart consumers that share datasetId.
        const siblingKeys = [];
        for (const item of pagesRef.current?.[page] || []) {
          if (String(item?.datasetId || "").trim() !== datasetId) continue;
          siblingKeys.push(realtimeSessionKey(page, item.id));
        }
        if (!siblingKeys.includes(consumerKey)) siblingKeys.push(consumerKey);

        const consumers = datasetConsumersRef.current.get(datasetId) || new Set();
        for (const key of siblingKeys) consumers.add(key);
        datasetConsumersRef.current.set(datasetId, consumers);

        // Prefer a sheet block for transport params when available.
        const sheetForTransport =
          transportBlock.type === "sheet" && transportBlock.id
            ? transportBlock
            : [...consumers]
                .map((key) => {
                  const blockId = blockIdFromSessionKey(key, page);
                  return findBlock(blockId);
                })
                .find((block) => block?.type === "sheet") || transportBlock;

        const commitTargetId = sheetForTransport.type === "sheet" ? sheetForTransport.id : consumer.id;

        setRealtimeById((current) => {
          const next = { ...current };
          const base = {
            running: true,
            status: "Starting",
            liveCells: null,
            closesAt: life?.closeMs || null,
            closed: false,
            notice: "",
            datasetId,
            datasetRevision: liveTradeDatasetStore.getRevision(datasetId) || 0,
          };
          for (const key of siblingKeys) {
            next[key] = { ...(current[key] || {}), ...base, status: current[key]?.status || base.status };
          }
          next[liveTradeDatasetPollers.sessionKey(datasetId)] = {
            running: true,
            status: "Starting",
            datasetId,
            datasetRevision: liveTradeDatasetStore.getRevision(datasetId) || 0,
          };
          return next;
        });

        let watch = 0;
        let attached = { started: false, reused: false, startCount: 0 };
        for (const key of siblingKeys) {
          const result = liveTradeDatasetPollers.attachConsumer(datasetId, key, {
            block: { ...sheetForTransport, datasetId },
            def,
            startTransport: (block, endpointDef, handlers) =>
              startSheetRealtimeTransport(block, endpointDef, handlers),
            handlers: {
              ownerScope: ownerScopeRef.current,
              onStatus(status) {
                scheduleDatasetConsumersUi(datasetId, { status, running: true, datasetId });
              },
              onCells() {
                /* shared path does not rebuild full cells */
              },
              onRecords(liveRecords, recordOptions) {
                if (!recordOptions?.commit) return;
                const sheetStill = findBlock(commitTargetId);
                if (sheetStill?.type === "sheet") {
                  scheduleCommit(page, commitTargetId, null, liveRecords, {
                    datasetId,
                    revision: recordOptions.revision,
                    persistHistory: Boolean(recordOptions.persistHistory),
                  });
                }
                scheduleDatasetConsumersUi(datasetId, {
                  datasetId,
                  datasetRevision: recordOptions.revision,
                  liveRecords: null,
                  running: true,
                });
              },
              onDataset(event) {
                if (!event?.datasetId) return;
                scheduleDatasetConsumersUi(datasetId, {
                  datasetId: event.datasetId,
                  datasetRevision: event.revision,
                  lastDelta: {
                    added: event.added || 0,
                    reordered: Boolean(event.reordered),
                    addedIds: event.addedIds || [],
                    deltaRows: event.deltaRows || [],
                  },
                  running: true,
                });
              },
              onFatal(status) {
                stopDatasetRealtime(datasetId, { persist: true });
                scheduleDatasetConsumersUi(datasetId, { running: false, status });
              },
            },
          });
          if (result.started) attached = result;
          else if (result.reused) attached = { ...attached, reused: true, startCount: result.startCount };
        }

        // Remount / second consumer: do not start another transport.
        if (attached.reused && !attached.started) {
          scheduleDatasetConsumersUi(datasetId, {
            running: true,
            status: "Receiving data",
            datasetId,
            datasetRevision: liveTradeDatasetStore.getRevision(datasetId) || 0,
          });
        }

        if (life?.closeMs && life.closeMs > Date.now() && attached.started) {
          watch = window.setInterval(() => {
            if (Date.now() < life.closeMs) return;
            window.clearInterval(watch);
            stopDatasetRealtime(datasetId, { persist: true });
            scheduleDatasetConsumersUi(datasetId, {
              running: false,
              closed: true,
              notice: closedLifeMessage(life.outcome),
              status: "Market closed",
              closesAt: life.closeMs,
            });
          }, 15000);
        }
        return;
      }

      // ——— Legacy path (unchanged): one poller per sheet ———
      const key = realtimeSessionKey(page, transportBlock.id);
      stopsRef.current.get(key)?.();
      stopsRef.current.delete(key);
      setRealtimeById((current) => ({
        ...current,
        [key]: { running: true, status: "Starting", liveCells: null, closesAt: life?.closeMs || null, closed: false, notice: "" },
      }));
      let watch = 0;
      let committedRecords = null;
      const handle = startSheetRealtimeTransport(transportBlock, def, {
        ownerScope: ownerScopeRef.current,
        onStatus(status) {
          setRealtimeById((current) => {
            const session = current[key];
            if (!session?.running || session.status === status) return current;
            return { ...current, [key]: { ...session, status } };
          });
        },
        onCells(liveCells) {
          scheduleCommit(page, transportBlock.id, liveCells, committedRecords);
          scheduleSessionUi(key, { liveCells });
        },
        onRecords(liveRecords, recordOptions) {
          if (recordOptions?.commit) committedRecords = liveRecords;
          scheduleSessionUi(key, { liveRecords });
        },
        onFatal(status) {
          flushSessionUi(key);
          flushCommit(key);
          stopsRef.current.get(key)?.();
          stopsRef.current.delete(key);
          setRealtimeById((current) => ({
            ...current,
            [key]: { running: false, status, liveCells: current[key]?.liveCells || null },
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
            },
          }));
        }, 15000);
      }
      stopsRef.current.set(key, stop);
    },
    [
      findBlock,
      flushCommit,
      flushSessionUi,
      resolveBindBlock,
      scheduleCommit,
      scheduleDatasetConsumersUi,
      scheduleSessionUi,
      stopDatasetRealtime,
    ],
  );

  // Detach consumers whose blocks disappeared; stop poller only when none remain.
  useEffect(() => {
    const alive = new Set();
    /** @type {Map<string, Set<string>>} */
    const datasetAlive = new Map();
    for (const [page, list] of Object.entries(blocksByPage || {})) {
      for (const block of list || []) {
        if (!block?.id) continue;
        const key = realtimeSessionKey(page, block.id);
        alive.add(key);
        const datasetId = String(block.datasetId || "").trim();
        if (!datasetId) continue;
        const set = datasetAlive.get(datasetId) || new Set();
        set.add(key);
        datasetAlive.set(datasetId, set);
      }
    }

    // Legacy stops: remove when the sheet block is gone.
    for (const id of [...stopsRef.current.keys()]) {
      if (!alive.has(id)) stopLegacyRealtime(id);
    }

    // Dataset consumers: detach missing; stop when final consumer detaches.
    for (const [datasetId, consumers] of [...datasetConsumersRef.current.entries()]) {
      const still = datasetAlive.get(datasetId) || new Set();
      for (const key of [...consumers]) {
        if (still.has(key)) continue;
        consumers.delete(key);
        const result = liveTradeDatasetPollers.detachConsumer(datasetId, key);
        if (result.stopped) {
          datasetConsumersRef.current.delete(datasetId);
          liveTradeDatasetStore.setStatus(datasetId, { connection: "stopped", freshness: "held" });
          setRealtimeById((current) => {
            const next = { ...current };
            const dsKey = liveTradeDatasetPollers.sessionKey(datasetId);
            if (next[key]) next[key] = { ...next[key], running: false, status: "Stopped" };
            if (next[dsKey]) next[dsKey] = { ...next[dsKey], running: false, status: "Stopped" };
            return next;
          });
        }
      }
      if (consumers.size) datasetConsumersRef.current.set(datasetId, consumers);
      else datasetConsumersRef.current.delete(datasetId);
    }
  }, [blocksByPage, stopLegacyRealtime]);

  useEffect(
    () => () => {
      for (const key of [...pendingUiRef.current.keys()]) flushSessionUi(key);
      for (const key of [...pendingCommitRef.current.keys()]) flushCommit(key);
      for (const stop of stopsRef.current.values()) stop();
      stopsRef.current.clear();
      for (const datasetId of [...datasetConsumersRef.current.keys()]) {
        liveTradeDatasetPollers.stopDataset(datasetId);
      }
      datasetConsumersRef.current.clear();
    },
    [flushCommit, flushSessionUi],
  );

  return { realtimeById, startSheetRealtime, stopSheetRealtime, stopPageRealtime };
}
