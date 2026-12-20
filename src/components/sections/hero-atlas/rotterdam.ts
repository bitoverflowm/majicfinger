import type { AtlasPoint, RoutePoint } from "./atlas";
import { buildPort, drop, type Edge, type Sample, type XYZ } from "./port";
import { drawAtlas } from "./atlas";
import { ROTTERDAM, lerp, placePort, portBounds, project, smoothstep as S, type PortFit, type StudyView } from "./projection";
import { pythonRandom } from "./random";

export type Scene = {
  view: StudyView;
  dark: boolean;
  points: AtlasPoint[];
  near: AtlasPoint[];
  routes: RoutePoint[];
  edges: Edge[];
  samples: Sample[];
  fit: PortFit;
};

const RED = "#E63946";
const CAPTION = "RTM / ROTTERDAM SHIPPING DISRUPTION";

function ink(dark: boolean) {
  return dark ? "255,255,255" : "0,0,0";
}

function roleGain(role: Edge["role"]) {
  if (role === "primary") return 1;
  if (role === "secondary") return 0.62;
  return 0.42;
}

export function finishScene(
  random: ReturnType<typeof pythonRandom>,
  view: StudyView,
  dark: boolean,
  points: AtlasPoint[],
  near: AtlasPoint[],
  routes: RoutePoint[],
  fit: PortFit,
): Scene {
  const { edges, samples } = buildPort(random);
  return { view, dark, points, near, routes, edges, samples, fit };
}

