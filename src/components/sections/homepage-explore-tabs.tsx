"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";

import type { WarRoomNavigateRequest } from "@/components/warRoom/WarRoomView";
import { useWarRoomResearchDemo } from "@/components/warRoom/useWarRoomResearchDemo";
import { armRelatedConnectSeed } from "@/lib/relatedMarkets/pendingRelatedConnectSeed";
import { relatedMarketToConnectPick } from "@/lib/relatedMarkets/relatedMarketToConnectPick";
import { DashboardDemoSectionLazy } from "@/components/sections/dashboard-demo-section-lazy";
import {
  KalshiPolymarketCompareDemo,
  type KalshiCompareSeed,
} from "@/components/socialSignals/KalshiPolymarketCompareDemo";
import { SocialSignalsDemo, type SocialRelatedMarket } from "@/components/socialSignals/SocialSignalsDemo";
import { useLandingExploreScrollHandoff } from "@/hooks/useLandingExploreScrollHandoff";
import { retryImport } from "@/lib/retryImport";
import { RainbowButtonOilSlick } from "@/components/magicui/rainbow-button-oil-slick";
import { cn } from "@/lib/utils";
import {
  WAR_ROOM_MARKET_PICK_EVENT,
  WAR_ROOM_NEWS_PICK_EVENT,
} from "@/lib/warRoom/pickMarket";

const TABS = [
  { id: "war-room", label: "War Room" },
  { id: "past", label: "Historical" },
  { id: "present", label: "The Present" },
  { id: "markets", label: "Markets" },
  { id: "holders", label: "Holders" },
  { id: "kalshi-polymarket", label: "Kalshi vs Polymarket" },
  { id: "social-signals", label: "Social Signals" },
] as const;

type TabId = (typeof TABS)[number]["id"];

/**
 * After a Social Signals tab switch, animate the page so the demo section top
 * sits at the top of the screen. The Signals feed is taller than the next demo,
 * and leaving the old scroll position makes that shorter view look fully scrolled.
 */
function scrollDemoTopToScreen() {
  if (typeof window === "undefined") return;
  const demo = document.getElementById("demo");
  if (!demo) return;

  const headerOffset = () => {
    const header = document.querySelector("header");
    if (!(header instanceof HTMLElement)) return 0;
    const style = window.getComputedStyle(header);
    if (style.position !== "sticky" && style.position !== "fixed") return 0;
    return Math.round(header.getBoundingClientRect().height);
  };
  const targetTop = () =>
    Math.max(0, Math.round(window.scrollY + demo.getBoundingClientRect().top - headerOffset()));
  let cancelled = false;
  const cancel = () => {
    cancelled = true;
  };
  window.addEventListener("wheel", cancel, { passive: true, once: true });
  window.addEventListener("touchstart", cancel, { passive: true, once: true });

  const align = () => {
    if (cancelled) return;
    const top = targetTop();
    const demoTop = demo.getBoundingClientRect().top;
    if (Math.abs(demoTop - headerOffset()) <= 1 && Math.abs(window.scrollY - top) <= 1) return;
    window.scrollTo({ top, behavior: "smooth" });
  };

  align();
  window.requestAnimationFrame(() => window.requestAnimationFrame(align));
  const settle = window.setTimeout(align, 450);
  window.setTimeout(() => {
    window.clearTimeout(settle);
    align();
    window.removeEventListener("wheel", cancel);
    window.removeEventListener("touchstart", cancel);
  }, 1400);
}

/** Floor for every explore stage (War Room stays fixed at this size). */
const DEMO_STAGE_FLOOR =
  "min-h-[max(32rem,min(88svh,58rem))] w-screen max-w-[100vw] relative left-1/2 -translate-x-1/2";

/** War Room globe needs a fixed viewport + clipped overflow. */
const WAR_ROOM_STAGE_CLASS = cn(DEMO_STAGE_FLOOR, "h-[min(88svh,58rem)] overflow-hidden bg-black");

/**
 * Historical / Present / Markets / Holders — floor matches the old mockup height, then the
 * outer stage grows with WorkspaceCanvas content so sheets/charts are not clipped in a short frame.
 */
const TERMINAL_DEMO_STAGE_CLASS = cn(
  DEMO_STAGE_FLOOR,
  "h-auto overflow-visible bg-[#f5f5f5] dark:bg-[#161616]",
);

/** Section fills the stage floor, then grows with canvas content. */
const BARE_DEMO_SECTION_CLASS = "relative z-30 m-0 min-h-[max(32rem,min(88svh,58rem))] h-auto w-full p-0";

