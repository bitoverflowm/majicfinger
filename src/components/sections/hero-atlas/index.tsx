"use client";

import { useTheme } from "next-themes";
import { useEffect, useRef } from "react";
import { buildAtlas, buildRoutes, drawAtlas, landMask, nearPin, type AtlasPoint, type RoutePoint } from "./atlas";
import {
  CYCLE,
  GUANTANAMO,
  IDLE,
  MANDALAY,
  PIZZA_SCENE,
  ROTTERDAM,
  SCENE,
  fitCuba,
  fitMandalay,
  fitPizza,
  fitPort,
  fitStudy,
  type CopyRect,
  type CubaFit,
  type MandalayFit,
  type PizzaFit,
  type PortFit,
  type StudyView,
} from "./projection";
import { pythonRandom } from "./random";
import type { Scene, drawRotterdam, finishScene } from "./rotterdam";
import type { CubaScene, drawCuba, finishCuba } from "./cuba";
import type { MandalayScene, drawMandalay, finishMandalay } from "./mandalay";
import type { PizzaScene, drawPizza, finishPizza } from "./pizza";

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

function copyBox(canvas: HTMLCanvasElement) {
  const root = canvas.parentElement;
  const canvasBox = canvas.getBoundingClientRect();
  let left = canvasBox.width;
  let right = 0;
  if (!root) return { left: 0, right: canvasBox.width };
  for (const node of root.querySelectorAll("h1, p, a")) {
    const range = document.createRange();
    range.selectNodeContents(node);
    const box = range.getBoundingClientRect();
    if (box.width && box.height) {
      left = Math.min(left, box.left - canvasBox.left);
      right = Math.max(right, box.right - canvasBox.left);
    }
  }
  return { left, right };
}

function copyRects(canvas: HTMLCanvasElement): CopyRect[] {
  const root = canvas.parentElement;
  const canvasBox = canvas.getBoundingClientRect();
  if (!root) return [];
  const rects: CopyRect[] = [];
  for (const node of root.querySelectorAll("h1, p, a")) {
    const range = document.createRange();
    range.selectNodeContents(node);
    const box = range.getBoundingClientRect();
    if (box.width && box.height && box.bottom > canvasBox.top && box.top < canvasBox.bottom) {
      rects.push({
        left: box.left - canvasBox.left,
        top: box.top - canvasBox.top,
        right: box.right - canvasBox.left,
        bottom: box.bottom - canvasBox.top,
      });
    }
  }
  return rects;
}

function foregroundFit(canvas: HTMLCanvasElement, view: StudyView) {
  const pinX = view.left + ROTTERDAM.x * view.scale;
  if (pinX <= view.width * 0.55) return null;
  return fitPort(view, copyBox(canvas).right);
}

function islandFit(canvas: HTMLCanvasElement, view: StudyView) {
  const pinX = view.left + GUANTANAMO.x * view.scale;
  if (pinX >= view.width * 0.55) return null;
  return fitCuba(view, copyBox(canvas).left);
}

function terrainFit(canvas: HTMLCanvasElement, view: StudyView) {
  const pinX = view.left + MANDALAY.x * view.scale;
  if (pinX <= view.width * 0.55) return null;
  return fitMandalay(view, copyBox(canvas).right);
}

function pizzaFit(canvas: HTMLCanvasElement, view: StudyView) {
  return fitPizza(view, copyRects(canvas));
}

