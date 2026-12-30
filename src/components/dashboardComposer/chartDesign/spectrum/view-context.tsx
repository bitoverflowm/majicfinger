'use client';

import * as React from 'react';

export type SpectrumProbe = {
  title?: string | number;
  items: { label: string; value: any; color?: string; formatted?: string }[];
  source?: any;
  sources?: any[];
} | null;

type ViewContextValue = {
  report: (probe: SpectrumProbe) => void;
  format?: ((value: number) => string) | null;
  animation: boolean;
};

export const SpectrumViewContext = React.createContext<ViewContextValue | null>(null);

/** Send the hovered point to the shared dashboard tooltip. */
export function useSpectrumHover(probe: SpectrumProbe) {
  const context = React.useContext(SpectrumViewContext);
  const report = context?.report;
  const ref = React.useRef(probe);
  ref.current = probe;
  const previous = React.useRef('');
  React.useEffect(() => {
    const p = ref.current;
    const key = p ? JSON.stringify({
      title: p.title,
      items: p.items,
      source: p.source?.index,
      sources: p.sources?.slice(0, 3).map((r) => r?.index),
    }) : '';
    if (key === previous.current) return;
    previous.current = key;
    report?.(p);
  });
  React.useEffect(() => () => {
    if (previous.current) report?.(null);
    previous.current = '';
  }, [report]);
}

export function useSpectrumFormat() {
  return React.useContext(SpectrumViewContext)?.format || null;
}

export function SpectrumTooltipProbe({ probe }: { probe: SpectrumProbe }) {
  useSpectrumHover(probe);
  return null;
}