/** Anchor for Learn More / #demo — keeps explore tabs in view (not a lower-page mockup). */
const WAR_ROOM_STAGE_ATTR = { "data-war-room-demo": true } as const;

const WarRoomViewLazy = dynamic(
  () =>
    retryImport(() => import("@/components/warRoom/WarRoomView")).then((m) => ({
      default: m.WarRoomView,
    })),
  {
    ssr: false,
    loading: () => <WarRoomPoster />,
  },
);

function WarRoomPoster() {
  return (
    <div
      className="absolute inset-0 flex items-center justify-center bg-[radial-gradient(ellipse_at_center,#0b1a2e_0%,#000_70%)]"
      aria-hidden
    >
      <div className="h-[min(52vh,28rem)] w-[min(52vh,28rem)] rounded-full bg-[radial-gradient(circle_at_35%_30%,#1e3a5f_0%,#0a1524_45%,#000_75%)] opacity-90 shadow-[inset_0_0_80px_rgba(0,0,0,0.65)]" />
      <span className="sr-only">Loading War Room</span>
    </div>
  );
}

/**
 * Homepage explore tabs.
 *
 * Research Holders / Research Market stay inside this demo: they select the
 * Holders or Markets top tab and expand that terminal with the selected market.
 *
 * War Room mounts lazily (idle / near-viewport) so landing first paint is not
 * blocked by MapLibre + the full desk client graph. Desk data itself is unchanged.
 */
