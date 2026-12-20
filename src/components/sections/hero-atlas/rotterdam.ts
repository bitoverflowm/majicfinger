import { port } from "./port";
import { smoothstep as ease, type PortLayout } from "./projection";

type Dot = { x: number; y: number; width: number; alpha: number };
export type AtlasPatch = {
  ctx: CanvasRenderingContext2D;
  layout: PortLayout;
  ratio: number;
  left: number;
  size: number;
  points: Dot[];
  pointColor: string;
  dark: boolean;
};

const night = { wire: "#70b4ed", particle: "#aad9ff", signal: "#ff7062" };
const day = { wire: "#1a579a", particle: "#103c6c", signal: "#ac3034" };

// One reversible, orthographic camera. The atlas itself never sees this transform.
export function cameraAt({ pinX, pinY, copyRight, targetX, targetY, scale }: PortLayout, t: number) {
  const back = ease(7.5, 9.55, t);
  const push = ease(1.04, 3.2, t) * (1 - back);
  const azimuth = -0.58 + 0.16 * ease(3.1, 7.6, t);
  // On laptops bow the path slightly right so the first lift clears the headline.
  const clearance = Math.max(0, copyRight + 36 - pinX) * 3 * push * (1 - push);
  return {
    x: pinX + (targetX - pinX) * push + clearance,
    y: pinY + (targetY - pinY) * push,
    zoom: scale * (0.032 + 0.968 * push),
    tilt: 0.95 - 0.31 * push,
    cos: Math.cos(azimuth),
    sin: Math.sin(azimuth),
    build: ease(1.6, 5, t),
    travel: 3.2 * ease(3.6, 7.2, t),
    lift: 3.5 * ease(4.9, 7.1, t),
    push,
    back,
  };
}

type Camera = ReturnType<typeof cameraAt>;

function coastline(patch: AtlasPatch, camera: Camera, t: number) {
  const { ctx, layout, ratio, size, points, pointColor } = patch;
  const { pinX, pinY } = layout;
  const radius = 54 * camera.zoom + 38;
  const waveScale = Math.min(1, layout.scale / 5.53);
  ctx.fillStyle = pointColor;
  for (const point of points) {
    const x = point.x / ratio;
    const y = point.y / ratio;
    // The second line of the real headline sits just below the North Sea.
    const free = 1 - ease(pinY + 16, pinY + 29, y) * (1 - ease(layout.copyRight + 12, layout.copyRight + 28, x));
    const range = ((x - camera.x) ** 2 + (1.4 * (y - camera.y)) ** 2) / (radius * radius);
    let alpha = point.alpha * (1 - 0.96 * free * camera.push * (1 - ease(0.34, 1.1, range)));
    let move = 0;
    const dx = x - pinX;
    const dy = y - pinY;
    if (t < 2.6 && dx * dx + dy * dy < 76 ** 2) {
      const distance = Math.hypot(dx, dy);
      const front = distance / waveScale;
      const age = t - 0.43 - front / 72;
      const crest = ease(-0.13, 0, age) * (1 - ease(0, 0.18, age));
      const echo = ease(0.32, 0.48, age) * (1 - ease(0.48, 0.73, age));
      const settle = ease(0.04, 0.2, age) * (1 - ease(0.2, 0.33 + point.alpha * 0.5, age));
      const falloff = free * (1 - ease(38, 76, front));
      move = (crest - settle * 0.42 + echo * 0.36) * falloff * 2.6 / Math.max(1, distance);
      alpha += (1 - alpha) * (crest + echo * 0.45) * falloff;
    }
    ctx.globalAlpha = alpha;
    ctx.fillRect(point.x + dx * move * ratio, point.y + dy * move * ratio, point.width, size);
  }
}

