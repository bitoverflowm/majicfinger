"use client";

import { createContext, useContext } from "react";

export const JarvisContext = createContext(null);

export function useJarvis() {
  return useContext(JarvisContext);
}
