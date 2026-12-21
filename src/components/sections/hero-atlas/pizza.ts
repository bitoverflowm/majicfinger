import type { AtlasPoint, RoutePoint } from "./atlas";
import { drawAtlas } from "./atlas";
import {
  buildPizza,
  PIZZA_SHOPS,
  PIZZA_WARM,
  projectPizza,
  routePizza,
  type PizzaEdge,
  type PizzaFill,
  type PizzaRoad,
  type PizzaSample,
  type XY,
} from "./pizza-geometry";
import {
  WASHINGTON,
  lerp,
  placePizza,
  smoothstep as S,
  type CopyRect,
  type PizzaFit,
  type StudyView,
} from "./projection";

export type PizzaScene = {
  view: StudyView;
  dark: boolean;
  points: AtlasPoint[];
  routes: RoutePoint[];
  shops: PizzaEdge[];
  fills: PizzaFill[];
  pentagon: PizzaEdge[];
  shopDust: PizzaSample[];
  pentagonDust: PizzaSample[];
  road: PizzaRoad;
  fit: PizzaFit;
  copy: CopyRect[];
};

const LINE_ONE = "500% spike in pizza-shop busyness near the Pentagon,";
const LINE_TWO = "potential late night crisis activity";
const BASELINE = "6× ILLUSTRATIVE BASELINE";
const CHART = [1, 1, 1.4, 2.65, 4.1, 6];

function ink(dark: boolean) {
  return dark ? "255,255,255" : "0,0,0";
}

function amber(dark: boolean) {
  return dark ? "255,178,72" : "154,67,12";
}

export function finishPizza(
  view: StudyView,
  dark: boolean,
  points: AtlasPoint[],
  routes: RoutePoint[],
  fit: PizzaFit,
  copy: CopyRect[],
): PizzaScene {
  const built = buildPizza();
  return { view, dark, points, routes, fit, copy, ...built };
}