function ping(ctx: CanvasRenderingContext2D, { pinX, pinY, scale }: PortLayout, color: string, t: number) {
  const first = ease(0.36, 0.63, t) * (1 - ease(2.3, 3.2, t));
  const returning = ease(8.83, 9.33, t) * (1 - ease(9.37, 9.75, t));
  const strength = first + returning * 0.65;
  if (!strength) return;
  ctx.fillStyle = ctx.strokeStyle = color;
  ctx.lineWidth = 0.9;
  const phase = returning ? 9.7 - t : t;
  for (let age = phase; age >= 0; age -= 0.76) {
    if (age > 1.43) continue;
    const radius = (5.5 + 31 * age) * Math.min(1, scale / 5.53);
    ctx.globalAlpha = strength * ease(0, 0.09, age) * (1 - ease(0.3, 1.43, age)) * 0.82;
    ctx.beginPath();
    ctx.arc(pinX, pinY, radius, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.globalAlpha *= ease(0.6, 0.78, age) * 0.42;
    ctx.beginPath();
    ctx.arc(pinX, pinY, radius - 2.6, 0, 2 * Math.PI);
    ctx.stroke();
  }
  ctx.globalAlpha = strength;
  ctx.beginPath();
  ctx.arc(pinX, pinY, 2 + strength * 3, 0, 2 * Math.PI);
  ctx.fill();
}

function harbour(patch: AtlasPatch, camera: Camera, t: number) {
  const { ctx, layout } = patch;
  const { zoom, cos, sin, tilt, push, back, build, travel, lift } = camera;
  const colors = patch.dark ? night : day;
  const dust = ease(1.04, 1.3, t) * (1 - ease(8.1, 9.53, t));
  const focus = Math.min(1, push * 1.45) * (1 - back) * (1 - 0.44 * ease(0.15, 0.65, back));
  // Project in CSS pixels; the device ratio applies to the strokes as well.
  const xx = zoom * cos;
  const xy = -zoom * sin;
  const yx = xy * tilt;
  const yy = -xx * tilt;
  const yz = -zoom * 0.86;

  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const part of port) {
    const { kind, phase, move } = part;
    const x = camera.x + (move === "ship" ? xx * travel : 0);
    const y = camera.y + (move === "ship" ? yx * travel : 0);
    const line = ease(phase - 0.15, phase + 0.15, build) * focus;
    const loose = 1 - ease(phase - 0.22, phase + 0.15, build) * (1 - ease(0.2, 0.82, back));
    const drift = loose * (1.4 + 11 * push) * (phase < 0.3 ? 0.32 : 1);
    const tone = kind === "signal" ? colors.signal : colors.wire;
    ctx.fillStyle = kind === "signal" ? tone : colors.particle;
    ctx.beginPath();
    for (const { a, b, samples } of part.edges) {
      const ax = x + xx * a[0] + xy * a[1];
      const ay = y + yx * a[0] + yy * a[1] + yz * (a[2] + (move === "load" ? lift : 0));
      const bx = x + xx * b[0] + xy * b[1];
      const by = y + yx * b[0] + yy * b[1] + yz * (b[2] + (move === "load" || move === "cable" ? lift : 0));
      // Water guides can run further left than the quay. Shorten the actual
      // segment so neither its dashes nor its sampled points cross the copy.
      const start = kind === "water" ? Math.max(0, (layout.copyRight + 14 - ax) / (bx - ax)) : 0;
      if (start >= 1) continue;
      if (line) {
        if (kind !== "quay" || a === part.edges[0].a) {
          ctx.moveTo(ax + (bx - ax) * start, ay + (by - ay) * start);
        }
        ctx.lineTo(bx, by);
      }
      for (const { along, dx, dy, strength } of samples) {
        const water = kind === "water";
        const spark = strength > (water ? 0.987 : 0.995);
        const settled = spark ? 0.82 : !water && strength > 0.86 ? 0.52 : 0;
        if (along < start || (!loose && !settled)) continue;
        const density = ease(0.89 - push, 1.04 - push, strength);
        const opacity = settled * (1 - loose) + loose * (0.2 + strength * 0.34);
        const size = spark ? 1 + line * (water ? 1.8 : 0.8) : 1;
        ctx.globalAlpha = dust * density * opacity * (0.44 + push * 0.56);
        ctx.fillRect(ax + (bx - ax) * along + dx * drift - size / 2,
          ay + (by - ay) * along + dy * drift - size / 2, size, size);
      }
    }
    if (!line) continue;
    if (kind === "quay") {
      ctx.fillStyle = tone;
      ctx.globalAlpha = 0.05 * line * ease(0.4, 0.72, build);
      ctx.fill();
    }
    if (kind === "water") ctx.setLineDash([7, 8]);
    ctx.lineWidth = part.width * (0.65 + 0.35 * zoom / 5.53);
    ctx.globalAlpha = part.opacity * line;
    ctx.strokeStyle = tone;
    ctx.stroke();
    if (kind === "water") ctx.setLineDash([]);
  }
}

export function drawRotterdam(patch: AtlasPatch, seconds: number) {
  const { ctx, layout, left, ratio, dark } = patch;
  const camera = cameraAt(layout, seconds);
  // Redraw only the right-hand strip. The resting map outside it stays untouched.
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, 0, ctx.canvas.width - left, ctx.canvas.height);
  ctx.clip();
  ctx.clearRect(left, 0, ctx.canvas.width - left, ctx.canvas.height);
  coastline(patch, camera, seconds);
  ctx.scale(ratio, ratio);
  if (camera.push) harbour(patch, camera, seconds);
  ping(ctx, layout, dark ? night.signal : day.signal, seconds);
  ctx.restore();
}
