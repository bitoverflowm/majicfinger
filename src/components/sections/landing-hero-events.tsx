"use client";

import { useEffect, useRef } from "react";
import "./landing-hero-events.css";

/**
 * Illustrative atlas events. Not live incidents.
 *
 * Preview mode plays one fixed review sequence:
 * earthquake, storm, fire, political turmoil, drought, conflict.
 * Turn it on by opening the landing page with `?heroPreview=1`.
 * Example: http://127.0.0.1:3000/?heroPreview=1
 *
 * Without that flag, the same six scenes shuffle. A category or a side
 * never repeats back to back, including when the queue wraps.
 */

type SceneId = "quake" | "storm" | "fire" | "political" | "drought" | "conflict";
type Side = "left" | "right";

const SCENES: { id: SceneId; side: Side }[] = [
  { id: "quake", side: "left" },
  { id: "storm", side: "right" },
  { id: "fire", side: "left" },
  { id: "political", side: "right" },
  { id: "drought", side: "left" },
  { id: "conflict", side: "right" },
];

const PREVIEW_ORDER: SceneId[] = ["quake", "storm", "fire", "political", "drought", "conflict"];
const SCENE_MS = 5000;
const OVERLAP_MS = 800;
const FIRST_MOTION_MS = 40;

function previewRequested() {
  try {
    const value = new URLSearchParams(window.location.search).get("heroPreview");
    return value === "1" || value === "true";
  } catch {
    return false;
  }
}

function sideOf(id: SceneId): Side {
  return SCENES.find((scene) => scene.id === id)?.side || "left";
}

function shuffled<T>(items: T[]) {
  const pool = [...items];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool;
}

function buildQueue(previous: SceneId | null): SceneId[] {
  const left = shuffled(SCENES.filter((scene) => scene.side === "left").map((scene) => scene.id));
  const right = shuffled(SCENES.filter((scene) => scene.side === "right").map((scene) => scene.id));
  const previousSide = previous ? sideOf(previous) : null;
  const startLeft = previousSide ? previousSide !== "left" : Math.random() < 0.5;
  const order: SceneId[] = [];
  for (let i = 0; i < 3; i += 1) {
    if (startLeft) order.push(left[i], right[i]);
    else order.push(right[i], left[i]);
  }
  if (previous && order[0] === previous) {
    const swapWith = order.findIndex((id, index) => index > 0 && sideOf(id) === sideOf(order[0]));
    if (swapWith > 0) [order[0], order[swapWith]] = [order[swapWith], order[0]];
  }
  return order;
}

