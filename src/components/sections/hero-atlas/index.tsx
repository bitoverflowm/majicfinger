"use client";

import { useTheme } from "next-themes";
import { useEffect, useRef } from "react";
import land from "./land.json";
import { ATLAS_WIDTH, ROTTERDAM, fitAtlas, latitudeY, longitudeX } from "./projection";

const dark = { point: "#9db6d4", pole: "#080d15", ocean: "#0b131e" };
const light = { point: "#294363", pole: "#eff3f8", ocean: "#e7ecf4" };

function fade(from: number, to: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

function draw(canvas: HTMLCanvasElement, width: number, height: number, color: string) {
  const ctx = canvas.getContext("2d");
  if (!ctx || !width || !height) return;
  const ratio = Math.min(window.devicePixelRatio, 2);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  ctx.fillStyle = color;

  const view = fitAtlas(width, height);
  // Thin the lattice on small screens instead of shrinking dots into a solid silhouette.
  const rowStride = Math.max(1, Math.round(0.75 / view.scaleY));
  const pitch = Math.max(4, Math.round(3.2 / view.scaleX));
  const size = Math.max(1, Math.round(ratio * Math.min(1, (view.scaleX * pitch) / 4)));

  // Replay the same scatter on every paint, including a theme switch.
  let seed = 731;
  const random = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };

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
        ctx.globalAlpha = (strength + coast * 0.095) * flank * polarFade * scrim;
        const length = size * (random() < 0.08 ? 1.55 : 1);
        ctx.fillRect(Math.round(x * ratio), Math.round(y * ratio), length, size);
      }
    }
  }
  canvas.dataset.atlasReady = "";
}

export function HeroAtlas() {
  const ref = useRef<HTMLCanvasElement>(null);
  const { resolvedTheme } = useTheme();
  const { point, ocean, pole } = resolvedTheme === "dark" ? dark : light;
  const ground = `linear-gradient(var(--background), ${pole} 12%, ${ocean} 46%, ${ocean} 56%, ${pole} 88%, var(--background))`;
  // Keep the light page's original ground under its lower-contrast body text.
  const wash = "radial-gradient(ellipse 40rem 15rem at 50% 54%, var(--background) 63%, transparent)";

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    // The observer supplies the initial size too. No frame loop or WebGL at rest.
    const observer = new ResizeObserver(([{ contentRect }]) => {
      draw(canvas, contentRect.width, contentRect.height, point);
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [point]);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none absolute top-0 left-1/2 h-full w-screen max-w-[100vw] -translate-x-1/2"
      style={{ background: resolvedTheme === "light" ? `${wash}, ${ground}` : ground }}
    />
  );
}