type AtlasState = {
  view: StudyView;
  points: AtlasPoint[];
  near: AtlasPoint[];
  routes: RoutePoint[];
  random: ReturnType<typeof pythonRandom>;
  fit: PortFit | null;
  cubaFit: CubaFit | null;
  mandalayFit: MandalayFit | null;
  pizzaFit: PizzaFit | null;
  copyLeft: number;
  copy: CopyRect[];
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
  const copyLeft = copyBox(canvas).left;
  const copy = copyRects(canvas);
  const cubaFit = still || !fit ? null : islandFit(canvas, view);
  const mandalayFit = still || !fit ? null : terrainFit(canvas, view);
  const pizza = still || !fit ? null : pizzaFit(canvas, view);
  drawAtlas(ctx, view, dark, points, routes, fit ? 0 : null, ratio);
  canvas.dataset.atlasReady = "";
  canvas.dataset.atlasMotion = fit ? "on" : "off";
  return { view, points, near: nearPin(points, ROTTERDAM.x, ROTTERDAM.y), routes, random, fit, cubaFit, mandalayFit, pizzaFit: pizza, copyLeft, copy };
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
    let cuba: CubaScene | null = null;
    let mandalay: MandalayScene | null = null;
    let pizza: PizzaScene | null = null;
    let paint: typeof drawRotterdam | undefined;
    let paintCuba: typeof drawCuba | undefined;
    let paintMandalay: typeof drawMandalay | undefined;
    let paintPizza: typeof drawPizza | undefined;
    let complete: typeof finishScene | undefined;
    let completeCuba: typeof finishCuba | undefined;
    let completeMandalay: typeof finishMandalay | undefined;
    let completePizza: typeof finishPizza | undefined;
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

    const paintCycle = (ctx: CanvasRenderingContext2D, time: number, ratio: number) => {
      if (!state || !scene || !paint) return;
      ctx.fillStyle = dark ? "#000000" : "#FFFFFF";
      ctx.fillRect(0, 0, scene.view.width, scene.view.height);
      const cycle = ((time % CYCLE) + CYCLE) % CYCLE;
      if (cycle < SCENE) {
        paint(ctx, scene, cycle, ratio);
        return;
      }
      if (cycle < SCENE + IDLE || !cuba || !paintCuba || !state.cubaFit) {
        drawAtlas(ctx, state.view, dark, state.points, state.routes, cycle, ratio);
        return;
      }
      if (cycle < SCENE + IDLE + SCENE) {
        paintCuba(ctx, cuba, cycle - SCENE - IDLE, ratio);
        return;
      }
      if (cycle < SCENE + IDLE + SCENE + IDLE || !mandalay || !paintMandalay || !state.mandalayFit) {
        drawAtlas(ctx, state.view, dark, state.points, state.routes, cycle, ratio);
        return;
      }
      if (cycle < SCENE + IDLE + SCENE + IDLE + SCENE) {
        paintMandalay(ctx, mandalay, cycle - SCENE - IDLE - SCENE - IDLE, ratio);
        return;
      }
      const pizzaStart = SCENE + IDLE + SCENE + IDLE + SCENE + IDLE;
      if (cycle < pizzaStart || !pizza || !paintPizza || !state.pizzaFit) {
        drawAtlas(ctx, state.view, dark, state.points, state.routes, cycle, ratio);
        return;
      }
      if (cycle < pizzaStart + PIZZA_SCENE) {
        paintPizza(ctx, pizza, cycle - pizzaStart, ratio);
        return;
      }
      drawAtlas(ctx, state.view, dark, state.points, state.routes, cycle, ratio);
    };

    const tick = (now: number) => {
      if (!scene || !paint) return;
      if (last !== undefined) elapsed.current = (elapsed.current + (now - last) / 1000) % CYCLE;
      last = now;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      paintCycle(ctx, elapsed.current, ratio);
      frame = requestAnimationFrame(tick);
    };

    const loadMotion = async () => {
      requested = true;
      if (!supportsMotion() || !state?.fit) return;
      try {
        const motion = await import("./rotterdam");
        paint = motion.drawRotterdam;
        complete = motion.finishScene;
        const island = await import("./cuba");
        paintCuba = island.drawCuba;
        completeCuba = island.finishCuba;
      } catch {
        return;
      }
      try {
        const terrain = await import("./mandalay");
        paintMandalay = terrain.drawMandalay;
        completeMandalay = terrain.finishMandalay;
      } catch {
        paintMandalay = undefined;
        completeMandalay = undefined;
      }
      try {
        const delivery = await import("./pizza");
        paintPizza = delivery.drawPizza;
        completePizza = delivery.finishPizza;
      } catch {
        paintPizza = undefined;
        completePizza = undefined;
      }
      if (state?.fit && complete) scene = complete(state.random, state.view, dark, state.points, state.near, state.routes, state.fit);
      if (state?.cubaFit && completeCuba) {
        cuba = completeCuba(state.view, dark, state.points, state.routes, state.cubaFit, state.copyLeft);
      }
      if (state?.mandalayFit && completeMandalay) {
        mandalay = completeMandalay(state.view, dark, state.points, state.routes, state.mandalayFit);
      }
      if (state?.pizzaFit && completePizza) {
        pizza = completePizza(state.view, dark, state.points, state.routes, state.pizzaFit, state.copy);
      }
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
        paintCycle(ctx, time, ratio);
        if (seek === null) frame = requestAnimationFrame(tick);
      } else if (!requested) {
        frame = requestAnimationFrame(loadMotion);
      }
    };

    let cancelled = false;
    const redraw = () => {
      if (cancelled) return;
      state = prepare(canvas, dark, reduced.matches || !supportsMotion());
      scene = null;
      cuba = null;
      mandalay = null;
      pizza = null;
      requested = false;
      paint = undefined;
      paintCuba = undefined;
      paintMandalay = undefined;
      paintPizza = undefined;
      sync();
    };
    // Headline width settles after webfonts load; refit so the island keeps its gap.
    document.fonts?.ready.then(() => redraw());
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
      cancelled = true;
      state = null;
      scene = null;
      cuba = null;
      mandalay = null;
      pizza = null;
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
      className="pointer-events-none absolute top-0 left-1/2 h-full w-screen max-w-[100vw] -translate-x-1/2 md:left-0 md:top-[43.2px] md:h-[calc(100%-129.6px)] md:w-full md:max-w-none md:translate-x-0"
      style={{ background: dark ? "#000000" : "#FFFFFF" }}
    />
  );
}
