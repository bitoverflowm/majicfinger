"use client";

import { useEffect, useRef } from "react";
import { registerTerminalHost } from "./viewStateStore.js";
import { jarvisClientId } from "../ui/clientContext.js";

/**
 * Register a live product surface so typed Jarvis view commands write the real
 * React state. Layout is unchanged; this only binds read/write.
 */
export function useRegisterTerminalHost(surface, api, deps = [], enabled = true) {
  const apiRef = useRef(api);
  apiRef.current = api;

  useEffect(() => {
    if (!enabled || !surface || !apiRef.current?.read || !apiRef.current?.write) return undefined;
    return registerTerminalHost({
      surface,
      clientId: apiRef.current.clientId || (typeof window !== "undefined" ? jarvisClientId() : "browser"),
      route: apiRef.current.route || (typeof window !== "undefined" ? window.location.pathname : ""),
      read: () => apiRef.current.read(),
      write: (next) => apiRef.current.write(next),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surface, enabled, ...deps]);
}