export function LandingHeroEvents() {
  const rootRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const stage = root.closest(".hero-plate-stage");
    const plate = root.closest(".hero-plate");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reduced.matches) {
      root.dataset.state = "static";
      return;
    }

    const preview = previewRequested();
    let order = preview
      ? [...PREVIEW_ORDER]
      : (() => {
          // The opening quake is already painted. The rest still alternates sides.
          const rights = shuffled(["storm", "political", "conflict"] as SceneId[]);
          const lefts = shuffled(["fire", "drought"] as SceneId[]);
          return ["quake", rights[0], lefts[0], rights[1], lefts[1], rights[2]] as SceneId[];
        })();
    let cursor = 0;
    root.dataset.mode = preview ? "preview" : "shuffle";

    let timers: number[] = [];
    let started = true;
    let paused = false;
    let liveId: SceneId | null = "quake";
    let traceId: SceneId | null = null;
    // The opening quake is already in the server HTML so motion starts with the paint.
    root.dataset.state = "live";

    const clearTimers = () => {
      timers.forEach((id) => window.clearTimeout(id));
      timers = [];
    };

    const sceneNode = (id: SceneId | null) => (id ? root.querySelector(`.hero-scene-${id}`) : null);

    const restartLive = (id: SceneId) => {
      const nodes = root.querySelectorAll(`.hero-scene-${id}`);
      nodes.forEach((node) => node.classList.remove("is-live", "is-trace"));
      // Restart the scene clock so the opening quake is not already finished.
      void root.getBoundingClientRect();
      nodes.forEach((node) => node.classList.add("is-live"));
    };

    const show = (id: SceneId, previous: SceneId | null) => {
      root.querySelectorAll(".hero-scene").forEach((node) => {
        node.classList.remove("is-live", "is-trace");
      });
      if (previous) {
        root.querySelectorAll(`.hero-scene-${previous}`).forEach((node) => {
          node.classList.add("is-live", "is-trace");
        });
      }
      root.querySelectorAll(`.hero-scene-${id}`).forEach((node) => node.classList.add("is-live"));
      liveId = id;
      traceId = previous;
      if (stage instanceof HTMLElement) stage.dataset.wing = sideOf(id);
      root.dataset.scene = id;
    };

    const advance = () => {
      if (paused) return;
      cursor += 1;
      if (cursor >= order.length) {
        const last = order[order.length - 1];
        if (!preview) {
          order = buildQueue(last);
          root.dataset.order = order.join(",");
        }
        cursor = 0;
      }
      const next = order[cursor];
      const previous = liveId;
      show(next, previous);
      timers.push(
        window.setTimeout(() => {
          if (traceId) {
            root.querySelectorAll(`.hero-scene-${traceId}`).forEach((node) => {
              node.classList.remove("is-live", "is-trace");
            });
            traceId = null;
          }
        }, OVERLAP_MS)
      );
      const dwell = preview && next === "conflict" ? 7000 : SCENE_MS;
      timers.push(window.setTimeout(advance, dwell));
    };

    const begin = () => {
      if (started || paused || document.hidden || reduced.matches) return;
      started = true;
      root.dataset.state = "live";
      timers.push(
        window.setTimeout(() => {
          show(order[0], null);
          timers.push(window.setTimeout(advance, SCENE_MS));
        }, FIRST_MOTION_MS)
      );
    };

    const pause = () => {
      paused = true;
      root.classList.add("is-paused");
      clearTimers();
    };

    const resume = () => {
      if (!paused) return;
      paused = false;
      root.classList.remove("is-paused");
      if (!started) {
        begin();
        return;
      }
      if (!liveId) {
        begin();
        return;
      }
      // Replay the current scene so a paused exit does not freeze mid-fade.
      show(liveId, null);
      restartLive(liveId);
      timers.push(window.setTimeout(advance, SCENE_MS));
    };

    const syncPlayback = () => {
      const box = root.getBoundingClientRect();
      const onScreen = box.bottom > -80 && box.top < window.innerHeight + 80;
      if (document.hidden || !onScreen || reduced.matches) pause();
      else resume();
    };

    const observer = new IntersectionObserver(() => syncPlayback(), { rootMargin: "80px" });
    observer.observe(root);
    document.addEventListener("visibilitychange", syncPlayback);

    const dither = plate?.querySelector("[data-slot='dither']");
    const ditherObserver = dither
      ? new MutationObserver(() => {
          if (dither.getAttribute("data-state") === "fallback") {
            plate?.classList.add("is-static-fallback");
            pause();
          }
        })
      : null;
    if (dither && ditherObserver) {
      ditherObserver.observe(dither, { attributes: true, attributeFilter: ["data-state"] });
      if (dither.getAttribute("data-state") === "fallback") plate?.classList.add("is-static-fallback");
    }

    syncPlayback();
    if (!paused && !document.hidden) {
      restartLive("quake");
      root.dataset.order = order.join(",");
      timers.push(window.setTimeout(advance, SCENE_MS));
    } else {
      started = false;
      root.dataset.order = order.join(",");
      begin();
    }
    const frame = 0;

    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      clearTimers();
      observer.disconnect();
      ditherObserver?.disconnect();
      document.removeEventListener("visibilitychange", syncPlayback);
    };
  }, []);

  return (
    <svg
      ref={rootRef}
      className="hero-events"
      viewBox="0 0 1440 720"
      aria-hidden="true"
      focusable="false"
      data-scene="quake"
      data-mode="preview"
    >
      <defs>
        <radialGradient id="hero-quake-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#d5d0ee" stopOpacity="0.7" />
          <stop offset="100%" stopColor="#9d96c4" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="hero-storm-lead" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#3f9aa8" stopOpacity="0" />
          <stop offset="38%" stopColor="#4eafb4" stopOpacity="0.28" />
          <stop offset="78%" stopColor="#7fd0d2" stopOpacity="0.78" />
          <stop offset="100%" stopColor="#c5f0ee" stopOpacity="0.92" />
        </linearGradient>
        <linearGradient id="hero-storm-mid" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#3d8f96" stopOpacity="0" />
          <stop offset="42%" stopColor="#5eb4b6" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#8fd4d4" stopOpacity="0.72" />
        </linearGradient>
        <linearGradient id="hero-storm-tail" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#3f9aa8" stopOpacity="0" />
          <stop offset="48%" stopColor="#4ea4aa" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#7ec8c8" stopOpacity="0.5" />
        </linearGradient>
        <radialGradient id="hero-fire-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#e0a15a" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#a85a32" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="hero-fire-plume" x1="0" y1="1" x2="0.3" y2="0">
          <stop offset="0%" stopColor="#c5cad6" stopOpacity="0.72" />
          <stop offset="100%" stopColor="#8d93a3" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="hero-drought-wash" cx="50%" cy="48%" r="58%">
          <stop className="drought-stop-a" offset="0%" stopColor="#c9a86e" stopOpacity="0.82" />
          <stop className="drought-stop-b" offset="62%" stopColor="#a88852" stopOpacity="0.58" />
          <stop offset="100%" stopColor="#8a6a3c" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="hero-conflict-wash" cx="46%" cy="48%" r="62%">
          <stop offset="0%" stopColor="#d44854" stopOpacity="0.58" />
          <stop offset="62%" stopColor="#c43340" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#b42834" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="hero-plume-wash" x1="0.5" y1="1" x2="0.62" y2="0">
          <stop offset="0%" stopColor="#fffaf3" stopOpacity="0.96" />
          <stop offset="34%" stopColor="#f6eadb" stopOpacity="0.86" />
          <stop offset="68%" stopColor="#e6d6c4" stopOpacity="0.48" />
          <stop offset="100%" stopColor="#d4c4b2" stopOpacity="0" />
        </linearGradient>
        <mask id="hero-land-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="1440" height="720">
          <image href="/landing/hero-land-mask.png" width="1440" height="720" />
        </mask>
        <filter id="hero-storm-soft" x="-20%" y="-40%" width="140%" height="180%">
          <feGaussianBlur stdDeviation="1.4" />
        </filter>
      </defs>

      <g className="hero-scene hero-scene-quake is-live">
        <g transform="translate(168 248)">
          <circle className="quake-pin" r="1.5" fill="#b9a0f5" />
          <circle className="quake-wave quake-wave-a" r="6" fill="none" stroke="#b49af5" strokeWidth="2.15" />
          <circle className="quake-wave quake-wave-b" r="6" fill="none" stroke="#9d86e4" strokeWidth="1.8" />
          <circle className="quake-coast" cx="2" cy="8" r="1.6" style={{ animationDelay: "0.32s" }} />
          <circle className="quake-coast" cx="-4" cy="-18" r="1.7" style={{ animationDelay: "0.78s" }} />
          <circle className="quake-coast" cx="10" cy="22" r="1.6" style={{ animationDelay: "1.05s" }} />
          <circle className="quake-coast" cx="-2" cy="28" r="1.5" style={{ animationDelay: "1.28s" }} />
          <circle className="quake-coast" cx="-8" cy="-36" r="1.5" style={{ animationDelay: "1.72s" }} />
          <circle className="quake-coast" cx="18" cy="34" r="1.5" style={{ animationDelay: "1.92s" }} />
        </g>
      </g>

      <g className="hero-scene hero-scene-storm">
        <g transform="translate(1124 372)">
          <g className="storm-drift" filter="url(#hero-storm-soft)">
            <path className="storm-band storm-lead" d="M6 18 C 48 6, 112 8, 168 16 C 178 18, 186 14, 192 12" fill="none" stroke="url(#hero-storm-lead)" strokeWidth="12" strokeLinecap="round" />
            <path className="storm-band storm-mid" d="M14 44 C 56 32, 118 36, 172 46 C 182 48, 188 44, 194 42" fill="none" stroke="url(#hero-storm-mid)" strokeWidth="10" strokeLinecap="round" />
            <path className="storm-band storm-tail" d="M22 72 C 64 62, 120 66, 168 74 C 178 76, 184 72, 190 70" fill="none" stroke="url(#hero-storm-tail)" strokeWidth="8" strokeLinecap="round" />
            <circle cx="2" cy="16" r="1.45" fill="#b7d7e4" opacity="0.7" />
            <circle cx="-8" cy="22" r="1.15" fill="#8eb7c9" opacity="0.5" />
            <circle cx="8" cy="28" r="1.05" fill="#9ec9d6" opacity="0.42" />
            <circle cx="6" cy="46" r="1.35" fill="#c5e0ea" opacity="0.62" />
            <circle cx="-4" cy="54" r="1.1" fill="#8eb7c9" opacity="0.46" />
            <circle cx="12" cy="58" r="0.95" fill="#9ec9d6" opacity="0.38" />
            <circle cx="10" cy="74" r="1.3" fill="#b7d7e4" opacity="0.58" />
            <circle cx="0" cy="82" r="1.05" fill="#8eb7c9" opacity="0.42" />
            <circle cx="18" cy="86" r="0.9" fill="#9ec9d6" opacity="0.34" />
            <circle cx="168" cy="16" r="1.15" fill="#e7f6fb" opacity="0.85" />
            <circle cx="172" cy="46" r="1.05" fill="#d5eef4" opacity="0.75" />
            <circle cx="166" cy="76" r="0.95" fill="#d5eef4" opacity="0.65" />
          </g>
        </g>
      </g>

      <g className="hero-scene hero-scene-fire">
        <g transform="translate(246 572)" shapeRendering="geometricPrecision">
          <g className="fire-core" fill="none" stroke="#3a200c" strokeWidth="1.15" strokeLinejoin="miter" strokeMiterlimit="4">
            <polygon points="6,22 38,-10 54,14 24,38 -4,30" fill="#f0b04e" />
            <polygon points="46,-4 92,-22 74,16 40,12" fill="#ffc56a" />
            <polygon points="82,0 128,-20 110,22 76,16" fill="#e09438" />
            <polygon points="-10,40 28,24 16,72 -16,56" fill="#d88830" />
            <polygon points="34,44 78,24 90,56 52,78 24,60" fill="#f2b656" />
            <polygon points="86,34 124,16 134,46 100,62" fill="#e8a044" />
          </g>
          <polygon className="fire-edge" points="112,6 146,-12 134,16 106,22" fill="#c44722" stroke="#7a2e14" strokeWidth="1" />
          <g className="fire-plume">
            <path
              d="M10 10 C -2 -10, -4 -28, 8 -44 C 0 -58, 12 -72, 28 -76 C 22 -88, 44 -96, 62 -86 C 78 -94, 98 -80, 94 -66 C 110 -56, 116 -36, 104 -22 C 114 -8, 98 10, 76 12 C 50 16, 24 14, 10 10 Z"
              fill="#101012"
              opacity="0.72"
              transform="translate(2 3)"
            />
            <path
              d="M10 10 C -2 -10, -4 -28, 8 -44 C 0 -58, 12 -72, 28 -76 C 22 -88, 44 -96, 62 -86 C 78 -94, 98 -80, 94 -66 C 110 -56, 116 -36, 104 -22 C 114 -8, 98 10, 76 12 C 50 16, 24 14, 10 10 Z"
              fill="url(#hero-plume-wash)"
            />
          </g>
          <circle className="fire-grain" cx="44" cy="-82" r="2.15" fill="#fff6ea" />
          <circle className="fire-grain" cx="68" cy="-88" r="1.75" fill="#f3e6d4" />
          <circle className="fire-grain" cx="30" cy="-90" r="1.5" fill="#e8d8c4" />
          <circle className="fire-grain" cx="54" cy="-96" r="1.35" fill="#dcccb8" />
          <circle className="fire-grain" cx="78" cy="-92" r="1.15" fill="#d0c0ac" />
          <circle className="fire-grain" cx="40" cy="-100" r="1.05" fill="#c4b4a0" />
        </g>
      </g>

      <g className="hero-scene hero-scene-political">
        <g transform="translate(1148 168)">
          <path className="political-contour" d="M6 52 L 16 34 L 28 40 L 36 22" fill="none" stroke="#c9a0d6" strokeWidth="1.1" strokeLinecap="square" />
          <path className="political-contour" d="M48 14 L 62 20 L 74 12 L 86 28" fill="none" stroke="#c9a0d6" strokeWidth="1.1" strokeLinecap="square" />
          <path className="political-contour" d="M82 40 L 70 54 L 54 48 L 40 58" fill="none" stroke="#c9a0d6" strokeWidth="1.05" strokeLinecap="square" />
          <circle className="political-node political-a" cx="20" cy="42" r="2.5" fill="#b56fc4" />
          <circle className="political-node political-b" cx="50" cy="24" r="2.5" fill="#a85bb8" />
          <circle className="political-node political-c" cx="74" cy="46" r="2.5" fill="#b56fc4" />
        </g>
      </g>

      <g className="hero-scene hero-scene-drought hero-scene-drought-wide" mask="url(#hero-land-mask)" transform="translate(0 28)">
        <ellipse className="drought-wash" cx="358" cy="494" rx="74" ry="42" fill="url(#hero-drought-wash)" />
        <ellipse className="drought-wash" cx="416" cy="506" rx="66" ry="40" fill="url(#hero-drought-wash)" />
        <ellipse className="drought-wash" cx="384" cy="524" rx="60" ry="36" fill="url(#hero-drought-wash)" />
        <path className="drought-line" d="M330 482 C 348 474, 366 476, 382 484" />
        <path className="drought-line" d="M398 476 C 416 470, 436 474, 450 484" />
        <path className="drought-line" d="M324 498 C 344 490, 364 492, 380 500" />
        <path className="drought-line" d="M394 496 C 414 488, 434 492, 450 502" />
        <path className="drought-line" d="M336 516 C 354 508, 374 510, 390 518" />
        <path className="drought-line" d="M404 514 C 422 508, 440 512, 454 520" />
        <path className="drought-line" d="M342 532 C 358 526, 376 528, 390 536" />
        <path className="drought-line" d="M328 508 C 342 502, 356 504, 366 512" />
        <path className="drought-line" d="M398 528 C 414 522, 430 526, 442 534" />
      </g>

      <g className="hero-scene hero-scene-conflict">
        <g transform="translate(1104 292)">
          <path
            className="conflict-tint"
            d="M6 30 C 8 12, 22 2, 38 10 C 50 0, 66 6, 76 14 C 92 6, 106 18, 102 32 C 112 44, 100 60, 84 58 C 70 68, 52 62, 40 58 C 24 66, 10 56, 8 44 C 0 40, 0 34, 6 30 Z"
            fill="url(#hero-conflict-wash)"
          />
        </g>
      </g>
    </svg>
  );
}
