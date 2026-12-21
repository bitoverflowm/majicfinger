import type { AtlasPoint, RoutePoint } from "./atlas";
import { drawAtlas, nearPin } from "./atlas";
import { buildCuba, type CubaEdge, type CubaSample, type LandPoint } from "./cuba-island";
import {
  CUBA_GAP,
  GUANTANAMO,
  cubaBounds,
  lerp,
  placeCuba,
  projectCuba,
  smoothstep as S,
  type CubaFit,
  type StudyView,
} from "./projection";

export type CubaScene = {
  view: StudyView;
  dark: boolean;
  points: AtlasPoint[];
  near: AtlasPoint[];
  routes: RoutePoint[];
  edges: CubaEdge[];
  samples: CubaSample[];
  land: LandPoint[];
  havana: [number, number];
  bay: [number, number];
  fit: CubaFit;
  copyLeft: number;
};

const CAPTION = "GTMO / REPORTED U.S. DEPLOYMENT PLAN";
const SUBCAPTION = "GUANTÁNAMO BAY · TRAINING EXERCISES";

function ink(dark: boolean) {
  return dark ? "255,255,255" : "0,0,0";
}

export function finishCuba(
  view: StudyView,
  dark: boolean,
  points: AtlasPoint[],
  routes: RoutePoint[],
  fit: CubaFit,
  copyLeft: number,
): CubaScene {
  const built = buildCuba();
  return {
    view,
    dark,
    points,
    near: nearPin(points, GUANTANAMO.x, GUANTANAMO.y, 70),
    routes,
    edges: built.edges,
    samples: built.samples,
    land: built.land,
    havana: projectCuba(...built.havana),
    bay: projectCuba(...built.bay),
    fit,
    copyLeft,
  };
}

// The Guantánamo pin stays on the atlas. On the live headline the pin can sit
// under the title, so stop the leader before it crosses the copy.
function clipLeader(
  a: [number, number],
  b: [number, number],
  limit: number,
): [[number, number], [number, number]] | null {
  if (a[0] <= limit && b[0] <= limit) return [a, b];
  if (a[0] > limit && b[0] > limit) return null;
  const t = (limit - a[0]) / (b[0] - a[0]);
  const mid: [number, number] = [limit, lerp(a[1], b[1], t)];
  return a[0] > limit ? [mid, b] : [a, mid];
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

function star(cx: number, cy: number, r: number) {
  return Array.from({ length: 10 }, (_, i) => {
    const radius = r * (i % 2 ? 0.43 : 1);
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    return [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius] as [number, number];
  });
}

function flag(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  cuba: boolean,
  alpha: number,
  t: number,
  dark: boolean,
) {
  if (alpha < 0.02) return;
  const w = cuba ? 22 : 19;
  const h = cuba ? 12 : 11;
  const pleat = Math.sin(t * 4) * 0.75;
  stroke(ctx, [x, y - 1], [x, y + h + 7], dark ? "rgb(218,219,220)" : "rgb(40,42,43)", (170 * alpha) / 255, 1);
  const blue = cuba ? "27,85,174" : "42,70,134";
  const red = "215,42,64";
  const white = "250,250,248";
  const stripes = cuba ? 5 : 13;
  for (let i = 0; i < stripes; i++) {
    const tone = cuba ? (i % 2 === 0 ? blue : white) : i % 2 === 0 ? red : white;
    ctx.fillStyle = `rgb(${tone})`;
    ctx.globalAlpha = (230 * alpha) / 255;
    ctx.beginPath();
    ctx.moveTo(x, y + (i * h) / stripes);
    ctx.lineTo(x + w, y + (i * h) / stripes + pleat);
    ctx.lineTo(x + w, y + ((i + 1) * h) / stripes + pleat);
    ctx.lineTo(x, y + ((i + 1) * h) / stripes);
    ctx.closePath();
    ctx.fill();
  }
  if (cuba) {
    ctx.fillStyle = `rgb(${red})`;
    ctx.globalAlpha = (250 * alpha) / 255;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w * 0.45, y + h / 2);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    ctx.fill();
    const starPts = star(x + w * 0.14, y + h / 2, 2.8);
    ctx.fillStyle = `rgb(${white})`;
    ctx.globalAlpha = (248 * alpha) / 255;
    ctx.beginPath();
    starPts.forEach((point, i) => (i ? ctx.lineTo(point[0], point[1]) : ctx.moveTo(point[0], point[1])));
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = `rgb(${blue})`;
    ctx.globalAlpha = (245 * alpha) / 255;
    ctx.fillRect(x, y, w * 0.43, h * 0.51);
    ctx.fillStyle = `rgb(${white})`;
    ctx.globalAlpha = (240 * alpha) / 255;
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 3; j++) ctx.fillRect(x + 1 + 1.6 * i, y + 1 + 1.6 * j, 1, 1);
    }
  }
}

