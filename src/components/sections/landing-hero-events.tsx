"use client";

import { useEffect, useRef } from "react";
import "./landing-hero-events.css";

/**
 * Illustrative atlas scenes. Not live incidents.
 *
 * Preview mode plays one fixed review sequence:
 * fire, flights, shipping, war, earthquake, flood, political unrest,
 * drought, elections, high traffic.
 * Turn it on with `?heroPreview=1`.
 * Example: http://127.0.0.1:3000/?heroPreview=1
 */

type SceneId =
  | "fire"
  | "flights"
  | "shipping"
  | "war"
  | "quake"
  | "flood"
  | "political"
  | "drought"
  | "elections"
  | "traffic";

type Scene = {
  id: SceneId;
  lon: number;
  lat: number;
  lon2?: number;
  lat2?: number;
  zoom: number;
  side: "left" | "right";
  label: string;
  inset?: "forest" | "port";
};

const SCENES: Scene[] = [
  {
    id: "fire",
    lon: -119.54,
    lat: 37.75,
    zoom: 2.35,
    side: "left",
    label: "Forest Fire break out in California",
    inset: "forest",
  },
  {
    id: "flights",
    lon: 34.85,
    lat: 31.5,
    lon2: 51.18,
    lat2: 25.3,
    zoom: 2.45,
    side: "right",
    label: "unusual flight traffic from Israel to Qatar",
  },
  {
    id: "shipping",
    lon: 4.48,
    lat: 51.92,
    zoom: 2.55,
    side: "left",
    label: "drop in throughput for Container Port in Rotterdam",
    inset: "port",
  },
  {
    id: "war",
    lon: 96.05,
    lat: 21.2,
    zoom: 2.4,
    side: "right",
    label: "Myanmar Conflict. Internal conflict — military junta vs opposition forces.",
  },
  {
    id: "quake",
    lon: 95.65,
    lat: 16.92,
    zoom: 2.55,
    side: "right",
    label: "Earthquake 16 km S of Nyaungdon, Burma (Myanmar)",
  },
  {
    id: "flood",
    lon: 90.4,
    lat: 23.7,
    zoom: 2.3,
    side: "right",
    label: "river flood across the Bangladesh delta",
  },
  {
    id: "political",
    lon: 2.35,
    lat: 48.86,
    zoom: 2.35,
    side: "left",
    label: "political unrest in France",
  },
  {
    id: "drought",
    lon: 40.5,
    lat: 8.6,
    zoom: 2.15,
    side: "right",
    label: "drought across the Horn of Africa",
  },
  {
    id: "elections",
    lon: -47.9,
    lat: -15.8,
    zoom: 2.05,
    side: "left",
    label: "election watch in Brazil",
  },
  {
    id: "traffic",
    lon: 103.82,
    lat: 1.35,
    zoom: 2.45,
    side: "right",
    label: "high traffic around Singapore",
  },
];

const PREVIEW_ORDER = SCENES.map((scene) => scene.id);
const SCENE_MS = 7000;

type LandDot = { x: number; y: number; u: number; v: number };
type Swell = { x: number; y: number; t: number; a: number };

function previewRequested() {
  try {
    const value = new URLSearchParams(window.location.search).get("heroPreview");
    return value === "1" || value === "true";
  } catch {
    return false;
  }
}

function sceneById(id: SceneId) {
  return SCENES.find((scene) => scene.id === id) || SCENES[0];
}

function shuffled(ids: SceneId[]) {
  const pool = [...ids];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool;
}

function project(lon: number, lat: number) {
  return { u: (lon + 180) / 360, v: (90 - lat) / 180 };
}

function ease(t: number) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

