"use client";

import { useEffect, useRef, useState } from "react";

const EVENTS = ["weather", "quake", "fire", "flight", "activity", "conflict"] as const;
type HeroEvent = (typeof EVENTS)[number];

function shuffled(exclude?: HeroEvent | null) {
  const next = [...EVENTS];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  if (exclude && next[0] === exclude && next.length > 1) {
    [next[0], next[1]] = [next[1], next[0]];
  }
  return next;
}

function dwellMs() {
  return 5000 + Math.floor(Math.random() * 2001);
}

export function LandingHeroGlobeEvents() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const activeRef = useRef<HeroEvent | null>(null);
  const bagRef = useRef<HeroEvent[]>([]);
  const indexRef = useRef(0);
  const [live, setLive] = useState(false);
  const [paused, setPaused] = useState(false);
  const [active, setActive] = useState<HeroEvent | null>(null);
  const [outgoing, setOutgoing] = useState<HeroEvent | null>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let idleId = 0;
    let timeoutId = 0;
    let raf2 = 0;
    const start = () => setLive(true);
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        const idle = window.requestIdleCallback;
        if (idle) idleId = idle(start, { timeout: 900 });
        else timeoutId = window.setTimeout(start, 320);
      });
    });

    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
      if (idleId && window.cancelIdleCallback) window.cancelIdleCallback(idleId);
      window.clearTimeout(timeoutId);
    };
  }, []);

  useEffect(() => {
    if (!live) return;
    const root = rootRef.current;
    if (!root) return;

    const hero = root.closest("#hero") ?? root;
    const syncPause = (offscreen: boolean) => {
      setPaused(offscreen || document.hidden);
    };

    const observer = new IntersectionObserver(
      ([entry]) => syncPause(!entry?.isIntersecting),
      { threshold: 0.05 },
    );
    observer.observe(hero);

    const onVisibility = () => {
      const box = hero.getBoundingClientRect();
      const offscreen = box.bottom < 24 || box.top > window.innerHeight - 24;
      syncPause(offscreen);
    };
    document.addEventListener("visibilitychange", onVisibility);
    onVisibility();

    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [live]);

  useEffect(() => {
    if (!live || paused) return;

    let timer = 0;
    let fade = 0;

    const nextEvent = () => {
      if (indexRef.current >= bagRef.current.length) {
        bagRef.current = shuffled(activeRef.current);
        indexRef.current = 0;
      }
      const event = bagRef.current[indexRef.current] ?? "weather";
      indexRef.current += 1;
      return event;
    };

    const show = (event: HeroEvent) => {
      const previous = activeRef.current;
      activeRef.current = event;
      setOutgoing(previous && previous !== event ? previous : null);
      setActive(event);
      window.clearTimeout(fade);
      fade = window.setTimeout(() => setOutgoing(null), 1100);
    };

    const tick = () => {
      show(nextEvent());
      timer = window.setTimeout(tick, dwellMs());
    };

    if (!activeRef.current) tick();
    else timer = window.setTimeout(tick, dwellMs());

    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(fade);
    };
  }, [live, paused]);

  const phase = (event: HeroEvent) => {
    if (event === active) return "is-active";
    if (event === outgoing) return "is-outgoing";
    return "";
  };

  return (
    <div
      ref={rootRef}
      className={`hero-globe-events${live ? " is-live" : ""}${paused ? " is-paused" : ""}`}
      data-mobile-event={active ?? undefined}
      aria-hidden="true"
    >
      <div className={`hero-globe-event hero-globe-weather ${phase("weather")}`}>
        <svg viewBox="0 0 220 120" width="100%" height="100%">
          <path d="M10 82 C 62 22, 128 18, 208 58" />
        </svg>
      </div>

      <div className={`hero-globe-event hero-globe-quake ${phase("quake")}`}>
        <span />
        <span />
      </div>

      <div className={`hero-globe-event hero-globe-fire ${phase("fire")}`}>
        <i style={{ left: 6, top: 16, animationDelay: "0s" }} />
        <i style={{ left: 16, top: 8, animationDelay: "0.28s" }} />
        <i style={{ left: 26, top: 18, animationDelay: "0.5s" }} />
        <i style={{ left: 14, top: 26, animationDelay: "0.72s" }} />
        <i style={{ left: 34, top: 12, animationDelay: "0.94s" }} />
      </div>

      <div className={`hero-globe-event hero-globe-flight ${phase("flight")}`}>
        <svg viewBox="0 0 240 110" width="100%" height="100%">
          <path d="M8 78 C 70 16, 156 16, 228 64" />
          <circle className="hero-globe-flight-dot" r="3.2" />
        </svg>
      </div>

      <div className={`hero-globe-event hero-globe-activity ${phase("activity")}`}>
        <i style={{ left: 6, top: 20, animationDelay: "0s" }} />
        <i style={{ left: 20, top: 10, animationDelay: "0.24s" }} />
        <i style={{ left: 34, top: 22, animationDelay: "0.48s" }} />
        <i style={{ left: 16, top: 34, animationDelay: "0.72s" }} />
        <i style={{ left: 46, top: 14, animationDelay: "0.96s" }} />
        <i style={{ left: 32, top: 38, animationDelay: "1.2s" }} />
      </div>

      <div className={`hero-globe-event hero-globe-conflict ${phase("conflict")}`} />
    </div>
  );
}