function drone(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, alpha: number, gray: string) {
  if (alpha < 0.01) return;
  const tone = (236 * alpha) / 255;
  stroke(ctx, [x - 12, y], [x - 8, y - 3], gray, tone, 1);
  stroke(ctx, [x - 8, y - 3], [x + 5, y - 4], gray, tone, 1);
  stroke(ctx, [x + 5, y - 4], [x + 11, y - 1], gray, tone, 1);
  stroke(ctx, [x + 11, y - 1], [x + 8, y + 4], gray, tone, 1);
  stroke(ctx, [x + 8, y + 4], [x - 5, y + 4], gray, tone, 1);
  stroke(ctx, [x - 5, y + 4], [x - 12, y], gray, tone, 1);
  stroke(ctx, [x - 8, y - 1], [x - 23, y - 3], gray, tone, 1);
  stroke(ctx, [x - 23, y - 3], [x - 24, y - 9], gray, tone, 1);
  stroke(ctx, [x - 6, y + 5], [x - 3, y + 7], gray, tone, 1);
  stroke(ctx, [x - 3, y + 7], [x + 10, y + 7], gray, tone, 1);
  stroke(ctx, [x, y - 4], [x, y - 8], gray, tone, 1);
  const spin = 26 * t;
  const rotor = 13 + 6 * Math.sin(spin * 0.8) ** 2;
  stroke(ctx, [x - rotor, y - 8 + 1.5 * Math.cos(spin)], [x + rotor, y - 8 - 1.5 * Math.cos(spin)], gray, tone * 0.9, 1);
  stroke(ctx, [x + 3, y - 3], [x + 5, y + 3], gray, tone * 0.66, 1);
}