function stroke(
  ctx: CanvasRenderingContext2D,
  a: XY,
  b: XY,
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

function drawEdges(
  ctx: CanvasRenderingContext2D,
  edges: PizzaEdge[],
  place: (x: number, y: number) => XY,
  gray: string,
  warm: string,
  progress: number,
  fade: number,
  t: number,
  warmWindows: boolean,
) {
  for (const edge of edges) {
    const rise = S(edge.start, edge.start + 0.21, progress);
    if (rise <= 0 || fade <= 0) continue;
    const a = place(edge.a[0], edge.a[1]);
    const b = place(edge.b[0], edge.b[1]);
    const tip: XY = [lerp(a[0], b[0], rise), lerp(a[1], b[1], rise)];
    stroke(ctx, a, tip, gray, (edge.color * fade) / 255, edge.width);
    if (warmWindows && edge.shop >= 0) {
      stroke(ctx, a, tip, warm, (222 * S(PIZZA_WARM[edge.shop], PIZZA_WARM[edge.shop] + 0.45, t) * fade) / 255, edge.width);
    }
  }
}

function scooter(
  ctx: CanvasRenderingContext2D,
  road: PizzaRoad,
  place: (x: number, y: number) => XY,
  q: number,
  vis: number,
  flash: number,
  gray: string,
  warm: string,
  scale: number,
) {
  if (vis <= 0.02) return;
  const [x, y] = routePizza(road, q);
  const a = routePizza(road, q - 0.002);
  const b = routePizza(road, q + 0.002);
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const u = (b[0] - a[0]) / length;
  const v = (b[1] - a[1]) / length;
  const at = (off: number, up: number) => place(x + off * u, y + off * v - up);

  ctx.strokeStyle = gray;
  ctx.lineWidth = 1;
  for (const off of [-5.8, 5.8]) {
    const [wx, wy] = at(off, 0);
    ctx.globalAlpha = (200 * vis) / 255;
    ctx.beginPath();
    ctx.arc(wx, wy, 2.8 * scale, 0, Math.PI * 2);
    ctx.stroke();
  }
  const frame = [at(-5.8, 1), at(-2.7, 4), at(2.8, 3.2), at(5.8, 1), at(4.5, 6.2), at(7.2, 6.9)];
  ctx.globalAlpha = (230 * vis) / 255;
  ctx.beginPath();
  frame.forEach((point, i) => (i ? ctx.lineTo(point[0], point[1]) : ctx.moveTo(point[0], point[1])));
  ctx.stroke();
  const rider = [at(-0.8, 4.3), at(-1.7, 8), at(1.3, 10.5), at(4.1, 6.3)];
  ctx.globalAlpha = (210 * vis) / 255;
  ctx.beginPath();
  rider.forEach((point, i) => (i ? ctx.lineTo(point[0], point[1]) : ctx.moveTo(point[0], point[1])));
  ctx.stroke();
  const [hx, hy] = at(1.15, 12.5);
  ctx.fillStyle = gray;
  ctx.globalAlpha = (220 * vis) / 255;
  ctx.beginPath();
  ctx.arc(hx, hy, 1.7 * scale, 0, Math.PI * 2);
  ctx.fill();

  const [x0, y0] = at(-5.6, 7.1);
  ctx.strokeStyle = warm;
  ctx.globalAlpha = ((205 + 30 * flash) * vis) / 255;
  for (const h of [0, 2.4]) {
    const left = x0 - 3.6 * scale;
    const top = y0 + h * scale - 1.3 * scale;
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") ctx.roundRect(left, top, 7.2 * scale, 2.6 * scale, 1 * scale);
    else ctx.rect(left, top, 7.2 * scale, 2.6 * scale);
    ctx.stroke();
  }
  const [lx, ly] = at(8, 4.8);
  ctx.fillStyle = warm;
  ctx.globalAlpha = (160 * vis) / 255;
  ctx.beginPath();
  ctx.arc(lx, ly, 1 * scale, 0, Math.PI * 2);
  ctx.fill();
}

function bicycle(
  ctx: CanvasRenderingContext2D,
  place: (x: number, y: number) => XY,
  x: number,
  y: number,
  vis: number,
  warm: string,
  scale: number,
) {
  if (vis <= 0.02) return;
  ctx.strokeStyle = warm;
  ctx.lineWidth = 1;
  ctx.globalAlpha = (212 * vis) / 255;
  for (const k of [0, 2.1]) {
    const [wx, wy] = place(...projectPizza(x + k, y, 0.54));
    ctx.beginPath();
    ctx.arc(wx, wy, 2.35 * scale, 0, Math.PI * 2);
    ctx.stroke();
  }
  const path = [projectPizza(x, y, 0.55), projectPizza(x + 1.12, y, 1.22), projectPizza(x + 2.1, y, 0.55)].map(([px, py]) =>
    place(px, py),
  );
  ctx.globalAlpha = (215 * vis) / 255;
  ctx.beginPath();
  path.forEach((point, i) => (i ? ctx.lineTo(point[0], point[1]) : ctx.moveTo(point[0], point[1])));
  ctx.stroke();
  const [hx, hy] = place(...projectPizza(x + 1.25, y, 2.32));
  ctx.fillStyle = warm;
  ctx.globalAlpha = (200 * vis) / 255;
  ctx.beginPath();
  ctx.arc(hx, hy, 1.45 * scale, 0, Math.PI * 2);
  ctx.fill();
}

function dust(
  ctx: CanvasRenderingContext2D,
  samples: PizzaSample[],
  place: (x: number, y: number) => XY,
  gray: string,
  t: number,
  start: number,
  delay: number,
  lifeBase: number,
  sway: number,
  seedMul: number,
) {
  if (t <= start) return;
  ctx.fillStyle = gray;
  for (const sample of samples) {
    const age = t - start - sample.seed * delay;
    const life = lifeBase + 1.26 * sample.seed;
    if (age <= 0 || age >= life) continue;
    const fade = 1 - age / life;
    const [x, y] = place(
      sample.x + sample.vx * age + sway * Math.sin(age * 4 + sample.seed * seedMul) * age,
      sample.y - sample.vy * age,
    );
    ctx.globalAlpha = (fade * (63 + 137 * sample.seed)) / 255;
    ctx.fillRect(x, y, 1, 1);
  }
}

export function drawPizza(ctx: CanvasRenderingContext2D, scene: PizzaScene, t: number, ratio = 1) {
  const { view, dark, points, routes, shops, fills, pentagon, shopDust, pentagonDust, road, fit, copy } = scene;
  const place = (x: number, y: number) => placePizza(fit, x, y);
  const rgb = ink(dark);
  const gray = `rgb(${rgb})`;
  const warmRgb = amber(dark);
  const warm = `rgb(${warmRgb})`;
  const scale = fit.scale;
  drawAtlas(ctx, view, dark, points, routes, t, ratio);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, view.width, view.height);
  for (const box of copy) {
    const pad = 6;
    ctx.rect(box.left - pad, box.top - pad, box.right - box.left + pad * 2, box.bottom - box.top + pad * 2);
  }
  ctx.clip("evenodd");
  ctx.setTransform(ratio * view.scale, 0, 0, ratio * view.scale, ratio * view.left, ratio * view.top);
  ctx.lineCap = "butt";
  ctx.lineJoin = "miter";

  const pulse = S(0.25, 0.68, t) * (1 - S(1.52, 2.7, t));
  if (pulse > 0.015) {
    ctx.strokeStyle = warm;
    ctx.lineWidth = 1;
    for (let k = 0; k < 3; k++) {
      const u = (t - 0.3 - k * 0.18) / 1.46;
      if (u <= 0 || u >= 1) continue;
      const radius = 3 + 27 * u;
      ctx.globalAlpha = ((220 * (1 - u) * pulse) / 255);
      ctx.beginPath();
      ctx.arc(WASHINGTON.x, WASHINGTON.y, radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = warm;
    ctx.globalAlpha = (220 * pulse) / 255;
    ctx.beginPath();
    ctx.arc(WASHINGTON.x, WASHINGTON.y, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const fade = 1 - S(11.82, 13.28, t);
  const lead = S(0.86, 2.3, t);
  const clearX = (fit.copyLeft - 18 - view.left) / view.scale;
  const leader: XY[] = [
    [WASHINGTON.x, WASHINGTON.y],
    [Math.min(WASHINGTON.x - 22, clearX), WASHINGTON.y + 21],
    [Math.min(place(383, 395)[0], clearX), place(383, 395)[1]],
    place(...projectPizza(32, 5, 25)),
  ];
  for (let i = 0; i < leader.length - 1; i++) {
    const portion = Math.max(0, Math.min(1, lead * 3 - i));
    if (!portion) break;
    const a = leader[i];
    const b = leader[i + 1];
    stroke(ctx, a, [lerp(a[0], b[0], portion), lerp(a[1], b[1], portion)], gray, (159 * fade) / 255, 1);
  }

  const build = S(1.66, 4.25, t);
  for (const fill of fills) {
    const lit = S(PIZZA_WARM[fill.shop], PIZZA_WARM[fill.shop] + 0.36, t) * fade;
    if (lit <= 0.02) continue;
    ctx.fillStyle = warm;
    ctx.globalAlpha = (127 * lit) / 255;
    ctx.beginPath();
    fill.polygon.forEach((point, i) => {
      const [x, y] = place(point[0], point[1]);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
    ctx.closePath();
    ctx.fill();
  }
  drawEdges(ctx, shops, place, gray, warm, build, fade, t, true);

  PIZZA_SHOPS.forEach((shop, j) => {
    const age = t - PIZZA_WARM[j];
    if (age <= 0 || age >= 1.35) return;
    const [xx, yy] = place(...projectPizza(shop.x + shop.w * 0.43, 2.4, 0));
    const rr = 3 + (16 * age) / 1.35;
    ctx.strokeStyle = warm;
    ctx.globalAlpha = (140 * (1 - age / 1.35)) / 255;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(xx, yy, rr * scale, rr * 0.38 * scale, 0, 0, Math.PI * 2);
    ctx.stroke();
  });

  (
    [
      [-34, -14, 4.15],
      [35, 12, 4.85],
    ] as const
  ).forEach(([from, to, start], h) => {
    const travel = S(start, start + 1.55, t);
    if (travel <= 0 || t > 7.92) return;
    bicycle(ctx, place, lerp(from, to, travel), -2.5 - h * 2, S(start, start + 0.16, t) * fade, warm, scale);
  });

  dust(ctx, shopDust, place, gray, t, 11.79, 0.69, 0.6, 4, 8);

  const vanish = 1 - S(11.75, 13.45, t);
  const look = S(4.65, 7.3, t);
  for (const edge of pentagon) {
    const rise = S(edge.start, edge.start + 0.27, look);
    if (!rise || vanish <= 0) continue;
    const a = place(edge.a[0], edge.a[1]);
    const b = place(edge.b[0], edge.b[1]);
    stroke(ctx, a, [lerp(a[0], b[0], rise), lerp(a[1], b[1], rise)], gray, (edge.color * vanish) / 255, edge.width);
  }

  const trace = S(4.3, 7.06, t);
  const drawn = Math.min(road.points.length - 1, Math.trunc(trace * (road.points.length - 1)));
  for (let i = 0; i < drawn; i++) {
    const a = place(road.points[i][0], road.points[i][1]);
    const b = place(road.points[i + 1][0], road.points[i + 1][1]);
    stroke(ctx, a, b, gray, (((i % 10 < 6 ? 128 : 46) * vanish) / 255), 1);
    if (i % 3 === 0 && i % 10 < 6) {
      stroke(ctx, [a[0], a[1] + 5 * scale], [b[0], b[1] + 5 * scale], gray, (62 * vanish) / 255, 1);
    }
  }

  for (let i = 0; i < 12; i++) {
    const start = 5.45 + i * 0.255;
    const elapsed = Math.max(0, t - start);
    if (elapsed <= 0 || vanish <= 0) continue;
    const stop = 0.967 - i * 0.019;
    const free = elapsed * 0.34;
    let q = Math.min(stop, free);
    if (free >= stop) q = stop - 0.005 * (0.5 + 0.5 * Math.sin(t * 6.6 - i * 0.66));
    scooter(ctx, road, place, q, S(start, start + 0.18, t) * vanish, free >= stop ? 1 : 0, gray, warm, scale);
  }

  const label = S(6.42, 6.85, t) * vanish;
  if (label > 0.02) {
    const [lx, ly] = place(1221, 559);
    ctx.font = `500 ${12 * scale}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
    ctx.fillStyle = gray;
    ctx.globalAlpha = (220 * label) / 255;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("PENTAGON", lx, ly);
  }

  dust(ctx, pentagonDust, place, gray, t, 11.66, 0.64, 0.52, 3, 11);

  const caption = S(4.32, 4.75, t) * (1 - S(12.23, 13.2, t));
  if (caption > 0.02) {
    const [px, py] = place(69, 582);
    ctx.strokeStyle = gray;
    ctx.globalAlpha = (112 * caption) / 255;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(place(447, 582)[0], py);
    ctx.stroke();
    ctx.font = `500 ${12 * scale}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
    ctx.fillStyle = gray;
    ctx.globalAlpha = (232 * caption) / 255;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(LINE_ONE, px, py + 70 * scale);
    ctx.fillText(LINE_TWO, px, py + 88 * scale);
    const up = S(4.6, 5.85, t);
    ctx.fillStyle = warm;
    for (let j = 0; j < CHART.length; j++) {
      const height = (1 + (CHART[j] - 1) * up) * 4.2;
      ctx.globalAlpha = ((112 + 21 * j) * caption) / 255;
      ctx.fillRect(px + j * 12 * scale, py + (53 - height) * scale, 6 * scale, height * scale);
    }
    ctx.font = `500 ${10 * scale}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
    ctx.fillStyle = gray;
    ctx.globalAlpha = (176 * caption) / 255;
    ctx.fillText(BASELINE, px + 82 * scale, py + 40 * scale);
  }

  ctx.restore();
  ctx.globalAlpha = 1;
}
