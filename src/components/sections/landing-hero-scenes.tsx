"use client";

import { useEffect, useRef, useState } from "react";
import { HERO_EVENTS, pointInRect, projectOnWorld, type HeroEvent } from "./landing-hero-field";
import { CaliforniaWildfireArt, RotterdamHarborArt } from "./landing-hero-scene-art";
import "./landing-hero-scenes.css";

const SCENE_MS = 4100;

/**
 * One illustrative scene at a time. Pins, captions, and miniatures share
 * the projected event point. The atlas and the hero copy stay still.
 */
export function LandingHeroScenes() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const root = rootRef.current;
    const plate = root?.closest(".hero-plate") as HTMLElement | null;
    if (!root || !plate) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const narrow = window.matchMedia("(max-width: 767px)");
    if (reduced.matches || narrow.matches) return;

    let index = 0;
    let started = performance.now();
    let raf = 0;
    let visible = true;
    let pausedAt = 0;

    const place = () => {
      const plateBox = plate.getBoundingClientRect();
      const copy = document.querySelector("#hero h1")?.getBoundingClientRect();
      for (const event of HERO_EVENTS) {
        const node = root.querySelector<HTMLElement>(`[data-event="${event.id}"]`);
        const world = plate.querySelector<HTMLElement>(`.hero-wing-world[data-wing="${event.side}"]`);
        const wing = plate.querySelector<HTMLElement>(`.hero-wing[data-wing="${event.side}"]`);
        if (!node || !world || !wing) continue;
        const point = projectOnWorld(world.getBoundingClientRect(), event.coordinates.lon, event.coordinates.lat);
        const wingBox = wing.getBoundingClientRect();
        const onMap = pointInRect(point.x, point.y, wingBox, 2);
        node.hidden = !onMap;
        if (!onMap) continue;
        const pinX = point.x - plateBox.left;
        const pinY = point.y - plateBox.top;
        node.style.setProperty("--pin-x", `${pinX}px`);
        node.style.setProperty("--pin-y", `${pinY}px`);
        const sceneW = 220;
        const sceneH = 150;
        let sceneX = event.side === "left" ? pinX - sceneW - 18 : pinX + 18;
        let sceneY = pinY + 16;
        const copyLeft = (copy?.left ?? plateBox.left + plateBox.width * 0.32) - plateBox.left;
        const copyRight = (copy?.right ?? plateBox.left + plateBox.width * 0.68) - plateBox.left;
        if (event.side === "left") sceneX = Math.min(sceneX, copyLeft - sceneW - 12);
        else sceneX = Math.max(sceneX, copyRight + 12);
        sceneX = Math.max(18, Math.min(sceneX, plateBox.width - sceneW - 18));
        sceneY = Math.max(8, Math.min(sceneY, plateBox.height - sceneH - 36));
        node.style.setProperty("--scene-x", `${sceneX}px`);
        node.style.setProperty("--scene-y", `${sceneY}px`);
        const line = node.querySelector<SVGLineElement>(".hero-leader-line");
        if (line) {
          line.setAttribute("x1", String(pinX));
          line.setAttribute("y1", String(pinY));
          line.setAttribute("x2", String(sceneX + sceneW / 2));
          line.setAttribute("y2", String(sceneY + 8));
        }
      }
    };

    const paint = (now: number) => {
      const event = HERO_EVENTS[index];
      const elapsed = now - started;
      const phase =
        elapsed < 400 ? "pin" : elapsed < 1100 ? "resolve" : elapsed < 3100 ? "hold" : "fade";
      root.dataset.scene = event.id;
      root.dataset.phase = phase;
      root.dataset.elapsed = String(Math.round(elapsed));
      if (elapsed >= SCENE_MS) {
        index = (index + 1) % HERO_EVENTS.length;
        started = now;
      }
    };

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (!visible || document.hidden) return;
      paint(now);
    };

    const sync = () => {
      const run = visible && !document.hidden && !reduced.matches && !narrow.matches;
      root.dataset.paused = run ? "0" : "1";
      if (!run && !pausedAt) pausedAt = performance.now();
      if (run && pausedAt) {
        started += performance.now() - pausedAt;
        pausedAt = 0;
      }
      if (run && !raf) raf = requestAnimationFrame(tick);
      if (!run && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(plate);
    place();
    paint(performance.now());
    sync();
    const resize = new ResizeObserver(place);
    resize.observe(plate);
    window.addEventListener("resize", place);
    document.addEventListener("visibilitychange", sync);
    reduced.addEventListener("change", sync);
    narrow.addEventListener("change", sync);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      resize.disconnect();
      window.removeEventListener("resize", place);
      document.removeEventListener("visibilitychange", sync);
      reduced.removeEventListener("change", sync);
      narrow.removeEventListener("change", sync);
    };
  }, [ready]);

  if (!ready) return null;

  return (
    <div ref={rootRef} className="hero-scenes" data-scene={HERO_EVENTS[0].id} data-phase="pin" data-paused="0">
      {HERO_EVENTS.map((event) => (
        <SceneNode key={event.id} event={event} />
      ))}
    </div>
  );
}

function SceneNode({ event }: { event: HeroEvent }) {
  return (
    <div className="hero-scene" data-event={event.id} data-side={event.side} style={{ ["--scene-accent" as string]: event.accent }}>
      <svg className="hero-leader" aria-hidden="true">
        <line className="hero-leader-line" />
      </svg>
      <div className="hero-pin">
        <i className="hero-pin-core" />
        <i className="hero-pin-ring" />
        <i className="hero-pin-ring hero-pin-ring-b" />
      </div>
      <div className="hero-miniature">
        {event.sceneId === "wildfire" ? <CaliforniaWildfireArt /> : <RotterdamHarborArt />}
      </div>
      <div className="hero-caption">
        <span className="hero-caption-kicker">Illustrative signal</span>
        <span className="hero-caption-title">
          {event.placeName} · {event.title}
        </span>
      </div>
    </div>
  );
}