export function LandingHeroEvents() {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const world = root.closest(".hero-plate-world") as HTMLElement | null;
    const stage = root.closest(".hero-plate-stage") as HTMLElement | null;
    const plate = root.closest(".hero-plate") as HTMLElement | null;
    const canvas = root.querySelector("canvas");
    if (!world || !stage || !plate || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const preview = previewRequested();
    const order = preview ? [...PREVIEW_ORDER] : shuffled(PREVIEW_ORDER);
    root.dataset.mode = preview ? "preview" : "shuffle";
    root.dataset.order = order.join(",");

    const chrome = document.createElement("div");
    chrome.className = "hero-scene-chrome";
    chrome.innerHTML = `
      <div class="hero-scene-inset" data-inset="forest">
        <div class="hero-forest">
          <div class="hero-forest-sky"></div>
          <div class="hero-forest-ridge hero-forest-ridge-far"></div>
          <div class="hero-forest-ridge hero-forest-ridge-mid"></div>
          <div class="hero-forest-ground"></div>
          <i class="hero-redwood hero-redwood-far" style="left:16px;height:54px"></i>
          <i class="hero-redwood hero-redwood-far" style="left:48px;height:62px"></i>
          <i class="hero-redwood" style="left:78px;height:86px"></i>
          <i class="hero-redwood hero-redwood-near" style="left:118px;height:98px"></i>
          <i class="hero-redwood" style="left:158px;height:80px"></i>
          <i class="hero-redwood hero-redwood-far" style="left:196px;height:58px"></i>
          <div class="hero-forest-fog"></div>
          <div class="hero-forest-bleed"></div>
        </div>
      </div>
      <div class="hero-scene-inset" data-inset="port">
        <div class="hero-port">
          <div class="hero-port-sky"></div>
          <div class="hero-port-water"></div>
          <div class="hero-port-quay"></div>
          <i class="hero-stack" style="left:18px;--h:34px;--w:28px"></i>
          <i class="hero-stack hero-stack-b" style="left:54px;--h:46px;--w:34px"></i>
          <i class="hero-stack" style="left:98px;--h:28px;--w:24px"></i>
          <i class="hero-warehouse"></i>
          <i class="hero-crane"></i>
        </div>
      </div>
      <div class="hero-scene-label"><span class="hero-scene-kicker">Illustrative scene</span><span class="hero-scene-copy"></span></div>
    `;
    document.body.appendChild(chrome);
    const labelCopy = chrome.querySelector(".hero-scene-copy");
    const insets = [...chrome.querySelectorAll<HTMLElement>(".hero-scene-inset")];

    let dots: LandDot[] = [];
    let width = 0;
    let height = 0;
    let dpr = 1;
    let raf = 0;
    let visible = true;
    let sceneIndex = 0;
    let sceneStarted = performance.now();
    let lastDraw = 0;
    const swells: Swell[] = [];
    let lastSpawn = 0;
    let lastCell = "";
    const t0 = performance.now();

    const mask = new Image();
    mask.src = "/landing/hero-land-mask.png";

    const resize = () => {
      width = Math.max(1, stage.clientWidth);
      height = Math.max(1, stage.clientHeight);
      dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      if (!mask.complete || !mask.naturalWidth) return;
      const sample = document.createElement("canvas");
      sample.width = mask.naturalWidth;
      sample.height = mask.naturalHeight;
      const sctx = sample.getContext("2d");
      if (!sctx) return;
      sctx.drawImage(mask, 0, 0);
      const pixels = sctx.getImageData(0, 0, sample.width, sample.height).data;
      const next: LandDot[] = [];
      const step = width < 700 ? 7 : 6;
      for (let y = 2; y < height; y += step) {
        for (let x = 2; x < width; x += step) {
          const mx = Math.min(sample.width - 1, Math.floor((x / width) * sample.width));
          const my = Math.min(sample.height - 1, Math.floor((y / height) * sample.height));
          if (pixels[(my * sample.width + mx) * 4] < 40) continue;
          next.push({ x, y, u: x / width, v: y / height });
        }
      }
      dots = next;
    };

    const placeChrome = (scene: Scene, show: boolean) => {
      const hero = plate.getBoundingClientRect();
      const mobile = window.innerWidth < 768;
      chrome.classList.toggle("is-on", show);
      const widthPx = chrome.offsetWidth || 240;
      chrome.style.right = "auto";
      chrome.style.bottom = "auto";
      if (mobile) {
        chrome.style.left = "14px";
      } else if (scene.side === "left") {
        chrome.style.left = `${Math.max(16, hero.left + 18)}px`;
      } else {
        chrome.style.left = `${Math.min(hero.right - widthPx - 18, window.innerWidth - widthPx - 16)}px`;
      }
      const placed = Number.parseFloat(chrome.style.left) || 16;
      chrome.style.left = `${Math.max(12, Math.min(placed, window.innerWidth - widthPx - 12))}px`;
      for (const inset of insets) inset.classList.toggle("is-on", show && inset.dataset.inset === scene.inset);
      const stageBox = stage.getBoundingClientRect();
      const chromeH = chrome.offsetHeight || 72;
      if (mobile) {
        const cta = document.querySelector("#hero a");
        const ctaBottom = cta?.getBoundingClientRect().bottom || 420;
        const tab = [...document.querySelectorAll("button, a")].find((el) => el.textContent?.includes("War Room"));
        const tabTop = tab?.getBoundingClientRect().top || stageBox.bottom;
        chrome.style.top = `${Math.max(ctaBottom + 10, tabTop - chromeH - 10)}px`;
      }
      else chrome.style.top = `${stageBox.bottom - chromeH - 86}px`;
      if (labelCopy) labelCopy.textContent = scene.label;
      plate.classList.toggle("is-focused", show);
      root.dataset.scene = scene.id;
    };

    const cameraFor = (scene: Scene, amount: number) => {
      const focusLon = scene.lon2 !== undefined ? (scene.lon + scene.lon2) / 2 : scene.lon;
      const focusLat = scene.lat2 !== undefined ? (scene.lat + scene.lat2) / 2 : scene.lat;
      const point = project(focusLon, focusLat);
      const mobile = window.innerWidth < 768;
      const targetU = mobile ? 0.5 : scene.side === "left" ? 0.18 : 0.82;
      const targetV = mobile ? 0.72 : 0.7;
      const zoom = 1 + (scene.zoom - 1) * amount;
      const tx = targetU * width - point.u * width * zoom;
      const ty = targetV * height - point.v * height * zoom;
      const restX = 0;
      const restY = 0;
      const x = restX + (tx - restX) * amount;
      const y = restY + (ty - restY) * amount;
      world.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${(1 + (zoom - 1)).toFixed(4)})`;
      if (amount < 0.02) world.style.transform = "translate(0px, 0px) scale(1)";
    };

    const draw = (now: number) => {
      const dark = document.documentElement.classList.contains("dark");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const scene = sceneById(order[sceneIndex]);
      const elapsed = reduced ? SCENE_MS * 0.62 : now - sceneStarted;
      const phase = Math.max(0, Math.min(1, elapsed / SCENE_MS));
      const focus = reduced ? 1 : ease(Math.min(1, phase / 0.42));
      const effect = reduced ? 1 : ease(Math.max(0, (phase - 0.38) / 0.18));
      cameraFor(scene, reduced ? 0.72 : focus);
      placeChrome(scene, reduced || phase > 0.28);

      const focusPoint = project(
        scene.lon2 !== undefined ? (scene.lon + scene.lon2) / 2 : scene.lon,
        scene.lat2 !== undefined ? (scene.lat + scene.lat2) / 2 : scene.lat,
      );
      const fx = focusPoint.u * width;
      const fy = focusPoint.v * height;

      if (effect > 0.02) {
        const radius = scene.id === "flights" ? 120 : 64;
        for (const dot of dots) {
          const dx = dot.x - fx;
          const dy = dot.y - fy;
          const dist = Math.hypot(dx, dy);
          if (dist > radius) continue;
          const falloff = 1 - dist / radius;
          let ox = 0;
          let oy = 0;
          let color = dark ? "rgba(242,168,173,0.0)" : "rgba(230,57,70,0.0)";
          let size = 1.3;
          if (scene.id === "fire") {
            const bleed = falloff * effect;
            const pulse = 0.82 + 0.18 * Math.sin((now - t0) / 180 + dist * 0.08);
            color = `rgba(230,57,70,${(0.28 + bleed * 0.7) * pulse})`;
            size = 1.35 + bleed * 1.7;
          } else if (scene.id === "war") {
            color = `rgba(230,57,70,${0.32 + falloff * effect * 0.66})`;
            size = 1.45;
          } else if (scene.id === "quake") {
            const wave = Math.sin(dist * 0.16 - (now - t0) / 120);
            oy = wave * 5.4 * effect * falloff;
            color = `rgba(255,214,210,${0.42 + Math.abs(wave) * 0.52})`;
            size = 1.7;
          } else if (scene.id === "flood") {
            color = `rgba(142,196,214,${0.34 + falloff * effect * 0.6})`;
            oy = Math.sin((now - t0) / 260 + dot.x * 0.04) * 2.1 * effect;
            size = 1.5;
          } else if (scene.id === "drought") {
            color = `rgba(214,164,88,${0.32 + falloff * effect * 0.58})`;
            size = 1.35;
          } else if (scene.id === "political") {
            color = `rgba(198,132,214,${0.3 + falloff * effect * 0.62})`;
            size = 1.45;
          } else if (scene.id === "elections") {
            const pulse = 0.62 + 0.38 * Math.sin((now - t0) / 220);
            color = `rgba(201,242,199,${(0.28 + falloff * 0.7) * effect * pulse})`;
            size = 1.55;
          } else if (scene.id === "traffic" || scene.id === "shipping") {
            color = `rgba(242,168,173,${0.28 + falloff * effect * 0.62})`;
            size = 1.45;
          } else {
            color = `rgba(242,168,173,${0.18 + falloff * effect * 0.45})`;
          }
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(dot.x + ox, dot.y + oy, size, 0, Math.PI * 2);
          ctx.fill();
        }

        if (scene.id !== "flights") {
          const glowRgb =
            scene.id === "flood" ? "142,196,214"
            : scene.id === "drought" ? "214,164,88"
            : scene.id === "political" ? "198,132,214"
            : scene.id === "elections" ? "201,242,199"
            : "230,57,70";
          const glow = ctx.createRadialGradient(fx, fy, 4, fx, fy, 54);
          glow.addColorStop(0, `rgba(${glowRgb},${0.18 * effect})`);
          glow.addColorStop(1, `rgba(${glowRgb},0)`);
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(fx, fy, 54, 0, Math.PI * 2);
          ctx.fill();
          const box = 26 + effect * 8;
          ctx.strokeStyle = `rgba(255,214,210,${0.45 + effect * 0.5})`;
          ctx.lineWidth = 1.35;
          ctx.strokeRect(fx - box, fy - box * 0.72, box * 2, box * 1.44);
        }

        if (scene.id === "shipping" || scene.id === "quake" || scene.id === "traffic") {
          const ring = ((now - t0) / 700) % 1;
          ctx.strokeStyle = `rgba(230,57,70,${(1 - ring) * 0.8 * effect})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(fx, fy, 6 + ring * 28, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      if (scene.id === "flights" && scene.lon2 !== undefined && scene.lat2 !== undefined && effect > 0.02) {
        const a = project(scene.lon, scene.lat);
        const b = project(scene.lon2, scene.lat2);
        const x1 = a.u * width;
        const y1 = a.v * height;
        const x2 = b.u * width;
        const y2 = b.v * height;
        const cx = (x1 + x2) / 2;
        const cy = Math.min(y1, y2) - 36;
        const at = (tt: number) => {
          const u = 1 - tt;
          return {
            x: u * u * x1 + 2 * u * tt * cx + tt * tt * x2,
            y: u * u * y1 + 2 * u * tt * cy + tt * tt * y2,
          };
        };
        ctx.strokeStyle = `rgba(242,168,173,${0.34 + effect * 0.28})`;
        ctx.lineWidth = 1.15;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.quadraticCurveTo(cx, cy, x2, y2);
        ctx.stroke();
        const cycle = 3.6;
        const ph = reduced ? 0.86 : (((now - sceneStarted) / 1000) % cycle) / cycle;
        const run = Math.min(1, ph / 0.7);
        for (let k = 11; k >= 0; k -= 1) {
          const t1 = Math.max(0, run - k * 0.028);
          const t0s = Math.max(0, run - (k + 1) * 0.028);
          if (t1 <= 0) continue;
          const a = at(t0s);
          const b = at(t1);
          ctx.globalAlpha = (1 - k / 12) * 0.95 * effect;
          ctx.strokeStyle = k < 2 ? "#fff6f2" : "#e63946";
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        const head = at(run);
        ctx.fillStyle = "#fff6f2";
        ctx.beginPath();
        ctx.arc(head.x, head.y, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#f2a8ad";
        ctx.beginPath();
        ctx.arc(x1, y1, 2.6, 0, Math.PI * 2);
        ctx.arc(x2, y2, 2.6, 0, Math.PI * 2);
        ctx.fill();
        if (ph > 0.7) {
          const k = (ph - 0.7) / 0.3;
          ctx.globalAlpha = (1 - k) * effect;
          ctx.strokeStyle = "#f2a8ad";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(x2, y2, 3 + k * 16, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }

      // Glyph-swell style hover ripple, drawn as brighter atlas dots.
      const t = (now - t0) / 1000;
      for (let i = swells.length - 1; i >= 0; i -= 1) {
        if (t - swells[i].t > 2.4) swells.splice(i, 1);
      }
      for (const swell of swells) {
        const age = t - swell.t;
        const front = age * 90;
        for (const dot of dots) {
          const dist = Math.hypot(dot.x - swell.x, dot.y - swell.y);
          const band = Math.exp(-((dist - front) ** 2) / 180);
          if (band < 0.08) continue;
          const crest = band * swell.a * Math.exp(-age * 0.7);
          ctx.fillStyle = crest > 0.38 ? `rgba(255,246,242,${Math.min(0.98, crest + 0.12)})` : `rgba(230,57,70,${Math.min(0.95, crest + 0.08)})`;
          ctx.beginPath();
          ctx.arc(dot.x, dot.y, 1.25 + crest * 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    const advance = (now: number) => {
      if (now - sceneStarted < SCENE_MS) return;
      sceneIndex = (sceneIndex + 1) % order.length;
      if (!preview && sceneIndex === 0) {
        const next = shuffled(PREVIEW_ORDER);
        if (next[0] === order[order.length - 1]) next.push(next.shift() as SceneId);
        order.splice(0, order.length, ...next);
        root.dataset.order = order.join(",");
      }
      sceneStarted = now;
    };

    const loop = (now: number) => {
      raf = 0;
      if (!visible || document.hidden) return;
      raf = requestAnimationFrame(loop);
      if (now - lastDraw < 32) return;
      lastDraw = now;
      if (!reduced) advance(now);
      draw(now);
    };

    const wake = () => {
      if (reduced) {
        draw(performance.now());
        return;
      }
      if (!raf && visible && !document.hidden) raf = requestAnimationFrame(loop);
    };

    const onMove = (event: PointerEvent) => {
      const rect = plate.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      if (x < 0 || y < 0 || x > rect.width || y > rect.height) return;
      const stageRect = stage.getBoundingClientRect();
      const matrix = new DOMMatrix(getComputedStyle(world).transform);
      const wx = (event.clientX - stageRect.left - matrix.e) / (matrix.a || 1);
      const wy = (event.clientY - stageRect.top - matrix.f) / (matrix.d || 1);
      const cell = `${Math.floor(wx / 16)}:${Math.floor(wy / 16)}`;
      const now = performance.now();
      if (cell === lastCell || now - lastSpawn < 140) return;
      lastCell = cell;
      lastSpawn = now;
      swells.push({ x: wx, y: wy, t: (now - t0) / 1000, a: 0.85 });
      if (swells.length > 8) swells.shift();
    };

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) wake();
    });
    io.observe(plate);
    const ro = new ResizeObserver(() => {
      resize();
      if (reduced) draw(performance.now());
    });
    ro.observe(world);
    const onVis = () => wake();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pointermove", onMove, { passive: true });

    const start = () => {
      resize();
      sceneStarted = performance.now();
      placeChrome(sceneById(order[0]), reduced);
      wake();
    };
    if (mask.complete) start();
    else mask.onload = start;

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pointermove", onMove);
      chrome.remove();
      world.style.transform = "";
      plate.classList.remove("is-focused");
    };
  }, []);

  return (
    <div ref={rootRef} className="hero-events" data-scene="fire" data-mode="preview" aria-hidden="true">
      <canvas />
    </div>
  );
}
