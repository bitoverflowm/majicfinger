import type { AtlasPoint, RoutePoint } from "./atlas";
import { drawAtlas, nearPin } from "./atlas";
import { buildMandalay, MANDALAY_EPICENTER, type MandalayEdge, type MandalaySample, type XYZ } from "./mandalay-terrain";
import {
  MANDALAY,
  lerp,
  mandalayBounds,
  placeMandalay,
  projectMandalay,
  smoothstep as S,
  type MandalayFit,
  type StudyView,
} from "./projection";

export type MandalayScene = {
  view: StudyView;
  dark: boolean;
  points: AtlasPoint[];
  near: AtlasPoint[];
  routes: RoutePoint[];
  edges: MandalayEdge[];
  samples: MandalaySample[];
  epicenter: [number, number];
  fit: MandalayFit;
};

const CAPTION = "MMR / MANDALAY EARTHQUAKE";
const SUBCAPTION = "28 MAR 2025  ·  M7.7";
const OX = -4;
const OY = -1.4;

function ink(dark: boolean) {
  return dark ? "255,255,255" : "0,0,0";
}

function amber(dark: boolean) {
  return dark ? "246,105,68" : "164,48,29";
}

export function finishMandalay(
  view: StudyView,
  dark: boolean,
  points: AtlasPoint[],
  routes: RoutePoint[],
  fit: MandalayFit,
): MandalayScene {
  const built = buildMandalay();
  return {
    view,
    dark,
    points,
    near: nearPin(points, MANDALAY.x, MANDALAY.y, 75),
    routes,
    edges: built.edges,
    samples: built.samples,
    epicenter: projectMandalay(...MANDALAY_EPICENTER),
    fit,
  };
}

function stroke(
  ctx: CanvasRenderingContext2D,
  a: [number, number],
  b: [number, number],
  color: string,
  alpha: number,
  width: number,
) {
  if (alpha <= 0.008) return;
  ctx.strokeStyle = color;
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.stroke();
}

function wave(point: XYZ, sway: number, t: number): { point: XYZ; amp: number } {
  const [x, y, z] = point;
  const r = Math.hypot(x - OX, (y - OY) * 1.13);
  const d1 = r - (t - 4.07) * 16.5;
  const d2 = r - (t - 5.43) * 12.8;
  const w1 = Math.exp(-((d1 / 4.3) ** 2)) * S(4.07, 4.27, t);
  const w2 = Math.exp(-((d2 / 3.25) ** 2)) * 0.49 * S(5.43, 5.63, t);
  const lift = (w1 * Math.sin(d1 * 1.2) + w2 * Math.sin(d2 * 1.3)) * 1.45;
  const rock = w1 * Math.cos(d1 * 0.99) + w2 * Math.cos(d2 * 1.1);
  const height = Math.min(1.6, Math.max(0, z / 4));
  return {
    point: [x + 0.14 * sway * rock * height, y, z + lift],
    amp: w1 + w2,
  };
}

