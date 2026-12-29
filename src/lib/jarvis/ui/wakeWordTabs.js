export const WAKEWORD_TAB_LOCK_KEY = "lychee.jarvis.wake.owner";

export function createWakeTabLock({
  tabId,
  storage,
  now = () => Date.now(),
  ttlMs = 4000,
  key = WAKEWORD_TAB_LOCK_KEY,
} = {}) {
  const id = String(tabId || "tab");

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

  function claim() {
    const current = read();
    if (current && current.tabId !== id && !expired(current)) {
      return { ok: false, owner: current.tabId };
    }
    const record = { tabId: id, expiresAt: now() + ttlMs };
    write(record);
    const confirmed = read();
    if (confirmed && confirmed.tabId !== id && !expired(confirmed)) {
      return { ok: false, owner: confirmed.tabId };
    }
    return { ok: true, owner: id };
  }

  function heartbeat() {
    const current = read();
    if (!current || current.tabId !== id) return claim();
    write({ tabId: id, expiresAt: now() + ttlMs });
    return { ok: true, owner: id };
  }

  function release() {
    const current = read();
    if (current?.tabId === id) {
      try {
        storage?.removeItem?.(key);
      } catch {
        write({ tabId: "", expiresAt: 0 });
      }
    }
    return { ok: true };
  }

  function isOwner() {
    const current = read();
    return Boolean(current && current.tabId === id && !expired(current));
  }

  return { claim, heartbeat, release, isOwner, read, tabId: id };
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
