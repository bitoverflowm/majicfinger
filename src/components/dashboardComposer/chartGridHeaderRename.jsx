"use client";

import { useEffect, useRef, useState } from "react";

const DOUBLE_CLICK_MS = 450;

/** Single header click selects. A second click on the same header renames it and leaves it selected. */
export function useChartHeaderClicks(onToggleColumn, canRename, selectedColumns = []) {
  const last = useRef({ index: -1, at: 0, renamed: false });
  const pendingClear = useRef(0);
  const pendingIndex = useRef(-1);
  const selectedRef = useRef(selectedColumns);
  const toggleRef = useRef(onToggleColumn);
  selectedRef.current = selectedColumns;
  toggleRef.current = onToggleColumn;
  const [renaming, setRenaming] = useState(-1);

  const clearPending = () => {
    if (!pendingClear.current) return -1;
    window.clearTimeout(pendingClear.current);
    const index = pendingIndex.current;
    pendingClear.current = 0;
    pendingIndex.current = -1;
    return index;
  };

  const flushPending = () => {
    const index = clearPending();
    if (index >= 0 && selectedRef.current.includes(index)) toggleRef.current?.(index);
  };

  useEffect(() => () => clearPending(), []);

  const beginRename = (index) => {
    if (!canRename || index < 0) return;
    clearPending();
    last.current = { index, at: Date.now(), renamed: true };
    if (!selectedRef.current.includes(index)) toggleRef.current?.(index);
    setRenaming(index);
  };

  const onHeaderClicked = (index) => {
    const now = Date.now();
    if (canRename && last.current.index === index && now - last.current.at < DOUBLE_CLICK_MS) {
      if (!last.current.renamed) beginRename(index);
      return;
    }
    flushPending();
    const wasSelected = selectedRef.current.includes(index);
    last.current = { index, at: now, renamed: false };
    // Selecting stays immediate. Clearing a selected header waits, so a double-click can rename without unselecting.
    if (canRename && wasSelected) {
      pendingIndex.current = index;
      pendingClear.current = window.setTimeout(() => {
        pendingClear.current = 0;
        pendingIndex.current = -1;
        if (selectedRef.current.includes(index)) toggleRef.current?.(index);
      }, DOUBLE_CLICK_MS);
      return;
    }
    onToggleColumn?.(index);
  };

  const onHeaderDoubleClick = () => {
    if (!canRename || last.current.index < 0) return;
    if (Date.now() - last.current.at > DOUBLE_CLICK_MS) return;
    if (!last.current.renamed) beginRename(last.current.index);
  };

  return { renaming, setRenaming, onHeaderClicked, onHeaderDoubleClick };
}

function headerBox(grid, host, index) {
  const bounds = grid?.getBounds?.(index, -1);
  const hostBox = host.getBoundingClientRect();
  if (bounds) {
    return {
      left: Math.round(bounds.x - hostBox.left),
      top: Math.round(bounds.y - hostBox.top),
      width: Math.max(48, Math.round(bounds.width)),
      height: Math.max(24, Math.round(bounds.height)),
    };
  }
  const canvas = host.querySelector('canvas[data-testid="data-grid-canvas"]');
  if (!canvas) return null;
  const canvasBox = canvas.getBoundingClientRect();
  return {
    left: Math.round(canvasBox.left - hostBox.left + 36),
    top: Math.round(canvasBox.top - hostBox.top),
    width: 76,
    height: 28,
  };
}

export function ChartHeaderRename({ gridRef, hostRef, columns, index, dark, onCommit, onCancel }) {
  const inputRef = useRef(null);
  const closed = useRef(false);
  const [box, setBox] = useState(null);
  const title = columns[index]?.title || "";

  useEffect(() => {
    const host = hostRef.current;
    if (!host || index < 0) return undefined;
    const place = () => setBox(headerBox(gridRef.current, host, index));
    place();
    const frame = window.requestAnimationFrame(place);
    return () => window.cancelAnimationFrame(frame);
  }, [gridRef, hostRef, index]);

  useEffect(() => {
    if (!box) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [box]);

  if (!box || index < 0) return null;

  const commit = () => {
    if (closed.current) return;
    closed.current = true;
    const next = String(inputRef.current?.value || "").trim().slice(0, 80);
    onCommit(next || title);
  };

  return (
    <input
      ref={inputRef}
      data-chart-column-rename=""
      aria-label="Column name"
      defaultValue={title}
      maxLength={80}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          commit();
        } else if (event.key === "Escape") {
          event.preventDefault();
          closed.current = true;
          onCancel();
        }
      }}
      className="absolute z-10 rounded-sm border border-[#0d99ff] px-1.5 text-[11px] font-semibold outline-none"
      style={{
        left: box.left,
        top: box.top,
        width: box.width,
        height: box.height,
        background: dark ? "#1c1916" : "#f7f4ef",
        color: dark ? "#E6EDF5" : "#17212E",
      }}
    />
  );
}
