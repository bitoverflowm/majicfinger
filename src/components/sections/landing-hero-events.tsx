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
    root.dataset.order = order.join(",");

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
      timers.push(window.setTimeout(advance, SCENE_MS));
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
      timers.push(window.setTimeout(advance, SCENE_MS));
    } else {
      started = false;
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
          <stop offset="0%" stopColor="#8eb7c9" stopOpacity="0" />
          <stop offset="38%" stopColor="#c5e4ee" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#7eaea8" stopOpacity="0.15" />
        </linearGradient>
        <linearGradient id="hero-storm-tail" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#7eaea8" stopOpacity="0" />
          <stop offset="50%" stopColor="#b7d7e4" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#7eaea8" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="hero-fire-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#e0a15a" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#a85a32" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="hero-fire-plume" x1="0" y1="1" x2="0.3" y2="0">
          <stop offset="0%" stopColor="#c5cad6" stopOpacity="0.72" />
          <stop offset="100%" stopColor="#8d93a3" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="hero-drought-wash" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#c4a46a" stopOpacity="0.78" />
          <stop offset="70%" stopColor="#a7844e" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#c4a46a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="hero-conflict-wash" cx="46%" cy="48%" r="58%">
          <stop offset="0%" stopColor="#e63946" stopOpacity="0.42" />
          <stop offset="72%" stopColor="#e63946" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#e63946" stopOpacity="0" />
        </radialGradient>
        <mask id="hero-land-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="1440" height="720">
          <image href="/landing/hero-land-mask.png" width="1440" height="720" />
        </mask>
      </defs>

      <g className="hero-scene hero-scene-quake is-live" transform="translate(158 242)">
        <circle className="quake-glow" r="16" fill="url(#hero-quake-glow)" />
        <circle className="quake-pin" r="2.4" fill="#e4e0f4" />
        <circle className="quake-wave quake-wave-a" r="6" fill="none" stroke="#d5d0ee" strokeWidth="1.5" />
        <circle className="quake-wave quake-wave-b" r="6" fill="none" stroke="#b7b1d4" strokeWidth="1" />
        <circle className="quake-coast" cx="-2" cy="-34" r="2.3" style={{ animationDelay: "0.7s" }} />
        <circle className="quake-coast" cx="-7" cy="-50" r="2.1" style={{ animationDelay: "1.05s" }} />
        <circle className="quake-coast" cx="-2" cy="-10" r="2.3" style={{ animationDelay: "0.28s" }} />
        <circle className="quake-coast" cx="1" cy="14" r="2.3" style={{ animationDelay: "0.34s" }} />
        <circle className="quake-coast" cx="17" cy="22" r="2.1" style={{ animationDelay: "0.62s" }} />
        <circle className="quake-coast" cx="25" cy="30" r="2.1" style={{ animationDelay: "0.86s" }} />
      </g>

      <g className="hero-scene hero-scene-storm" transform="translate(1136 398)">
        <g className="storm-drift">
          <path className="storm-band storm-lead" d="M4 18 C 46 2, 98 10, 148 26 C 172 34, 186 46, 178 58" />
          <path className="storm-band storm-mid" d="M0 40 C 48 22, 104 28, 156 46 C 178 54, 190 66, 174 76" />
          <path className="storm-band storm-tail" d="M10 62 C 52 48, 110 52, 162 68 C 176 72, 184 78, 170 82" />
        </g>
      </g>

      <g className="hero-scene hero-scene-fire" transform="translate(352 462)">
        <g className="fire-core">
          <rect x="2" y="12" width="18" height="13" rx="1" fill="#e0a15a" transform="rotate(-16 11 18)" />
          <rect x="20" y="4" width="15" height="17" rx="1" fill="#d4924c" transform="rotate(11 27 12)" />
          <rect x="36" y="14" width="20" height="12" rx="1" fill="#e0a15a" transform="rotate(-7 46 20)" />
          <rect x="14" y="26" width="16" height="14" rx="1" fill="#a85a32" transform="rotate(14 22 33)" />
          <rect x="32" y="28" width="14" height="15" rx="1" fill="#c9843e" transform="rotate(-12 39 35)" />
        </g>
        <ellipse className="fire-edge" cx="48" cy="24" rx="16" ry="12" fill="url(#hero-fire-glow)" />
        <path className="fire-plume" d="M36 6 C 54 -16, 78 -34, 62 -86 C 98 -62, 112 -22, 90 10 C 72 -4, 52 -2, 36 6 Z" fill="#c5cad6" />
      </g>

      <g className="hero-scene hero-scene-political" transform="translate(1158 112)">
        <ellipse className="political-contour" cx="42" cy="30" rx="42" ry="26" fill="none" stroke="#b7a4c9" strokeWidth="1.1" />
        <circle className="political-node political-a" cx="16" cy="34" r="2.5" fill="#cbb6dc" />
        <circle className="political-node political-b" cx="44" cy="16" r="2.5" fill="#d4c4e4" />
        <circle className="political-node political-c" cx="68" cy="38" r="2.5" fill="#cbb6dc" />
      </g>

      <g className="hero-scene hero-scene-drought hero-scene-drought-wide" mask="url(#hero-land-mask)">
        <ellipse className="drought-wash" cx="246" cy="246" rx="75" ry="45" fill="url(#hero-drought-wash)" />
        <path className="drought-line" d="M196 228 C 220 220, 252 224, 286 236" />
        <path className="drought-line" d="M190 248 C 222 242, 256 246, 294 256" />
        <path className="drought-line" d="M202 268 C 230 264, 258 266, 286 274" />
      </g>
      <g className="hero-scene hero-scene-drought hero-scene-drought-narrow" transform="translate(150 18)">
        <ellipse className="drought-wash" cx="75" cy="36" rx="75" ry="32" fill="url(#hero-drought-wash)" />
        <path className="drought-line" d="M28 24 C 52 18, 84 20, 118 30" />
        <path className="drought-line" d="M22 38 C 54 32, 90 36, 124 44" />
        <path className="drought-line" d="M34 52 C 62 48, 92 50, 120 56" />
      </g>

      <g className="hero-scene hero-scene-conflict" transform="translate(1088 268)">
        <path
          className="conflict-tint"
          d="M8 34 C 14 12, 36 2, 58 10 C 78 4, 102 18, 108 36 C 116 52, 98 68, 76 64 C 58 74, 28 68, 16 52 C 6 44, 4 40, 8 34 Z"
          fill="url(#hero-conflict-wash)"
        />
        <path
          className="conflict-edge"
          d="M8 34 C 14 12, 36 2, 58 10 C 78 4, 102 18, 108 36 C 116 52, 98 68, 76 64 C 58 74, 28 68, 16 52 C 6 44, 4 40, 8 34 Z"
          fill="none"
          stroke="#e63946"
          strokeWidth="0.7"
          opacity="0.28"
        />
      </g>
    </svg>
  );
}