export function drawMandalay(ctx: CanvasRenderingContext2D, scene: MandalayScene, t: number, ratio = 1) {
  const { view, dark, points, near, routes, edges, samples, epicenter, fit } = scene;
  const at = (x: number, y: number, z: number) => placeMandalay(fit, ...projectMandalay(x, y, z));
  const place = (x: number, y: number) => placeMandalay(fit, x, y);
  const rgb = ink(dark);
  const gray = `rgb(${rgb})`;
  const warm = `rgb(${amber(dark)})`;
  drawAtlas(ctx, view, dark, points, routes, t, ratio);

  ctx.save();
  ctx.setTransform(ratio * view.scale, 0, 0, ratio * view.scale, ratio * view.left, ratio * view.top);
  ctx.lineCap = "butt";
  ctx.lineJoin = "miter";

  const ping = S(0.18, 0.48, t) * (1 - S(1.48, 2.28, t));
  if (ping > 0.015) {
    const radius = 7 + 59 * S(0.39, 1.6, t);
    ctx.strokeStyle = gray;
    ctx.globalAlpha = (121 * ping) / 255;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(MANDALAY.x, MANDALAY.y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = gray;
    ctx.globalAlpha = (238 * ping) / 255;
    ctx.beginPath();
    ctx.arc(MANDALAY.x, MANDALAY.y, 2.25, 0, Math.PI * 2);
    ctx.fill();
    for (const point of near) {
      const lift = Math.max(0, 1 - Math.abs(Math.hypot(point.x - MANDALAY.x, point.y - MANDALAY.y) - radius) / 9) * ping;
      if (lift <= 0.11) continue;
      ctx.globalAlpha = Math.min(250, point.alpha + 157 * lift) / 255;
      ctx.beginPath();
      ctx.arc(point.x, point.y - 1.4 * lift, 0.54, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const burn = S(7.77, 9.91, t);
  const fittedEpic = place(epicenter[0], epicenter[1]);
  const lead = S(0.82, 2.15, t);
  const route: [number, number][] = [
    [MANDALAY.x, MANDALAY.y],
    [MANDALAY.x - 14, MANDALAY.y + 28],
    [fittedEpic[0] + 29, fittedEpic[1] - 31],
    fittedEpic,
  ];
  let left = lead * route.slice(1).reduce((sum, point, i) => sum + Math.hypot(point[0] - route[i][0], point[1] - route[i][1]), 0);
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1];
    const b = route[i];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const portion = Math.min(1, left / length);
    if (portion <= 0) break;
    stroke(ctx, a, [lerp(a[0], b[0], portion), lerp(a[1], b[1], portion)], gray, ((portion < 1 ? 203 : 98) * (1 - burn)) / 255, 1);
    left -= length;
  }

  const drawn: { a: [number, number]; b: [number, number] }[] = [];
  if (t > 1.46 && t < 10.45) {
    const build = S(1.42, 4.54, t);
    edges.forEach((edge, index) => {
      const start = wave(edge.a, edge.sway, t);
      const end = wave(edge.b, edge.sway, t);
      const rawA = projectMandalay(...start.point);
      const rawB = projectMandalay(...end.point);
      const a = place(rawA[0], rawA[1]);
      const b = place(rawB[0], rawB[1]);
      drawn[index] = { a, b };
      const riseRaw = Math.max(0, Math.min(1, (build - edge.phase + 0.075) / 0.205));
      const rise = riseRaw * riseRaw * (3 - 2 * riseRaw);
      const fade = 1 - Math.max(0, Math.min(1, (burn + (index % 21) / 100) / 0.94));
      const side = S(975, 1035, Math.min(rawA[0], rawB[0]));
      const strength = fade * rise * side;
      if (strength <= 0.023) return;
      const tip: [number, number] = [lerp(a[0], b[0], rise), lerp(a[1], b[1], rise)];
      const amp = Math.max(start.amp, end.amp);
      stroke(ctx, a, tip, gray, Math.min(255, (edge.color + 55 * amp) * strength) / 255, edge.width);
      if (amp > 0.28) {
        const heat = Math.min(0.96, (amp - 0.23) * 1.6) * strength;
        if (heat > 0.07) stroke(ctx, a, tip, warm, heat, edge.sway === 0 ? 1 : 2);
      }
    });

    const pin = S(3.56, 4.04, t) * (1 - S(7.3, 8.35, t));
    if (pin > 0.01) {
      const radius = 4 + 11 * (1 - S(4.16, 4.89, t));
      ctx.strokeStyle = warm;
      ctx.globalAlpha = (144 * pin) / 255;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(fittedEpic[0], fittedEpic[1], radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = warm;
      ctx.globalAlpha = pin;
      ctx.beginPath();
      ctx.arc(fittedEpic[0], fittedEpic[1], 1.7, 0, Math.PI * 2);
      ctx.fill();
    }

    if (t > 7.65) {
      for (const sample of samples) {
        const edge = drawn[sample.edge];
        if (!edge) continue;
        const age = Math.max(0, t - (7.65 + sample.life * 0.68));
        const fade = Math.max(0, Math.min(1, 1 - age / (0.58 + sample.driftY * 1.46)));
        if (age <= 0 || fade <= 0.04) continue;
        let x = lerp(edge.a[0], edge.b[0], sample.along);
        let y = lerp(edge.a[1], edge.b[1], sample.along);
        x += (age * (sample.driftX - 0.43) * 57 + Math.sin(age * 3.6 + sample.driftY * 9) * 7 * age) * fit.scale;
        y -= age * (10 + sample.spark * 38) * fit.scale;
        const value = (66 + 175 * sample.driftX) * fade * S(980, 1035, x);
        if (value <= 3) continue;
        ctx.fillStyle = gray;
        ctx.globalAlpha = value / 255;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  ctx.restore();

  if (t > 3.72 && t < 9.45) {
    const alpha = S(3.72, 4.28, t) * (1 - S(8.36, 9.35, t));
    const terrain = mandalayBounds(view, fit);
    const x = terrain.left;
    const y = Math.min(view.height - 28, terrain.bottom + 28);
    ctx.save();
    ctx.strokeStyle = dark ? "#d0d0d0" : "#2a2a2a";
    ctx.globalAlpha = (158 * alpha) / 255;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 15, y);
    ctx.stroke();
    ctx.font = `400 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
    ctx.fillStyle = dark ? "#f4f4f4" : "#1a1a1a";
    ctx.globalAlpha = alpha;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    if ("letterSpacing" in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "0.08em";
    ctx.fillText(CAPTION, x + 26, y);
    ctx.font = `400 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
    ctx.fillStyle = dark ? "#c8c8c8" : "#3a3a3a";
    ctx.globalAlpha = (162 * alpha) / 255;
    ctx.fillText(SUBCAPTION, x + 26, y + 18);

    const pulse = S(4.07, 4.38, t) * (1 - S(7.56, 8.12, t));
    if (pulse > 0.02) {
      const waveX = Math.min(view.width - 130, Math.max(x + 214, terrain.right - 154));
      const waveY = y + 18;
      ctx.strokeStyle = warm;
      ctx.globalAlpha = (191 * alpha * pulse) / 255;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let j = 0; j < 118; j++) {
        const u = j / 118;
        const amp = Math.exp(-(((u - 0.51) / 0.13) ** 2)) + 0.23 * Math.exp(-(((u - 0.79) / 0.1) ** 2));
        const py = waveY + (Math.sin(j * 0.72 + t * 8) + 0.48 * Math.cos(j * 1.47 - t * 4)) * amp * 4.8;
        if (j) ctx.lineTo(waveX + j, py);
        else ctx.moveTo(waveX + j, py);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}
