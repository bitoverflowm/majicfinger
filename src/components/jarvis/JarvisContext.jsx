"use client";

import { createContext, useContext } from "react";

export const JarvisContext = createContext(null);

export const JARVIS_WAKE_DEFAULT = {
  state: "disabled",
  label: "Hands-free off",
  enabled: false,
};

export function useJarvis() {
  return useContext(JarvisContext);
}
