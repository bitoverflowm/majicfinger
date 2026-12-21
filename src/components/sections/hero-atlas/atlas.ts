import land from "./land.json";
import { STUDY_H, STUDY_W, geo, type StudyView } from "./projection";
import { pythonRandom } from "./random";

export type AtlasPoint = { x: number; y: number; alpha: number; twin: boolean };
export type RoutePoint = { x: number; y: number; off: number };

type Ring = number[][];
type LandFile = {
  features: {
    geometry: {
      type: string;
      coordinates: Ring[] | Ring[][];
    };
  }[];
};

const coast = land as LandFile;

function polygons(geometry: LandFile["features"][number]["geometry"]) {
  return geometry.type === "Polygon"
    ? [geometry.coordinates as Ring[]]
    : (geometry.coordinates as Ring[][]);
}

function maxLatitude(coordinates: unknown): number {
  if (!Array.isArray(coordinates) || coordinates.length === 0) return -Infinity;
  if (typeof coordinates[0] === "number") return (coordinates as number[])[1];
  let max = -Infinity;
  for (const part of coordinates) max = Math.max(max, maxLatitude(part));
  return max;
}

// Homepage atlas only. Natural Earth land here has no country names, so drop
// polygons that lie entirely south of 60°S: Antarctica and its islands. Tierra
// del Fuego, Tasmania, and New Zealand all reach north of that and stay.
function antarcticaLand(geometry: LandFile["features"][number]["geometry"]) {
  return maxLatitude(geometry.coordinates) < -60;
}

// Rasterize the same Natural Earth land the offline renderer sampled.
export function landMask() {
  const canvas = document.createElement("canvas");
  canvas.width = STUDY_W;
  canvas.height = STUDY_H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, STUDY_W, STUDY_H);
  for (const feature of coast.features) {
    if (antarcticaLand(feature.geometry)) continue;
    for (const rings of polygons(feature.geometry)) {
      rings.forEach((ring, index) => {
        ctx.beginPath();
        ring.forEach(([lon, lat], i) => {
          const [x, y] = geo(lon, lat);
          if (i) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        });
        ctx.closePath();
        ctx.fillStyle = index ? "#000" : "#fff";
        ctx.fill();
      });
    }
  }
  return ctx.getImageData(0, 0, STUDY_W, STUDY_H).data;
}

function occupied(mask: Uint8ClampedArray, x: number, y: number) {
  if (x < 0 || y < 0 || x >= STUDY_W || y >= STUDY_H) return false;
  return mask[(y * STUDY_W + x) * 4] > 127;
}

export function buildAtlas(mask: Uint8ClampedArray, random: ReturnType<typeof pythonRandom>) {
  const points: AtlasPoint[] = [];
  for (let y = 144; y < 672; y += 4) {
    for (let x = 3 + 2 * ((y / 4) % 2); x < STUDY_W - 4; x += 4) {
      if (!occupied(mask, x, y)) continue;
      const flank = Math.min(1, (Math.abs(x - 720) / 395) ** 1.72);
      const edge =
        !occupied(mask, x, y - 4) ||
        !occupied(mask, x, y + 4) ||
        !occupied(mask, x - 3, y) ||
        !occupied(mask, x + 3, y);
      const wave = 0.48 + 0.52 * Math.sin(x * 0.019 + y * 0.043) ** 2;
      const alpha = Math.round(flank * (25 + 48 * wave + 50 * (edge ? 1 : 0)) * random.uniform(0.5, 1.35));
      if (random.random() < 0.88) {
        points.push({ x, y, alpha, twin: edge || alpha > 73 });
      }
    }
  }
  return points;
}

const CHAINS: [number, number][][] = [
  [[-122, 38], [-116, 40], [-96, 42], [-81, 44], [-73, 45]],
  [[-99, 46], [-97, 38], [-91, 33], [-83, 29]],
  [[-76, -6], [-73, -13], [-71, -20], [-67, -28], [-60, -34]],
  [[4.48, 51.92], [5, 50], [16, 48], [27, 46], [39, 43], [49, 42]],
  [[18, 51], [25, 53], [42, 55], [55, 55], [73, 56], [95, 54]],
  [[82, 25], [90, 27], [99, 26], [108, 30], [118, 34]],
];