export function drawCuba(ctx: CanvasRenderingContext2D, scene: CubaScene, t: number, ratio = 1) {
  const { view, dark, points, near, routes, edges, samples, land, havana, bay, fit, copyLeft } = scene;
  const at = (x: number, y: number, z: number) => placeCuba(fit, ...projectCuba(x, y, z));
  const place = (x: number, y: number) => placeCuba(fit, x, y);
  const rgb = ink(dark);
  const gray = `rgb(${rgb})`;
  drawAtlas(ctx, view, dark, points, routes, t, ratio);

  ctx.save();
  ctx.setTransform(ratio * view.scale, 0, 0, ratio * view.scale, ratio * view.left, ratio * view.top);
  ctx.lineCap = "butt";
  ctx.lineJoin = "miter";

  const ping = S(0.18, 0.5, t) * (1 - S(1.38, 2.48, t));
  if (ping > 0.01) {
    const radius = 7 + 61 * S(0.38, 1.7, t);
    ctx.strokeStyle = gray;
    ctx.globalAlpha = (106 * ping) / 255;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(GUANTANAMO.x, GUANTANAMO.y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = gray;
    ctx.globalAlpha = (241 * ping) / 255;
    ctx.beginPath();
    ctx.arc(GUANTANAMO.x, GUANTANAMO.y, 2.25, 0, Math.PI * 2);
    ctx.fill();
    for (const point of near) {
      const lift = Math.max(0, 1 - Math.abs(Math.hypot(point.x - GUANTANAMO.x, point.y - GUANTANAMO.y) - radius) / 8) * ping;
      if (lift <= 0.1) continue;
      ctx.globalAlpha = Math.min(250, point.alpha + 135 * lift) / 255;
      ctx.beginPath();
      ctx.arc(point.x, point.y - 0.9 * lift, 0.48, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const build = S(1.37, 4.78, t);
  const exit = S(7.78, 9.93, t);
  const fittedBay = place(bay[0], bay[1]);
  const lead = S(0.82, 2.15, t);
  const route: [number, number][] = [
    [GUANTANAMO.x, GUANTANAMO.y],
    [GUANTANAMO.x + 5, GUANTANAMO.y + 27],
    [fittedBay[0] + 23, fittedBay[1] - 27],
    fittedBay,
  ];
  const leaderLimit = (copyLeft - CUBA_GAP - view.left) / view.scale;
  let left = lead * route.slice(1).reduce((sum, point, i) => sum + Math.hypot(point[0] - route[i][0], point[1] - route[i][1]), 0);
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1];
    const b = route[i];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const portion = Math.min(1, left / length);
    if (portion <= 0) break;
    const drawn = clipLeader(a, [lerp(a[0], b[0], portion), lerp(a[1], b[1], portion)], leaderLimit);
    if (drawn) stroke(ctx, drawn[0], drawn[1], gray, ((portion < 1 ? 208 : 113) * (1 - exit)) / 255, 1);
    left -= length;
  }

  const drawn: { a: [number, number]; b: [number, number] }[] = [];
  if (t > 1.44 && t < 10.3) {
    edges.forEach((edge, index) => {
      const reveal = S(edge.phase - 0.065, edge.phase + 0.19, build);
      const a = at(...edge.a);
      const b = at(...edge.b);
      drawn[index] = { a, b };
      const fade = reveal * (1 - S(0, 0.94, exit + (index % 23) / 99));
      if (fade <= 0.015) return;
      stroke(ctx, a, [lerp(a[0], b[0], reveal), lerp(a[1], b[1], reveal)], gray, (edge.color * fade) / 255, edge.width);
    });

    for (const point of land) {
      const alpha = S(0.17 + point.tone * 0.39, 0.68 + point.tone * 0.17, build) * (1 - exit);
      if (alpha <= 0.04) continue;
      const raw = projectCuba(point.x, point.y, point.z * 0.85);
      const [x, y] = place(raw[0], raw[1]);
      const flicker = 0.72 + 0.28 * Math.sin(t * 1.7 + raw[0] * 0.07 + raw[1] * 0.1) ** 2;
      ctx.fillStyle = gray;
      ctx.globalAlpha = (alpha * (28 + 57 * point.z) * flicker) / 255;
      ctx.fillRect(x, y, 1, 1);
    }

    if (t > 7.68) {
      for (const sample of samples) {
        const edge = drawn[sample.edge];
        if (!edge) continue;
        const age = Math.max(0, t - (7.69 + sample.life * 0.77));
        const fade = Math.max(0, Math.min(1, 1 - age / (0.6 + sample.driftY * 1.47)));
        if (age <= 0 || fade <= 0.04) continue;
        let x = lerp(edge.a[0], edge.b[0], sample.along);
        let y = lerp(edge.a[1], edge.b[1], sample.along);
        x += (age * (sample.driftX - 0.49) * 51 + age * 10 * Math.sin(age * 3.4 + sample.driftY * 11)) * fit.scale;
        y -= age * (10 + 37 * sample.driftY) * fit.scale;
        const value = fade * (50 + 173 * sample.driftX);
        ctx.fillStyle = gray;
        ctx.globalAlpha = value / 255;
        ctx.fillRect(x, y, 1, 1);
        if (sample.driftX > 0.976) {
          ctx.globalAlpha = (value * 0.6) / 255;
          ctx.fillRect(x + 1, y, 1, 1);
        }
      }
    }

    const action = S(3.25, 4.1, t) * (1 - S(7.7, 8.53, t));
    if (action > 0.025) {
      const hx = fittedBay[0];
      const hy = fittedBay[1];
      const s = fit.scale;
      const sx = hx + (35 - 24 * S(4.01, 6.8, t)) * s;
      const sy = hy + (26 - 8 * S(4.01, 6.8, t)) * s;
      const ship = (199 * action) / 255;
      stroke(ctx, [sx - 18 * s, sy], [sx + 9 * s, sy], gray, ship, 1);
      stroke(ctx, [sx + 9 * s, sy], [sx + 18 * s, sy - 4 * s], gray, ship, 1);
      stroke(ctx, [sx + 18 * s, sy - 4 * s], [sx + 9 * s, sy - 7 * s], gray, ship, 1);
      stroke(ctx, [sx + 9 * s, sy - 7 * s], [sx - 14 * s, sy - 7 * s], gray, ship, 1);
      stroke(ctx, [sx - 14 * s, sy - 7 * s], [sx - 18 * s, sy], gray, ship, 1);
      stroke(ctx, [sx - 11 * s, sy - 7 * s], [sx - 11 * s, sy - 15 * s], gray, ship, 1);
      stroke(ctx, [sx - 11 * s, sy - 15 * s], [sx - 4 * s, sy - 15 * s], gray, ship, 1);
      stroke(ctx, [sx - 4 * s, sy - 15 * s], [sx - 2 * s, sy - 7 * s], gray, ship, 1);
      for (let i = 0; i < 3; i++) stroke(ctx, [sx + (1 + 3 * i) * s, sy - 6 * s], [sx + (1 + 3 * i) * s, sy - 3 * s], gray, ship, 1);
      ctx.save();
      for (const i of [0, 1]) {
        const move = S(4.05 + i * 0.65, 6.4 + i * 0.43, t);
        const dx = hx + (29 - 27 * move - i * 32) * s;
        const dy = hy + (-50 - 10 * i + 21 * move + 1.7 * Math.sin(t * 4 + i)) * s;
        ctx.save();
        ctx.translate(dx, dy);
        ctx.scale(s, s);
        drone(ctx, 0, 0, t + i, action * (i === 0 ? 1 : 0.75), gray);
        ctx.restore();
      }
      ctx.restore();
      const walk = S(5.45, 6.92, t);
      const people = S(5.08, 5.72, t) * action;
      for (let i = 0; i < 4; i++) {
        const k = i / 9;
        const px = hx + (-20 + i * 3 + walk * (4 + i)) * s;
        const py = hy + (2 + i * 0.8 - 3 * walk) * s;
        const tone = (212 * people) / 255;
        ctx.fillStyle = gray;
        ctx.globalAlpha = tone;
        ctx.beginPath();
        ctx.arc(px, py - 5 * s, 1, 0, Math.PI * 2);
        ctx.fill();
        stroke(ctx, [px, py - 4 * s], [px, py - 1 * s], gray, tone, 1);
        stroke(ctx, [px, py - 1 * s], [px + (-2 + k * Math.sin(t * 14)) * s, py + 1 * s], gray, tone, 1);
        stroke(ctx, [px, py - 1 * s], [px + 2 * s, py + 1 * s], gray, tone, 1);
      }

      const fittedHavana = place(havana[0], havana[1]);
      ctx.font = `400 ${9 * s}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
      ctx.fillStyle = gray;
      ctx.globalAlpha = (185 * action) / 255;
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillText("HAVANA", fittedHavana[0] - 29 * s, fittedHavana[1] - 54 * s);
      stroke(ctx, [hx, hy + 12 * s], [hx - 23 * s, hy + 28 * s], gray, (125 * action) / 255, 1);
      ctx.globalAlpha = (200 * action) / 255;
      ctx.textAlign = "right";
      ctx.fillText("GUANTÁNAMO BAY", hx - 27 * s, hy + 34 * s);
      ctx.save();
      ctx.translate(fittedHavana[0] - 57 * s, fittedHavana[1] - 27 * s);
      ctx.scale(s, s);
      flag(ctx, 0, 0, true, action, t, dark);
      ctx.restore();
      ctx.save();
      ctx.translate(hx + 8 * s, hy - 22 * s);
      ctx.scale(s, s);
      flag(ctx, 0, 0, false, action, t + 0.3, dark);
      ctx.restore();
    }
  }

  ctx.restore();

  if (t > 3.6 && t < 9.5) {
    const alpha = S(3.6, 4.38, t) * (1 - S(8.25, 9.45, t));
    const island = cubaBounds(view, fit);
    const x = island.left;
    const y = Math.min(view.height - 28, island.bottom + 28);
    ctx.save();
    ctx.strokeStyle = dark ? "#d0d0d0" : "#2a2a2a";
    ctx.globalAlpha = (132 * alpha) / 255;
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
    ctx.globalAlpha = (154 * alpha) / 255;
    ctx.fillText(SUBCAPTION, x + 26, y + 18);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}