export function HomepageExploreTabs({ fixture = false }: { fixture?: boolean }) {
  const [tab, setTab] = useState<TabId>("war-room");
  const [market, setMarket] = useState("");
  const [pickNonce, setPickNonce] = useState(0);
  const [mountWarRoom, setMountWarRoom] = useState(false);
  const [compareSeed, setCompareSeed] = useState<KalshiCompareSeed | null>(null);
  const [presentExploreKey, setPresentExploreKey] = useState(0);
  const stageRef = useRef<HTMLDivElement>(null);
  const previousTabRef = useRef<TabId>(tab);
  useLandingExploreScrollHandoff(stageRef);

  useEffect(() => {
    const previous = previousTabRef.current;
    previousTabRef.current = tab;
    if (previous === "social-signals" && tab !== "social-signals") scrollDemoTopToScreen();
  }, [tab]);
  const {
    marketSubject,
    holdersSubject,
    marketsStart,
    holdersStart,
    openMarketsTab,
    openHoldersTab,
    applyResearchNavigate,
  } = useWarRoomResearchDemo();

  useEffect(() => {
    const onMarketPick = (event: Event) => {
      const id = String((event as CustomEvent<{ marketId?: string }>).detail?.marketId || "").trim();
      if (!id) return;
      setTab("war-room");
      setMarket(id);
      setPickNonce((n) => n + 1);
      setMountWarRoom(true);
    };
    const onNewsPick = () => {
      setTab("war-room");
      setPickNonce((n) => n + 1);
      setMountWarRoom(true);
    };
    window.addEventListener(WAR_ROOM_MARKET_PICK_EVENT, onMarketPick as EventListener);
    window.addEventListener(WAR_ROOM_NEWS_PICK_EVENT, onNewsPick as EventListener);
    return () => {
      window.removeEventListener(WAR_ROOM_MARKET_PICK_EVENT, onMarketPick as EventListener);
      window.removeEventListener(WAR_ROOM_NEWS_PICK_EVENT, onNewsPick as EventListener);
    };
  }, []);

  useEffect(() => {
    if (mountWarRoom) return;
    const el = stageRef.current;
    let idleId = 0;
    let timer = 0;
    const arm = () => setMountWarRoom(true);

    let io: IntersectionObserver | null = null;
    if (el && typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) arm();
        },
        { rootMargin: "240px 0px", threshold: 0.01 },
      );
      io.observe(el);
    }

    const ric = typeof window !== "undefined" ? window.requestIdleCallback : null;
    if (typeof ric === "function") {
      idleId = ric.call(window, arm, { timeout: 1800 });
    } else {
      timer = window.setTimeout(arm, 900);
    }

    return () => {
      io?.disconnect();
      if (idleId && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleId);
      }
      if (timer) window.clearTimeout(timer);
    };
  }, [mountWarRoom]);

  const onNavigate = useCallback(
    (request: WarRoomNavigateRequest) => {
      if (request.type === "war-room-market" && request.marketId) {
        setMarket(request.marketId);
      }
      const next = applyResearchNavigate(request);
      if (next) setTab(next);
    },
    [applyResearchNavigate],
  );

  const onMarketChange = useCallback((id: string | null) => {
    setMarket(id || "");
  }, []);

  const onOpenRelatedMarket = useCallback(
    (market: SocialRelatedMarket) => {
      if (market.venue === "polymarket" && market.conditionId) {
        const next = applyResearchNavigate({
          type: "markets",
          marketId: `polymarket:${market.conditionId}`,
          title: market.question,
          slug: market.slug,
          venue: "polymarket",
          conditionId: market.conditionId,
        });
        if (next) setTab(next);
        return;
      }
      const ticker = String(market.ticker || "").trim();
      if (market.venue === "kalshi" && ticker) {
        void relatedMarketToConnectPick(market).then((seed) => {
          if (!seed?.pick) return;
          armRelatedConnectSeed({
            integrationId: seed.integrationId,
            pick: seed.pick,
            relatedFlow: false,
            placeDashboard: true,
          });
          setPresentExploreKey((n) => n + 1);
          setTab("present");
        });
      }
    },
    [applyResearchNavigate],
  );

  const onSelectExploreTab = useCallback(
    (id: TabId) => {
      if (id === "war-room") setMountWarRoom(true);
      if (id === "markets") {
        openMarketsTab(marketSubject);
        setTab("markets");
        return;
      }
      if (id === "holders") {
        openHoldersTab(holdersSubject);
        setTab("holders");
        return;
      }
      if (id === "kalshi-polymarket") setCompareSeed(null);
      setTab(id);
    },
    [holdersSubject, marketSubject, openHoldersTab, openMarketsTab],
  );

  const onResearchHolder = useCallback(
    (market: SocialRelatedMarket) => {
      if (market.venue !== "polymarket" || !market.conditionId) return;
      const next = applyResearchNavigate({
        type: "holders",
        marketId: `polymarket:${market.conditionId}`,
        title: market.question,
        slug: market.slug,
        venue: "polymarket",
        conditionId: market.conditionId,
      });
      if (next) setTab(next);
    },
    [applyResearchNavigate],
  );

  const onCompareKalshi = useCallback((market: SocialRelatedMarket) => {
    if (market.venue === "polymarket") {
      const conditionId = String(market.conditionId || "").trim();
      if (!conditionId) return;
      setCompareSeed({
        venue: "polymarket",
        conditionId,
        slug: market.slug || undefined,
        ticker: market.slug || conditionId,
        title: market.question,
        eventTitle: market.eventTitle,
        lastPriceDollars: market.yesPrice ?? null,
        volume24h: market.volume ?? null,
        closeTime: market.closeAt || null,
        imageUrl: market.imageUrl || undefined,
      });
      setTab("kalshi-polymarket");
      return;
    }
    const ticker = String(market.ticker || "").trim();
    if (market.venue !== "kalshi" || !ticker) return;
    setCompareSeed({
      venue: "kalshi",
      ticker,
      title: market.question,
      eventTitle: market.eventTitle,
      seriesTicker: market.seriesTicker || undefined,
      lastPriceDollars: market.yesPrice ?? null,
      volume24h: market.volume ?? null,
      closeTime: market.closeAt || null,
      imageUrl: market.imageUrl || undefined,
    });
    setTab("kalshi-polymarket");
  }, []);

  const showPast = tab === "past";
  const showPresent = tab === "present";
  const showMarkets = tab === "markets" && marketsStart;
  const showHolders = tab === "holders" && holdersStart;
  const showSocialSignals = tab === "social-signals";
  const showCompare = tab === "kalshi-polymarket";
  const holdersKey =
    holdersSubject?.kind === "market"
      ? holdersSubject.conditionId
      : holdersSubject?.kind === "trader"
        ? holdersSubject.address
        : "browse";

  return (
    <section id="demo" className="w-full pb-16">
      <div className="relative left-1/2 w-screen max-w-[100vw] -translate-x-1/2 bg-background px-3 pt-7 pb-1.5 sm:px-4 sm:pt-8 sm:pb-2">
        {/*
          Mobile: swipeable explore pills only (hero already has See plans).
          Desktop (lg+): every tab stays on one line, and Get full access sits at the right margin.
        */}
        <div
          role="tablist"
          aria-label="Explore Lychee"
          className={cn(
            "flex w-full min-w-0 items-center gap-2",
            "flex-nowrap overflow-x-auto overscroll-x-contain pb-0.5",
            "[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
            "lg:overflow-visible lg:pb-0",
          )}
        >
          {TABS.map((item) => {
            const selected = tab === item.id;
            const badge =
              item.id === "war-room"
                ? "Alpha"
                : item.id === "kalshi-polymarket" || item.id === "social-signals"
                  ? "New"
                  : null;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls="demo"
                onClick={() => onSelectExploreTab(item.id)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-medium transition",
                  selected
                    ? "bg-foreground text-background"
                    : "bg-muted text-muted-foreground hover:text-foreground",
                )}
              >
                {item.label}
                {badge ? (
                  <span
                    className={cn(
                      "inline-flex h-[18px] items-center rounded-full px-1.5 text-[10px] font-semibold uppercase leading-none tracking-[0.08em]",
                      badge === "New"
                        ? "bg-[oklch(59.1%_0.293_322.896)] text-white"
                        : selected
                          ? "border border-background/30 text-background/85"
                          : "border border-foreground/25 text-foreground/70",
                    )}
                    aria-label={badge}
                    data-explore-tab-badge={badge === "New" ? "new" : badge.toLowerCase()}
                  >
                    {badge}
                  </span>
                ) : null}
              </button>
            );
          })}
          <RainbowButtonOilSlick href="/#pricing" className="ml-auto hidden lg:inline-flex">
            Get full access
          </RainbowButtonOilSlick>
        </div>
      </div>

      {/* Tight gap under the pills — match details.so-style proximity to the demo. */}
      <div className="mt-1.5 lg:mt-4" ref={stageRef}>
        {tab === "war-room" ? (
          <div className={WAR_ROOM_STAGE_CLASS} data-landing-explore="" {...WAR_ROOM_STAGE_ATTR}>
            {mountWarRoom ? (
              <WarRoomViewLazy
                fixture={fixture}
                embedded
                market={market}
                pickNonce={pickNonce}
                onMarketChange={onMarketChange}
                className="absolute inset-0"
                onNavigate={onNavigate}
              />
            ) : (
              <WarRoomPoster />
            )}
          </div>
        ) : null}

        {showPast ? (
          <div className={TERMINAL_DEMO_STAGE_CLASS} data-landing-explore="">
            <DashboardDemoSectionLazy
              key="terminal-demo-past"
              force
              bare
              sectionId="explore-demo"
              className={BARE_DEMO_SECTION_CLASS}
              landingDemoSurface="historical"
            />
          </div>
        ) : null}

        {showPresent ? (
          <div className={TERMINAL_DEMO_STAGE_CLASS} data-landing-explore="">
            <DashboardDemoSectionLazy
              key={`terminal-demo-present-${presentExploreKey}`}
              force
              bare
              sectionId="explore-demo"
              className={BARE_DEMO_SECTION_CLASS}
              landingDemoSurface="present"
            />
          </div>
        ) : null}

        {showMarkets ? (
          <div className={TERMINAL_DEMO_STAGE_CLASS} data-landing-explore="">
            <DashboardDemoSectionLazy
              key={`markets-${marketSubject?.conditionId || "explore"}`}
              force
              bare
              sectionId="explore-demo"
              className={BARE_DEMO_SECTION_CLASS}
              landingDemoSurface="markets"
              workspaceStartTabs={marketsStart.workspaceStartTabs}
              activeWorkspaceStartTabId={marketsStart.activeWorkspaceStartTabId}
            />
          </div>
        ) : null}

        {showHolders ? (
          <div className={TERMINAL_DEMO_STAGE_CLASS} data-landing-explore="">
            <DashboardDemoSectionLazy
              key={`holders-${holdersKey}`}
              force
              bare
              sectionId="explore-demo"
              className={BARE_DEMO_SECTION_CLASS}
              landingDemoSurface="holders"
              workspaceStartTabs={holdersStart.workspaceStartTabs}
              activeWorkspaceStartTabId={holdersStart.activeWorkspaceStartTabId}
            />
          </div>
        ) : null}

        {showCompare ? (
          <div className={TERMINAL_DEMO_STAGE_CLASS} data-landing-explore="">
            <KalshiPolymarketCompareDemo seed={compareSeed} />
          </div>
        ) : null}

        {showSocialSignals ? (
          <div className={TERMINAL_DEMO_STAGE_CLASS} data-landing-explore="">
            <SocialSignalsDemo
              className="min-h-[max(32rem,min(88svh,58rem))]"
              onOpenRelatedMarket={onOpenRelatedMarket}
              onResearchHolder={onResearchHolder}
              onCompareKalshi={onCompareKalshi}
            />
          </div>
        ) : null}
      </div>
    </section>
  );
}