function transformPoint(point: XYZ, group: number, t: number, upper: boolean): XYZ {
  let [x, y, z] = point;
  if (group === 1 || group === 2 || group === 3 || group === 5 || group === 6) {
    let px = 0;
    let py = 0;
    let pz = 0;
    let ang = 0;
    if (group === 1) {
      const q = S(5.2, 6.8, t);
      px = -2 + 3 * S(3.4, 5.3, t) + 2.4 * q;
      py = -12 + 1.8 * q;
      ang = 0.04 + 0.34 * q;
    } else if (group === 2) {
      const q = S(4.5, 6.7, t);
      px = -21 + 6 * q;
      py = -19 - 3 * q;
      ang = -0.13 * q;
    } else if (group === 3) {
      const q = S(4.7, 7, t);
      px = -29 + 7 * q;
      py = -27 - q;
      ang = -0.09 * q;
    } else {
      const q = S(group === 5 ? 5.1 : 5.36, group === 5 ? 5.73 : 6.1, t);
      px = -6.05 + (group === 5 ? 2.7 : 1.2) * q;
      py = group === 5 ? -4 + 5.6 * q : -3.8 + 8 * q;
      pz = drop(t, group === 5 ? 5.1 : 5.36, group === 5 ? 6.2 : 5.6);
      ang = (group === 5 ? 0.3 : -0.45) * q;
      const start = group === 5 ? 5.1 : 5.36;
      const u = Math.max(0, t - start);
      const hit = Math.sqrt((group === 5 ? 6.2 : 5.6) / 19);
      const pitch =
        0.36 * S(0, hit * 0.76, u) * (1 - S(hit, hit + 0.25, u)) +
        0.1 * Math.exp(-14 * Math.max(0, u - hit)) * Math.sin(Math.max(0, u - hit) * 36);
      const rx = x * Math.cos(pitch) - z * Math.sin(pitch);
      const rz = x * Math.sin(pitch) + z * Math.cos(pitch);
      x = rx;
      z = rz;
    }
    const rx = x * Math.cos(ang) - y * Math.sin(ang) + px;
    const ry = x * Math.sin(ang) + y * Math.cos(ang) + py;
    x = rx;
    y = ry;
    z += pz;
  }
  if (!upper && group === 4) {
    const age = Math.max(0, t - 5.1);
    z += 4 * S(5.1, 5.75, t) + 0.85 * Math.exp(-5.7 * age) * Math.sin(21 * age);
  }
  return [x, y, z];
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

export function drawRotterdam(ctx: CanvasRenderingContext2D, scene: Scene, t: number, ratio = 1) {
  const { view, dark, points, near, routes, edges, samples, fit } = scene;
  const at = (x: number, y: number, z: number) => placePort(fit, ...project(x, y, z));
  const rgb = ink(dark);
  const gray = `rgb(${rgb})`;
  drawAtlas(ctx, view, dark, points, routes, t, ratio);

  ctx.save();
  ctx.setTransform(ratio * view.scale, 0, 0, ratio * view.scale, ratio * view.left, ratio * view.top);
  ctx.lineCap = "butt";
  ctx.lineJoin = "miter";

  const ping = S(0.2, 0.5, t) * (1 - S(1.5, 2.7, t));
  if (ping > 0.01) {
    const radius = 7 + 64 * S(0.42, 1.5, t);
    const wave = ping * (1 - S(0.82, 1.7, t));
    ctx.strokeStyle = gray;
    ctx.globalAlpha = (107 * wave) / 255;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(ROTTERDAM.x, ROTTERDAM.y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = gray;
    ctx.globalAlpha = (238 * ping) / 255;
    ctx.beginPath();
    ctx.arc(ROTTERDAM.x, ROTTERDAM.y, 2.5, 0, Math.PI * 2);
    ctx.fill();
    for (const point of near) {
      const lift = Math.max(0, 1 - Math.abs(Math.hypot(point.x - ROTTERDAM.x, point.y - ROTTERDAM.y) - radius) / 9) * wave;
      if (lift <= 0.08) continue;
      ctx.globalAlpha = Math.min(255, point.alpha + 147 * lift) / 255;
      ctx.beginPath();
      ctx.arc(point.x, point.y - lift * 1.9, 0.46, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const build = S(1.43, 4.62, t);
  const diss = S(7.75, 9.95, t);
  const dock = at(-35, 0, 0);
  const lead = S(0.78, 2.18, t);
  const route: [number, number][] = [
    [ROTTERDAM.x, ROTTERDAM.y],
    [ROTTERDAM.x + 25, ROTTERDAM.y + 23],
    [ROTTERDAM.x + 37, ROTTERDAM.y + 61],
    placePort(fit, dock[0] - 27, dock[1] - 20),
    dock,
  ];
  let left = lead * route.slice(1).reduce((sum, point, i) => sum + Math.hypot(point[0] - route[i][0], point[1] - route[i][1]), 0);
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1];
    const b = route[i];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const portion = Math.min(1, left / length);
    if (portion <= 0) break;
    stroke(ctx, a, [lerp(a[0], b[0], portion), lerp(a[1], b[1], portion)], gray, ((portion < 1 ? 212 : 122) * (1 - diss)) / 255, 1);
    left -= length;
  }

  const drawn: { a: [number, number]; b: [number, number]; reveal: number }[] = [];
  if (t > 0.76 && t < 10.6) {
    edges.forEach((edge, index) => {
      const raw = Math.max(0, Math.min(1, (build - edge.phase + 0.08) / 0.2));
      const reveal = raw * raw * (3 - 2 * raw);
      const start = transformPoint(edge.a, edge.group, t, true);
      const end = transformPoint(edge.b, edge.group, t, false);
      const a = at(...start);
      const b = at(...end);
      drawn[index] = { a, b, reveal };
      if (reveal < 0.01) return;
      const fade = S(981, 1040, Math.min(a[0], b[0]));
      const erase = 1 - S(0, 0.91, diss + (index % 19) / 80);
      const strength = reveal * fade * erase;
      if (strength <= 0.008) return;
      const tip: [number, number] = [lerp(a[0], b[0], reveal), lerp(a[1], b[1], reveal)];
      const alert =
        edge.group === 5 || edge.group === 6
          ? S(edge.group === 5 ? 4.78 : 5.01, edge.group === 5 ? 5.03 : 5.3, t)
          : 0;
      const color = alert > 0.01 ? RED : gray;
      const alpha = alert > 0.01 ? alert * strength : (edge.color * strength * roleGain(edge.role)) / 255;
      stroke(ctx, a, tip, color, alpha, alert > 0.01 ? (edge.group === 5 ? 2 : 1) : edge.width);
    });

    if (t > 4 && diss < 0.7) {
      for (let i = 0; i < 2; i++) {
        const move = S(5.72 + i * 0.15, 6.58 + i * 0.15, t);
        const x = 1 + i * 3.5 + move * (4.6 + i);
        const y = 4 + i * 1.6 + move * 1.5;
        const joints = [
          [x, y, 0],
          [x, y, 1.35],
          [x, y, 1.75],
          [x - 0.22, y, 1.05],
          [x + 0.24, y, 1.05],
          [x - 0.2 - 0.14 * Math.sin(26 * t) * move, y, 0],
          [x + 0.2 + 0.14 * Math.sin(26 * t) * move, y, 0],
        ].map((point) => at(point[0], point[1], point[2]));
        const body = (190 * S(4, 4.4, t) * (1 - diss)) / 255;
        const red = S(5.57 + i * 0.13, 5.86 + i * 0.13, t) * (1 - diss);
        ctx.fillStyle = red > 0.02 ? RED : gray;
        ctx.globalAlpha = red > 0.02 ? (244 * red) / 255 : body;
        ctx.beginPath();
        ctx.arc(joints[2][0], joints[2][1], red > 0.02 ? 1.35 : 1.2, 0, Math.PI * 2);
        ctx.fill();
        for (const [from, to] of [
          [0, 1],
          [1, 3],
          [1, 4],
          [0, 5],
          [0, 6],
        ] as const) {
          stroke(ctx, joints[from], joints[to], red > 0.02 ? RED : gray, red > 0.02 ? red : body, red > 0.02 && from === 0 && to === 1 ? 2 : 1);
        }
      }
    }

    const wakes: [number, number][] = [
      [-4, -13],
      [-21 + 6 * S(4.5, 6.7, t), -19 - 3 * S(4.5, 6.7, t)],
      [-29 + 7 * S(4.7, 7, t), -27],
    ];
    const wake = (85 * S(4.3, 4.95, t) * (1 - S(6.35, 7.5, t)) * (1 - diss)) / 255;
    if (wake > 0) {
      for (const [x, y] of wakes) {
        for (const side of [-1, 1]) {
          ctx.strokeStyle = gray;
          ctx.globalAlpha = wake;
          ctx.lineWidth = 1;
          ctx.beginPath();
          for (let j = 0; j < 6; j++) {
            const point = at(x - 7 - j * 1.4, y + side * (1.4 + j * 0.26), 0);
            if (j) ctx.lineTo(point[0], point[1]);
            else ctx.moveTo(point[0], point[1]);
          }
          ctx.stroke();
        }
      }
    }

    if ((build > 0.06 && build < 0.98) || t > 7.65) {
      for (const sample of samples) {
        const edge = drawn[sample.edge];
        if (!edge) continue;
        let x = lerp(edge.a[0], edge.b[0], sample.along);
        let y = lerp(edge.a[1], edge.b[1], sample.along);
        let value = 0;
        if (t > 7.65) {
          const age = Math.max(0, t - (7.65 + sample.life * 0.78));
          const fade = Math.max(0, Math.min(1, 1 - age / (0.56 + sample.driftY * 1.48)));
          if (age <= 0 || fade <= 0.035 || x <= 1010) continue;
          x += age * (sample.driftX - 0.42) * 47 + Math.sin(age * 4 + sample.driftY * 11) * age * 8;
          y -= age * (8 + sample.spark * 35);
          value = fade * (86 + 160 * sample.driftY) * (0.62 + 0.38 * Math.sin(age * 3 + sample.life) ** 2);
        } else {
          const light = S(1.75, 2.32, t) * (1 - S(3.7, 4.66, t));
          const spread = (1 - edge.reveal) * 12;
          x += (sample.driftX - 0.5) * spread;
          y += (sample.driftY - 0.5) * spread;
          if (edge.reveal <= 0.05 || x <= 1020) continue;
          value = (65 + 150 * sample.driftY) * light * edge.reveal;
        }
        if (value < 4) continue;
        ctx.fillStyle = gray;
        ctx.globalAlpha = value / 255;
        ctx.fillRect(x, y, 1, 1);
        if (sample.spark > 0.977) {
          ctx.globalAlpha = (value * 0.55) / 255;
          ctx.fillRect(x + 1, y, 1, 1);
        }
      }
    }
  }

  ctx.restore();

  if (t > 3.8 && t < 9.5) {
    const alpha = S(3.8, 4.55, t) * (1 - S(8.45, 9.4, t));
    const port = portBounds(view, fit);
    const cx = (port.left + port.right) / 2;
    const cy = Math.min(view.height - 16, port.bottom + 18);
    ctx.save();
    ctx.font = `400 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
    ctx.fillStyle = dark ? "#f4f4f4" : "#1a1a1a";
    ctx.globalAlpha = alpha;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if ("letterSpacing" in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "0.08em";
    ctx.fillText(CAPTION, cx, cy);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}
