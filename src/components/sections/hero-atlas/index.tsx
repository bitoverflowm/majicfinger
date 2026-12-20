"use client";

import { useTheme } from "next-themes";
import { useEffect, useRef } from "react";
import { buildAtlas, buildRoutes, drawAtlas, landMask, nearPin, type AtlasPoint, type RoutePoint } from "./atlas";
import { CYCLE, ROTTERDAM, fitPort, fitStudy, type PortFit, type StudyView } from "./projection";
import { pythonRandom } from "./random";
import type { Scene, drawRotterdam, finishScene } from "./rotterdam";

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

function copyRight(canvas: HTMLCanvasElement) {
  const root = canvas.parentElement;
  if (!root) return canvas.getBoundingClientRect().width;
  const canvasBox = canvas.getBoundingClientRect();
  let right = 0;
  for (const node of root.querySelectorAll("h1, p, a")) {
    const range = document.createRange();
    range.selectNodeContents(node);
    const box = range.getBoundingClientRect();
    if (box.width && box.height) right = Math.max(right, box.right - canvasBox.left);
  }
  return right;
}

function foregroundFit(canvas: HTMLCanvasElement, view: StudyView) {
  const pinX = view.left + ROTTERDAM.x * view.scale;
  if (pinX <= view.width * 0.55) return null;
  return fitPort(view, copyRight(canvas));
}

type AtlasState = {
  view: StudyView;
  points: AtlasPoint[];
  near: AtlasPoint[];
  routes: RoutePoint[];
  random: ReturnType<typeof pythonRandom>;
  fit: PortFit | null;
};

function prepare(canvas: HTMLCanvasElement, dark: boolean, still: boolean): AtlasState | null {
  const { width, height } = canvas.getBoundingClientRect();
  const ctx = canvas.getContext("2d");
  if (!ctx || !width || !height) return null;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.fillStyle = dark ? "#000000" : "#FFFFFF";
  ctx.fillRect(0, 0, width, height);

  const mask = landMask();
  if (!mask) return null;
  const random = pythonRandom(51);
  const points = buildAtlas(mask, random);
  const routes = buildRoutes(mask);
  const copyBottom = (() => {
    const canvasBox = canvas.getBoundingClientRect();
    let bottom = 0;
    for (const node of canvas.parentElement?.querySelectorAll("h1, p, a") ?? []) {
      const box = node.getBoundingClientRect();
      if (box.height) bottom = Math.max(bottom, box.bottom - canvasBox.top);
    }
    return bottom;
  })();
  const view = fitStudy(width, height, copyBottom);
  const fit = still ? null : foregroundFit(canvas, view);
  drawAtlas(ctx, view, dark, points, routes, fit ? 0 : null, ratio);
  canvas.dataset.atlasReady = "";
  canvas.dataset.atlasMotion = fit ? "on" : "off";
  return { view, points, near: nearPin(points, ROTTERDAM.x, ROTTERDAM.y), routes, random, fit };
}

export function HeroAtlas() {
  const ref = useRef<HTMLCanvasElement>(null);
  const elapsed = useRef(0);
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme === "dark";

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const seek =
      process.env.NODE_ENV === "development"
        ? new URLSearchParams(location.search).get("heroTime")
        : null;
    let state: AtlasState | null = null;
    let scene: Scene | null = null;
    let paint: typeof drawRotterdam | undefined;
    let complete: typeof finishScene | undefined;
    let requested = false;
    let visible = false;
    let frame = 0;
    let last: number | undefined;

    const redrawStatic = () => {
      const ctx = canvas.getContext("2d");
      if (!ctx || !state) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.fillStyle = dark ? "#000000" : "#FFFFFF";
      ctx.fillRect(0, 0, state.view.width, state.view.height);
      drawAtlas(ctx, state.view, dark, state.points, state.routes, null, ratio);
    };

    const tick = (now: number) => {
      if (!scene || !paint) return;
      if (last !== undefined) elapsed.current = (elapsed.current + (now - last) / 1000) % CYCLE;
      last = now;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.fillStyle = dark ? "#000000" : "#FFFFFF";
      ctx.fillRect(0, 0, scene.view.width, scene.view.height);
      paint(ctx, scene, elapsed.current, ratio);
      frame = requestAnimationFrame(tick);
    };

    const loadMotion = async () => {
      requested = true;
      if (!supportsMotion() || !state?.fit) return;
      try {
        const motion = await import("./rotterdam");
        paint = motion.drawRotterdam;
        complete = motion.finishScene;
      } catch {
        return;
      }
      if (state?.fit && complete) scene = complete(state.random, state.view, dark, state.points, state.near, state.routes, state.fit);
      sync();
    };

    const sync = () => {
      cancelAnimationFrame(frame);
      last = undefined;
      if (!state || !visible || document.hidden) return;
      if (!state.fit) {
        redrawStatic();
        return;
      }
      if (paint && scene) {
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        const time = seek === null ? elapsed.current : Math.max(0, Number(seek) || 0) % CYCLE;
        ctx.fillStyle = dark ? "#000000" : "#FFFFFF";
        ctx.fillRect(0, 0, scene.view.width, scene.view.height);
        paint(ctx, scene, time, ratio);
        if (seek === null) frame = requestAnimationFrame(tick);
      } else if (!requested) {
        frame = requestAnimationFrame(loadMotion);
      }
    };

    const redraw = () => {
      state = prepare(canvas, dark, reduced.matches || !supportsMotion());
      scene = null;
      requested = false;
      paint = undefined;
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
      state = null;
      scene = null;
      cancelAnimationFrame(frame);
      resize.disconnect();
      intersection.disconnect();
      reduced.removeEventListener("change", redraw);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [dark]);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none absolute top-0 left-1/2 h-full w-screen max-w-[100vw] -translate-x-1/2"
      style={{ background: dark ? "#000000" : "#FFFFFF" }}
    />
  );
}