export function buildRoutes(mask: Uint8ClampedArray) {
  const routes: RoutePoint[] = [];
  for (const chain of CHAINS) {
    const path = chain.map(([lon, lat]) => geo(lon, lat));
    for (let i = 1; i < path.length; i++) {
      const [ax, ay] = path[i - 1];
      const [bx, by] = path[i];
      const steps = Math.max(2, Math.floor(Math.hypot(bx - ax, by - ay) / 2.7));
      for (let step = 0; step < steps; step++) {
        const t = step / steps;
        const x = ax + (bx - ax) * t;
        const y = ay + (by - ay) * t + 1.4 * Math.sin(x * 0.12);
        const px = Math.round(x);
        const py = Math.round(y);
        if (px >= 0 && px < STUDY_W && py >= 0 && py < STUDY_H && occupied(mask, px, py)) {
          routes.push({ x, y, off: routes.length / 29 });
        }
      }
    }
  }
  return routes;
}

export function nearPin(points: AtlasPoint[], ax: number, ay: number, radius = 75) {
  return points.filter((point) => Math.hypot(point.x - ax, point.y - ay) < radius);
}

function smooth(t: number) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

// Soften only the atlas rim so the same ink dissolves into the hero background.
function rimFade(view: StudyView, x: number, y: number) {
  const px = view.left + x * view.scale;
  const py = view.top + y * view.scale;
  const band = Math.max(28, Math.min(view.width, view.height) * 0.07);
  const edge = Math.min(px, py, view.width - px, view.height - py);
  const edgeFade = smooth(edge / band);
  const cx = view.left + (STUDY_W / 2) * view.scale;
  const cy = view.top + (STUDY_H / 2) * view.scale;
  const nx = (px - cx) / (STUDY_W * 0.54 * view.scale);
  const ny = (py - cy) / (STUDY_H * 0.62 * view.scale);
  const limbFade = smooth((1.06 - Math.hypot(nx, ny)) / 0.2);
  return Math.min(edgeFade, limbFade);
}

export function drawAtlas(
  ctx: CanvasRenderingContext2D,
  view: StudyView,
  dark: boolean,
  points: AtlasPoint[],
  routes: RoutePoint[],
  t: number | null,
  ratio = 1,
) {
  const rgb = dark ? "255,255,255" : "0,0,0";
  ctx.save();
  ctx.setTransform(ratio * view.scale, 0, 0, ratio * view.scale, ratio * view.left, ratio * view.top);
  ctx.fillStyle = `rgb(${rgb})`;
  const mobile = view.scale < 0.6;
  const dot = mobile ? Math.max(1, 0.9 / view.scale) : 1;
  const gain = mobile ? 1.85 : 1;
  for (const point of points) {
    const fade = rimFade(view, point.x, point.y);
    ctx.globalAlpha = Math.min(1, (point.alpha * gain * fade) / 255);
    ctx.fillRect(point.x, point.y, dot, dot);
    if (point.twin) {
      ctx.globalAlpha = Math.min(1, (point.alpha * 0.53 * gain * fade) / 255);
      ctx.fillRect(point.x + dot, point.y, dot, dot);
    }
  }
  for (const route of routes) {
    const pulse = t === null ? 0 : Math.max(0, Math.sin(t * 0.87 - route.off * 0.85)) ** 6;
    const flank = Math.min(1, Math.abs(route.x - 720) / 320);
    const alpha = flank * (39 + 141 * pulse);
    const fade = rimFade(view, route.x, route.y);
    ctx.globalAlpha = Math.min(1, (alpha * gain * fade) / 255);
    ctx.fillRect(route.x, route.y, dot, dot);
    if (pulse > 0.55) {
      ctx.globalAlpha = (alpha * 0.4 * fade) / 255;
      ctx.fillRect(route.x + dot, route.y, dot, dot);
    }
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}
