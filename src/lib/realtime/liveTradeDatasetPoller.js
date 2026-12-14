/**
 * One Kalshi live poller per datasetId (not per sheet).
 * Consumers (sheet and/or chart) attach/detach; the transport stops on explicit
 * Live stop or when the final consumer detaches.
 */

/**
 * @typedef {object} DatasetPollerEntry
 * @property {string} datasetId
 * @property {Set<string>} consumers
 * @property {() => void} stop
 * @property {object | null} block
 * @property {number} startCount
 * @property {boolean} explicitStop
 */

/**
 * @param {{
 *   startTransport: (block: object, def: object, handlers: object) => { stop: () => void },
 * }} [options]
 */
export function createLiveTradeDatasetPollerRegistry(options = {}) {
  /** @type {Map<string, DatasetPollerEntry>} */
  const pollers = new Map();

  function sessionKey(datasetId) {
    return `ds:${String(datasetId || "").trim()}`;
  }

  function get(datasetId) {
    return pollers.get(String(datasetId || "").trim()) || null;
  }

  function listDatasetIds() {
    return [...pollers.keys()];
  }

  function consumerCount(datasetId) {
    return get(datasetId)?.consumers.size || 0;
  }

  function isRunning(datasetId) {
    const entry = get(datasetId);
    return Boolean(entry && entry.stop && !entry.explicitStop);
  }

  function startCount(datasetId) {
    return get(datasetId)?.startCount || 0;
  }

  /**
   * Attach a sheet or chart consumer. Starts the transport once.
   *
   * @param {string} datasetId
   * @param {string} consumerId  stable page:block id
   * @param {{
   *   block: object,
   *   def: object,
   *   handlers: object,
   *   startTransport?: (block: object, def: object, handlers: object) => { stop: () => void },
   * }} args
   * @returns {{ started: boolean, reused: boolean, startCount: number }}
   */
  function attachConsumer(datasetId, consumerId, args) {
    const id = String(datasetId || "").trim();
    const consumer = String(consumerId || "").trim();
    if (!id || !consumer) throw new Error("datasetId and consumerId required");

    let entry = pollers.get(id);
    if (entry?.explicitStop) {
      // Fresh Live after an explicit stop.
      entry.explicitStop = false;
    }

    if (entry?.stop) {
      entry.consumers.add(consumer);
      entry.block = args.block || entry.block;
      return { started: false, reused: true, startCount: entry.startCount };
    }

    const startTransport = args.startTransport || options.startTransport;
    if (typeof startTransport !== "function") throw new Error("startTransport required");

    entry = entry || {
      datasetId: id,
      consumers: new Set(),
      stop: null,
      block: null,
      startCount: 0,
      explicitStop: false,
    };
    entry.consumers.add(consumer);
    entry.block = args.block || entry.block;
    entry.startCount += 1;
    const handle = startTransport(args.block, args.def, args.handlers);
    entry.stop = () => {
      try {
        handle?.stop?.();
      } catch {
        /* ignore */
      }
      entry.stop = null;
    };
    pollers.set(id, entry);
    return { started: true, reused: false, startCount: entry.startCount };
  }

  /**
   * Detach one consumer. Stops the poller when none remain (unless already stopped).
   * @returns {{ stopped: boolean, remaining: number }}
   */
  function detachConsumer(datasetId, consumerId) {
    const id = String(datasetId || "").trim();
    const consumer = String(consumerId || "").trim();
    const entry = pollers.get(id);
    if (!entry) return { stopped: false, remaining: 0 };
    entry.consumers.delete(consumer);
    if (entry.consumers.size > 0) return { stopped: false, remaining: entry.consumers.size };
    if (entry.stop) entry.stop();
    entry.stop = null;
    pollers.delete(id);
    return { stopped: true, remaining: 0 };
  }

  /**
   * Explicit Live stop — tears down the poller regardless of consumer count.
   * Consumers are cleared so a later remount must attach again.
   */
  function stopDataset(datasetId) {
    const id = String(datasetId || "").trim();
    const entry = pollers.get(id);
    if (!entry) return false;
    entry.explicitStop = true;
    if (entry.stop) entry.stop();
    entry.stop = null;
    entry.consumers.clear();
    pollers.delete(id);
    return true;
  }

  function stopAll() {
    for (const id of [...pollers.keys()]) stopDataset(id);
  }

  function clear() {
    stopAll();
    pollers.clear();
  }

  return {
    sessionKey,
    get,
    listDatasetIds,
    consumerCount,
    isRunning,
    startCount,
    attachConsumer,
    detachConsumer,
    stopDataset,
    stopAll,
    clear,
  };
}

/** Process-wide registry used by the workspace realtime session. */
export const liveTradeDatasetPollers = createLiveTradeDatasetPollerRegistry();
