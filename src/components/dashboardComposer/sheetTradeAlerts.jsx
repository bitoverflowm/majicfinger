"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { VenueTag } from "@/components/warRoom/VenueTag";
import {
  SHEET_TRADE_ALERTS_PAUSE_EVENT,
  SHEET_TRADE_ALERTS_PAUSE_KEY,
  collectFreshSheetTrades,
  formatSheetTradeAlertLine,
  isSheetTradeAlertSource,
  seedSheetTradeAlertKeys,
  sheetTradeAlertKey,
  sheetTradeAlertVenue,
} from "@/components/dashboardComposer/sheetTradeAlertsLogic";

/** Visible window for NEW TRADE alerts; Pause/View/Close still dismiss immediately. */
const TOAST_MS = 5000;

export {
  SHEET_TRADE_ALERTS_PAUSE_EVENT,
  SHEET_TRADE_ALERTS_PAUSE_KEY,
  isSheetTradeAlertSource,
  sheetTradeAlertKey,
  sheetTradeAlertVenue,
};

function SheetTradeLine({ trade, venue }) {
  const line = formatSheetTradeAlertLine(trade, venue);
  const tagVenue = line.venue || sheetTradeAlertVenue(venue);
  return (
    <p className="flex min-w-0 items-center gap-1.5 text-[13.5px] font-semibold leading-snug">
      {tagVenue ? <VenueTag venue={tagVenue} className="px-1.5 py-0.5 text-[10px]" /> : null}
      <span className="min-w-0 truncate">
        {line.side ? (
          <span className={line.side === "SELL" ? "text-rose-500" : "text-emerald-500"}>{line.side}</span>
        ) : null}
        {line.side && (line.outcome || line.price || line.count) ? " " : null}
        {[line.outcome, line.price, line.count].filter(Boolean).join(" ")}
      </span>
    </p>
  );
}

export function SheetTradeToast({ title, trades, venue, onPause, onView, onClose }) {
  const [first, ...rest] = trades;
  const more = rest.length;
  return (
    <div className="relative w-[356px] rounded-xl border border-border bg-background p-3.5 pr-9 text-foreground shadow-lg">
      {onClose ? (
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss alert"
          title="Dismiss"
          className="absolute right-2 top-2 inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      ) : null}
      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-[#0b7fd4]">
        <span className="relative flex size-2" aria-hidden>
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#0d99ff] opacity-75" />
          <span className="relative inline-flex size-2 rounded-full bg-[#0d99ff]" />
        </span>
        <span className="truncate">{more ? `${trades.length} new trades · ${title}` : `New trade · ${title}`}</span>
      </div>
      <div className="mt-2">
        <SheetTradeLine trade={first} venue={venue} />
      </div>
      {more ? (
        <ul className="mt-2 space-y-0.5 text-[12px] text-muted-foreground">
          {rest.slice(0, 2).map((trade) => {
            const line = formatSheetTradeAlertLine(trade, venue);
            const tag = line.venue || sheetTradeAlertVenue(venue);
            return (
              <li key={sheetTradeAlertKey(trade)} className="flex min-w-0 items-center gap-1.5 truncate">
                {tag ? <VenueTag venue={tag} className="px-1 py-px text-[9px]" /> : null}
                <span className="truncate">{line.line}</span>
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
 *   venue?: string,
 *   viewRef: import("react").RefObject<HTMLElement | null>,
 *   onView: () => void,
 * }} props
 */
export function useSheetTradeAlerts({ rows, ready, sheetId, title, venue, viewRef, onView }) {
  const [paused, setPausedState] = useState(false);
  const pausedRef = useRef(false);
  pausedRef.current = paused;
  const seenRef = useRef(null);
  const toastRef = useRef(null);
  const titleRef = useRef(title);
  titleRef.current = title;
  const venueRef = useRef(venue);
  venueRef.current = venue;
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
          venue={venueRef.current}
          trades={trades}
          onClose={() => toast.dismiss(id)}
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
