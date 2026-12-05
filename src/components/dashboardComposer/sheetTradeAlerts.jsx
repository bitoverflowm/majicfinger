"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  SHEET_TRADE_ALERTS_PAUSE_EVENT,
  SHEET_TRADE_ALERTS_PAUSE_KEY,
  collectFreshSheetTrades,
  formatSheetTradeAlertLine,
  isSheetTradeAlertSource,
  seedSheetTradeAlertKeys,
  sheetTradeAlertKey,
} from "@/components/dashboardComposer/sheetTradeAlertsLogic";

/** Visible window for NEW TRADE alerts; Pause/View still dismiss immediately. */
const TOAST_MS = 5000;

export {
  SHEET_TRADE_ALERTS_PAUSE_EVENT,
  SHEET_TRADE_ALERTS_PAUSE_KEY,
  isSheetTradeAlertSource,
  sheetTradeAlertKey,
};

function SheetTradeLine({ trade }) {
  const line = formatSheetTradeAlertLine(trade);
  return (
    <p className="text-[13.5px] font-semibold leading-snug">
      <span className={line.verb === "Sold" ? "text-rose-500" : "text-emerald-500"}>{line.verb}</span>{" "}
      {line.detail}
    </p>
  );
}

export function SheetTradeToast({ title, trades, onPause, onView }) {
  const [first, ...rest] = trades;
  const more = rest.length;
  const market = formatSheetTradeAlertLine(first).market;
  return (
    <div className="w-[356px] rounded-xl border border-border bg-background p-3.5 text-foreground shadow-lg">
      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-[#0b7fd4]">
        <span className="relative flex size-2" aria-hidden>
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#0d99ff] opacity-75" />
          <span className="relative inline-flex size-2 rounded-full bg-[#0d99ff]" />
        </span>
        <span className="truncate">{more ? `${trades.length} new trades · ${title}` : `New trade · ${title}`}</span>
      </div>
      <div className="mt-2">
        <SheetTradeLine trade={first} />
        {market ? <p className="mt-1 truncate text-[12px] text-muted-foreground">{market}</p> : null}
      </div>
      {more ? (
        <ul className="mt-2 space-y-0.5 text-[12px] text-muted-foreground">
          {rest.slice(0, 2).map((trade) => {
            const line = formatSheetTradeAlertLine(trade);
            return (
              <li key={sheetTradeAlertKey(trade)} className="truncate">
                {line.verb} {line.detail}
                {line.market ? ` · ${line.market}` : ""}
              </li>
            );
          })}
          {more > 2 ? <li>and {more - 2} more</li> : null}
        </ul>
      ) : null}
      <div className="mt-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onPause}
          title="Stop these alerts. New trades keep landing on the sheet."
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-[12px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <Pause className="size-3.5" aria-hidden />
          Pause
        </button>
        <button type="button" onClick={onView} className="rounded-md bg-[#2f6fed] px-3 py-1.5 text-[12px] font-medium text-white hover:bg-[#2f6fed]/90">
          View
        </button>
      </div>
    </div>
  );
}

/**
 * Holder-style alerts when a live trades sheet receives new fills.
 * Seeds on the first ready snapshot (no toast), then diffs by trade key.
 * Paused alerts skip toasts; rows still update on the sheet.
 *
 * @param {{
 *   rows: object[],
 *   ready: boolean,
 *   sheetId: string,
 *   title: string,
 *   viewRef: import("react").RefObject<HTMLElement | null>,
 *   onView: () => void,
 * }} props
 */
export function useSheetTradeAlerts({ rows, ready, sheetId, title, viewRef, onView }) {
  const [paused, setPausedState] = useState(false);
  const pausedRef = useRef(false);
  pausedRef.current = paused;
  const seenRef = useRef(null);
  const toastRef = useRef(null);
  const titleRef = useRef(title);
  titleRef.current = title;
  const onViewRef = useRef(onView);
  onViewRef.current = onView;

  useEffect(() => {
    try {
      setPausedState(window.localStorage.getItem(SHEET_TRADE_ALERTS_PAUSE_KEY) === "1");
    } catch {
      /* storage blocked */
    }
    const onPause = (event) => setPausedState(!!event.detail);
    const onStorage = (event) => {
      if (event.key === SHEET_TRADE_ALERTS_PAUSE_KEY) setPausedState(event.newValue === "1");
    };
    window.addEventListener(SHEET_TRADE_ALERTS_PAUSE_EVENT, onPause);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(SHEET_TRADE_ALERTS_PAUSE_EVENT, onPause);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    if (paused && toastRef.current) toast.dismiss(toastRef.current.id);
  }, [paused]);

  const setPaused = useCallback((next) => {
    try {
      window.localStorage.setItem(SHEET_TRADE_ALERTS_PAUSE_KEY, next ? "1" : "0");
    } catch {
      /* storage blocked */
    }
    window.dispatchEvent(new CustomEvent(SHEET_TRADE_ALERTS_PAUSE_EVENT, { detail: next }));
  }, []);

  useEffect(() => {
    seenRef.current = null;
    if (toastRef.current) toast.dismiss(toastRef.current.id);
    toastRef.current = null;
  }, [sheetId]);

  useEffect(() => {
    if (!ready) {
      seenRef.current = null;
      return;
    }
    if (!seenRef.current) {
      seenRef.current = seedSheetTradeAlertKeys(rows);
      return;
    }
    const fresh = collectFreshSheetTrades(seenRef.current, rows);
    if (!fresh.length || pausedRef.current) return;
    const onScreen = document.visibilityState === "visible" && viewRef.current?.offsetParent != null;
    if (!onScreen) return;
    const now = Date.now();
    const shown = toastRef.current;
    // Keep the original show clock when later fills join — resetting `at` (and
    // re-arming a full duration) left busy live sheets with a stuck toast.
    const joining = shown && now - shown.at < TOAST_MS;
    const toastId = joining ? shown.id : `sheet-trades-${sheetId}-${now}`;
    const trades = joining ? [...fresh, ...shown.trades] : fresh;
    const at = joining ? shown.at : now;
    const duration = Math.max(400, TOAST_MS - (now - at));
    toastRef.current = { id: toastId, trades, at };
    toast.custom(
      (id) => (
        <SheetTradeToast
          title={titleRef.current}
          trades={trades}
          onPause={() => {
            toast.dismiss(id);
            setPaused(true);
          }}
          onView={() => {
            toast.dismiss(id);
            onViewRef.current?.();
          }}
        />
      ),
      { id: toastId, duration, onDismiss: () => (toastRef.current = null), onAutoClose: () => (toastRef.current = null) },
    );
  }, [ready, rows, setPaused, sheetId, viewRef]);

  useEffect(
    () => () => {
      if (toastRef.current) toast.dismiss(toastRef.current.id);
    },
    [],
  );

  return { paused, setPaused };
}

/** Pause or resume sheet trade alerts (shared across live trade sheets). */
export function SheetTradeAlertsToggle({ paused, onChange, className }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!paused)}
      aria-pressed={paused}
      title={paused ? "Show an alert again when a new trade lands on this sheet." : "Stop the trade alerts. New trades still land on the sheet."}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] hover:bg-muted hover:text-foreground",
        paused ? "font-medium text-foreground" : "text-muted-foreground",
        className,
      )}
    >
      {paused ? <Play className="size-3" aria-hidden /> : <Pause className="size-3" aria-hidden />}
      {paused ? "Resume alerts" : "Pause alerts"}
    </button>
  );
}
