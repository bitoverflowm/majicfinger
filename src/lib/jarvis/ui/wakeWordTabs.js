export const WAKEWORD_TAB_LOCK_KEY = "lychee.jarvis.wake.owner";
export const WAKEWORD_WEB_LOCK = "lychee.jarvis.wake";

export function createWakeTabLock({
  tabId,
  storage,
  now = () => Date.now(),
  ttlMs = 4000,
  key = WAKEWORD_TAB_LOCK_KEY,
  locks = typeof navigator !== "undefined" ? navigator.locks : null,
} = {}) {
  const id = String(tabId || "tab");
  let webLockHeld = false;
  let webLockRelease = null;
  let heartbeatTimer = null;

  function read() {
    try {
      const raw = storage?.getItem?.(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed?.tabId) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function write(record) {
    try {
      storage?.setItem?.(key, JSON.stringify(record));
    } catch {
      /* ignore */
    }
  }

  function expired(record) {
    if (!record) return true;
    return now() - Number(record.expiresAt || 0) > 0;
  }

  function claimLease() {
    const current = read();
    if (current && current.tabId !== id && !expired(current)) {
      return { ok: false, owner: current.tabId };
    }
    const record = { tabId: id, expiresAt: now() + ttlMs, renewedAt: now() };
    write(record);
    const confirmed = read();
    if (confirmed && confirmed.tabId !== id && !expired(confirmed)) {
      return { ok: false, owner: confirmed.tabId };
    }
    return { ok: true, owner: id };
  }

  function claim() {
    const leased = claimLease();
    if (leased.ok && locks?.request && !webLockHeld) {
      void locks.request(WAKEWORD_WEB_LOCK, { ifAvailable: true }, async (lock) => {
        if (!lock) return;
        webLockHeld = true;
        await new Promise((resolve) => {
          webLockRelease = resolve;
        });
        webLockHeld = false;
      });
    }
    return leased;
  }

  function heartbeat() {
    const current = read();
    if (!current || current.tabId !== id) return claimLease();
    write({ tabId: id, expiresAt: now() + ttlMs, renewedAt: now() });
    return { ok: true, owner: id };
  }

  function startHeartbeat(intervalMs = 1500) {
    stopHeartbeat();
    heartbeat();
    heartbeatTimer = setInterval(() => {
      heartbeat();
    }, intervalMs);
    if (heartbeatTimer && typeof heartbeatTimer.unref === "function") heartbeatTimer.unref();
    return heartbeatTimer;
  }

  function stopHeartbeat() {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  }

  function release() {
    stopHeartbeat();
    const current = read();
    if (current?.tabId === id) {
      try {
        storage?.removeItem?.(key);
      } catch {
        write({ tabId: "", expiresAt: 0 });
      }
    }
    if (typeof webLockRelease === "function") {
      webLockRelease();
      webLockRelease = null;
    }
    webLockHeld = false;
    return { ok: true };
  }

  function isOwner() {
    const current = read();
    return Boolean(current && current.tabId === id && !expired(current));
  }

  return { claim, heartbeat, startHeartbeat, stopHeartbeat, release, isOwner, read, tabId: id };
}

export function createMemoryTabStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = String(value);
    },
    removeItem(key) {
      delete data[key];
    },
  };
}
