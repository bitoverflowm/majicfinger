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
          <stop offset="0%" stopColor="#8eb8c4" stopOpacity="0" />
          <stop offset="42%" stopColor="#b7d7e4" stopOpacity="0.38" />
          <stop offset="82%" stopColor="#e7f4f8" stopOpacity="0.82" />
          <stop offset="100%" stopColor="#d5eef4" stopOpacity="0.55" />
        </linearGradient>
        <linearGradient id="hero-storm-mid" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#7eaea8" stopOpacity="0.05" />
          <stop offset="42%" stopColor="#c5e0ea" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#e7f6fb" stopOpacity="0.82" />
        </linearGradient>
        <linearGradient id="hero-storm-tail" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#8eb7c9" stopOpacity="0" />
          <stop offset="46%" stopColor="#b7d7e4" stopOpacity="0.42" />
          <stop offset="100%" stopColor="#d5eef4" stopOpacity="0.62" />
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
          <stop className="drought-stop-a" offset="0%" stopColor="#e0b15e" stopOpacity="0.96" />
          <stop className="drought-stop-b" offset="70%" stopColor="#c48438" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#8a5428" stopOpacity="0.28" />
        </radialGradient>
        <radialGradient id="hero-conflict-wash" cx="46%" cy="48%" r="58%">
          <stop offset="0%" stopColor="#ef3b4a" stopOpacity="0.96" />
          <stop offset="74%" stopColor="#d62839" stopOpacity="0.78" />
          <stop offset="100%" stopColor="#b91c2c" stopOpacity="0.22" />
        </radialGradient>
        <linearGradient id="hero-plume-wash" x1="0.45" y1="1" x2="0.62" y2="0">
          <stop offset="0%" stopColor="#e7c4a4" stopOpacity="0.78" />
          <stop offset="42%" stopColor="#c9ae98" stopOpacity="0.46" />
          <stop offset="78%" stopColor="#9a9188" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#8d847c" stopOpacity="0" />
        </linearGradient>
        <mask id="hero-land-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="1440" height="720">
          <image href="/landing/hero-land-mask.png" width="1440" height="720" />
        </mask>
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
          <g className="storm-drift">
            <path className="storm-band storm-lead" d="M8 12 C 42 2, 108 4, 158 10 L 186 8 L 184 24 L 154 26 C 104 20, 48 22, 10 26 C 2 22, 2 16, 8 12 Z" fill="url(#hero-storm-lead)" />
            <path className="storm-band storm-mid" d="M14 42 C 52 32, 112 36, 160 42 L 184 40 L 182 54 L 156 56 C 108 50, 56 52, 16 56 C 8 52, 8 46, 14 42 Z" fill="url(#hero-storm-mid)" />
            <path className="storm-band storm-tail" d="M22 70 C 58 62, 112 66, 156 72 L 176 70 L 174 82 L 150 84 C 108 80, 62 82, 24 86 C 16 82, 16 74, 22 70 Z" fill="url(#hero-storm-tail)" />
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
        <g transform="translate(292 548)">
          <g className="fire-core">
            <polygon points="0,16 14,4 26,12 20,28 4,30" fill="#d4924c" />
            <polygon points="18,2 36,-2 46,14 30,22 16,14" fill="#e0a15a" />
            <polygon points="40,8 60,4 68,20 50,28 34,20" fill="#c9843e" />
            <polygon points="6,26 24,22 32,38 12,46 0,36" fill="#c9843e" />
            <polygon points="28,26 48,22 56,40 34,48 22,38" fill="#e0a15a" />
            <polygon points="50,30 68,26 74,44 54,50 44,40" fill="#d4924c" />
          </g>
          <path className="fire-edge" d="M62 2 L84 10 L78 32 L56 26 Z" fill="#b4532a" />
          <path
            className="fire-plume"
            d="M24 2 C 30 -16, 16 -30, 32 -48 C 40 -62, 56 -70, 62 -54 C 70 -40, 58 -28, 50 -16 C 44 -4, 34 6, 24 2 Z"
            fill="url(#hero-plume-wash)"
          />
          <circle className="fire-grain" cx="48" cy="-68" r="1.7" fill="#e4d0bc" />
          <circle className="fire-grain" cx="58" cy="-76" r="1.25" fill="#d2beaa" />
          <circle className="fire-grain" cx="40" cy="-78" r="1.15" fill="#c8b4a2" />
          <circle className="fire-grain" cx="52" cy="-86" r="0.95" fill="#b7a696" />
        </g>
      </g>

      <g className="hero-scene hero-scene-political">
        <g transform="translate(1148 168)">
          <path className="political-contour" d="M4 36 C 6 14, 28 4, 48 12 C 70 2, 90 18, 84 38 C 92 54, 66 64, 44 56 C 22 66, 2 52, 4 36 Z" fill="none" stroke="#c9a0d6" strokeWidth="1.35" />
          <circle className="political-node political-a" cx="14" cy="40" r="2.55" fill="#b56fc4" />
          <circle className="political-node political-b" cx="46" cy="16" r="2.55" fill="#a85bb8" />
          <circle className="political-node political-c" cx="76" cy="42" r="2.55" fill="#b56fc4" />
        </g>
      </g>

      <g className="hero-scene hero-scene-drought hero-scene-drought-wide" mask="url(#hero-land-mask)">
        <ellipse className="drought-wash" cx="406" cy="518" rx="86" ry="48" fill="url(#hero-drought-wash)" />
        <path className="drought-line" d="M338 498 C 368 488, 416 492, 458 506" />
        <path className="drought-line" d="M334 518 C 370 508, 422 512, 466 526" />
        <path className="drought-line" d="M342 540 C 376 532, 424 534, 460 546" />
      </g>

      <g className="hero-scene hero-scene-conflict">
        <g transform="translate(1096 286)">
          <path
            className="conflict-tint"
            d="M4 30 C 6 12, 18 2, 34 8 C 44 -2, 58 4, 70 10 C 86 2, 102 14, 98 28 C 110 36, 104 52, 90 56 C 78 66, 60 62, 48 58 C 32 66, 16 58, 10 46 C 0 42, 0 34, 4 30 Z"
            fill="url(#hero-conflict-wash)"
          />
          <path
            className="conflict-edge"
            d="M4 30 C 6 12, 18 2, 34 8 C 44 -2, 58 4, 70 10 C 86 2, 102 14, 98 28 C 110 36, 104 52, 90 56 C 78 66, 60 62, 48 58 C 32 66, 16 58, 10 46 C 0 42, 0 34, 4 30 Z"
            fill="none"
            stroke="#c42a38"
            strokeWidth="1.1"
            opacity="0.55"
          />
        </g>
      </g>
    </svg>
  );
}
