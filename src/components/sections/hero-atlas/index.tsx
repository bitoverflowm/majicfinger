"use client";

import { useTheme } from "next-themes";
import { useEffect, useRef } from "react";
import land from "./land.json";
import {
  ATLAS_WIDTH,
  ROTTERDAM,
  fitAtlas,
  fitPort,
  latitudeY,
  longitudeX,
  scatter,
  smoothstep as fade,
} from "./projection";
import type { AtlasPatch, drawRotterdam } from "./rotterdam";

const dark = { point: "#9db6d4", pole: "#080d15", ocean: "#0b131e" };
const light = { point: "#294363", pole: "#eff3f8", ocean: "#e7ecf4" };

// The same 2D canvas handles both modes. Respect browsers that disable WebGL
// without retaining a second graphics context for the illustration.
function supportsMotion() {
  try {
    const probe = document.createElement("canvas");
    probe.width = probe.height = 1;
    const gl = probe.getContext("webgl2") || probe.getContext("webgl");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

function drawAtlas(canvas: HTMLCanvasElement, palette: typeof dark, still: boolean): AtlasPatch | null {
  const { width, height } = canvas.getBoundingClientRect();
  const ctx = canvas.getContext("2d");
  if (!ctx || !width || !height) return null;
  const copyWidth = canvas.parentElement?.querySelector("p")?.getBoundingClientRect().width ?? 640;
  const ratio = Math.min(window.devicePixelRatio, 2);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  ctx.fillStyle = palette.point;

  const view = fitAtlas(width, height);
  // Thin the lattice on small screens instead of shrinking dots into a solid silhouette.
  const rowStride = Math.max(1, Math.round(0.75 / view.scaleY));
  const pitch = Math.max(4, Math.round(3.2 / view.scaleX));
  const size = Math.max(1, Math.round(ratio * Math.min(1, (view.scaleX * pitch) / 4)));
  const layout = still ? null : fitPort(view, width, height, copyWidth);
  const patch: AtlasPatch | null = layout && {
    ctx, layout, ratio, size,
    points: [],
    pointColor: palette.point,
    dark: palette === dark,
    left: Math.floor(Math.min(layout.pinX - 80, layout.copyRight) * ratio),
  };

  // Replay the same scatter on every paint, including a theme switch.
  const random = scatter(731);

  // Natural Earth 1:50m physical land minus lakes (public domain), sampled offline
  // at four-unit row intervals. Each row is [latitude, west, east, west, east, ...].
  for (let i = 0; i < land.length; i += rowStride) {
    const row = land[i];
    const v = latitudeY(row[0]);
    const y = view.y(v);
    const polarFade = fade(86, 204, v) * (1 - 0.35 * fade(695, 736, v));
    const nearCopy = view.mobile ? 0 : 1 - fade(0.13, 0.26, Math.abs(y / height - 0.47));
    const stagger = (i / rowStride) % 2 ? 0 : pitch / 2;
    for (let j = 1; j < row.length; j += 2) {
      const west = longitudeX(row[j]);
      const east = longitudeX(row[j + 1]);
      const start = Math.ceil((west - stagger) / pitch) * pitch + stagger;
      for (let u = start; u < east; u += pitch) {
        const drift = Math.sin(u * 0.052 + v * 0.076) * Math.cos(u * 0.023 - v * 0.039);
        if (random() > 0.76 + 0.18 * drift) continue;
        const x = view.x(u);
        const flank = fade(72, 455, Math.abs(u - ATLAS_WIDTH / 2));
        // The live page's 40rem paragraph is wider than the copy in the studies.
        const clear = fade(306, 350, Math.abs(x - width / 2));
        const scrim = 1 - 0.82 * nearCopy * (1 - clear);
        // Slightly crisper North Sea coast, without a marker or a glow in the ocean.
        const coast = 1 - fade(20, 78, Math.hypot(u - ROTTERDAM.x, v - ROTTERDAM.y));
        const strength = (0.05 + random() * 0.35 + random() * 0.04) * (0.96 + drift * 0.14);
        const alpha = (strength + coast * 0.095) * flank * polarFade * scrim;
        const length = size * (random() < 0.08 ? 1.55 : 1);
        const px = Math.round(x * ratio);
        const py = Math.round(y * ratio);
        ctx.globalAlpha = alpha;
        ctx.fillRect(px, py, length, size);
        if (patch && px + length > patch.left) {
          patch.points.push({ x: px, y: py, width: length, alpha });
        }
      }
    }
  }
  canvas.dataset.atlasReady = "";
  return patch;
}

export function HeroAtlas() {
  const ref = useRef<HTMLCanvasElement>(null);
  const elapsed = useRef(0);
  const { resolvedTheme } = useTheme();
  const palette = resolvedTheme === "dark" ? dark : light;
  const { ocean, pole } = palette;
  const ground = `linear-gradient(var(--background), ${pole} 12%, ${ocean} 46%, ${ocean} 56%, ${pole} 88%, var(--background))`;
  // Keep the light page's original ground under its lower-contrast body text.
  const wash = "radial-gradient(ellipse 40rem 15rem at 50% 54%, var(--background) 63%, transparent)";

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    // Pin an exact frame in development, e.g. /?heroTime=3.25.
    const seek = process.env.NODE_ENV === "development"
      ? new URLSearchParams(location.search).get("heroTime")
      : null;
    let patch: AtlasPatch | null = null;
    let paint: typeof drawRotterdam | undefined;
    let requested = false;
    let visible = false;
    let frame = 0;
    let last: number | undefined;

    const tick = (now: number) => {
      if (!patch || !paint) return;
      if (last !== undefined) elapsed.current = (elapsed.current + (now - last) / 1000) % 10;
      last = now;
      paint(patch, elapsed.current);
      frame = requestAnimationFrame(tick);
    };

    const loadMotion = async () => {
      requested = true;
      if (!supportsMotion()) return;
      try {
        paint = (await import("./rotterdam")).drawRotterdam;
      } catch {
        // Leave the already painted atlas intact if the optional chunk failed.
        return;
      }
      sync();
    };

    const sync = () => {
      cancelAnimationFrame(frame);
      last = undefined;
      if (!patch || !visible || document.hidden) return;
      if (paint) {
        paint(patch, seek === null ? elapsed.current : Math.max(0, Number(seek) % 10 || 0));
        if (seek === null) frame = requestAnimationFrame(tick);
      } else if (!requested) {
        frame = requestAnimationFrame(loadMotion);
      }
    };

    const redraw = () => {
      patch = drawAtlas(canvas, palette, reduced.matches);
      sync();
    };
    const resize = new ResizeObserver(redraw);
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    resize.observe(canvas);
    intersection.observe(canvas);
    reduced.addEventListener("change", redraw);
    document.addEventListener("visibilitychange", sync);
    return () => {
      patch = null;
      cancelAnimationFrame(frame);
      resize.disconnect();
      intersection.disconnect();
      reduced.removeEventListener("change", redraw);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [palette]);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none absolute top-0 left-1/2 h-full w-screen max-w-[100vw] -translate-x-1/2"
      style={{ background: resolvedTheme === "light" ? `${wash}, ${ground}` : ground }}
    />
  );
}
