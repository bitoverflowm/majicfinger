import { pythonRandom } from "./random";

export type XYZ = [number, number, number];

export type MandalayEdge = {
  a: XYZ;
  b: XYZ;
  phase: number;
  color: number;
  sway: number;
  width: number;
};

export type MandalaySample = {
  edge: number;
  along: number;
  life: number;
  driftY: number;
  driftX: number;
  spark: number;
};

type Random = ReturnType<typeof pythonRandom>;

const XS = 27;
const YS = 20;
const OX = -4;
const OY = -1.4;

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function arange(start: number, stop: number, step: number) {
  const values: number[] = [];
  const count = Math.ceil((stop - start) / step - 1e-12);
  for (let i = 0; i < count; i++) {
    const value = start + i * step;
    if (step > 0 ? value < stop : value > stop) values.push(value);
  }
  return values;
}

function linspace(start: number, stop: number, count: number) {
  if (count === 1) return [start];
  return Array.from({ length: count }, (_, i) => start + ((stop - start) * i) / (count - 1));
}

export function river(y: number) {
  return -5 + 5.1 * Math.sin(y * 0.095 + 0.69);
}

export function elev(x: number, y: number) {
  let ridge = 8 * Math.exp(-(((x + 18) / 10.8) ** 2) - ((y - 7) / 18) ** 2);
  ridge += 4.4 * Math.exp(-(((x - 17) / 10.5) ** 2) - ((y - 8) / 18.7) ** 2);
  ridge += 1.6 * Math.sin(x * 0.32 + y * 0.18) * Math.cos(y * 0.31);
  const flat = 0.8 + ridge;
  const r = Math.abs(x - river(y));
  return r > 2.1 ? Math.max(-0.25, flat - 2.65 * Math.exp(-((r / 3.8) ** 2))) : -0.4;
}

export const MANDALAY_EPICENTER: XYZ = [OX, OY, elev(OX, OY)];

// Geometry, phases, colors, and sway flags follow mandalay.py. Seed 770.
export function buildMandalay(random: Random = pythonRandom(770)) {
  const edges: MandalayEdge[] = [];

  const edge = (a: XYZ, b: XYZ, phase: number, color: number, sway = 0, width = 1) => {
    edges.push({ a, b, phase, color, sway, width });
  };

  const path = (points: XYZ[], phase: number, color: number, sway = 0, width = 1) => {
    for (let i = 1; i < points.length; i++) edge(points[i - 1], points[i], phase, color, sway, width);
  };

  const zpt = (x: number, y: number): XYZ => [x, y, elev(x, y)];

  for (const x of arange(-XS, XS + 1, 2)) {
    for (const j of arange(-YS, YS, 1.9)) {
      const y0 = j;
      const y1 = Math.min(YS, j + 1.9);
      if (Math.abs(x - river((y0 + y1) / 2)) < 2.4) continue;
      edge(zpt(x, y0), zpt(x, y1), 0.19 + (x + XS) * 0.0025, Math.trunc(x) % 6 ? 76 : 119);
    }
  }
  for (const y of arange(-YS, YS + 1, 2)) {
    for (const j of arange(-XS, XS, 1.8)) {
      const x0 = j;
      const x1 = Math.min(XS, j + 1.8);
      if (Math.abs((x0 + x1) / 2 - river(y)) < 2.4) continue;
      edge(zpt(x0, y), zpt(x1, y), 0.21 + (y + YS) * 0.002, Math.trunc(y) % 6 ? 72 : 111);
    }
  }

  const border: [number, number][] = [
    [-XS, -YS],
    [XS, -YS],
    [XS, YS],
    [-XS, YS],
    [-XS, -YS],
  ];
  for (let i = 1; i < border.length; i++) {
    const [x0, y0] = border[i - 1];
    const [x1, y1] = border[i];
    const top: XYZ[] = [];
    for (let k = 0; k < 26; k++) top.push(zpt(lerp(x0, x1, k / 25), lerp(y0, y1, k / 25)));
    path(top, 0.1, 163, 0, 2);
    path(
      top.map(([x, y, z]) => [x, y, z - 2.5]),
      0.13,
      83,
    );
    for (let k = 0; k < top.length; k += 5) {
      const [x, y, z] = top[k];
      edge([x, y, z], [x, y, z - 2.5], 0.17, 91);
    }
  }

  for (const side of [-1, 1]) {
    path(
      linspace(-YS, YS, 55).map((y) => zpt(river(y) + side * 2.6, y)),
      0.25,
      167,
    );
  }

  const box = (x: number, y: number, w: number, d: number, h: number, phase: number, color: number) => {
    const z = elev(x + w / 2, y + d / 2);
    const base: XYZ[] = [
      [x, y, z],
      [x + w, y, z],
      [x + w, y + d, z],
      [x, y + d, z],
    ];
    const top: XYZ[] = base.map(([px, py]) => [px, py, z + h]);
    path([...base, base[0]], phase, color - 30, 1);
    path([...top, top[0]], phase + 0.06, color, 1);
    for (let i = 0; i < 4; i++) edge(base[i], top[i], phase + 0.04, color, 1);
    if (h > 2.55) {
      path(
        [...base, base[0]].map(([px, py]) => [px, py, z + h * 0.55]),
        phase + 0.08,
        Math.max(30, color - 62),
        1,
      );
    }
  };

  for (let j = 0; j < 34; j++) {
    const x = 2.8 + (j % 7) * 2.6 + random.uniform(-0.35, 0.3);
    const y = -13 + Math.floor(j / 7) * 4.8 + random.uniform(-0.2, 0.72);
    if (Math.abs(x - river(y)) < 4.2) continue;
    box(
      x,
      y,
      1.6 + random.random() * 0.95,
      1.24 + random.random() * 0.68,
      1.25 + random.random() * 3.65,
      0.49 + j * 0.003,
      112 + random.randint(10, 56),
    );
  }

  const pagoda = (x: number, y: number, s: number, phase: number) => {
    const z = elev(x, y);
    const rads = [3.4, 2.75, 2.31, 1.68, 1.23, 0.78, 0.33, 0.07];
    const heights = [0.12, 0.6, 1.12, 1.95, 2.8, 4.06, 5.62, 7];
    const rings = rads.map((r, j) =>
      Array.from({ length: 8 }, (_, i) => {
        const angle = (Math.PI * 2 * i) / 8;
        return [x + s * r * Math.cos(angle), y + s * r * Math.sin(angle), z + s * heights[j]] as XYZ;
      }),
    );
    rings.forEach((ring, j) => {
      path([...ring, ring[0]], phase + j * 0.026, j % 2 ? 190 : 222, 1);
      if (!j) return;
      for (let i = 0; i < 8; i++) edge(rings[j - 1][i], ring[i], phase + j * 0.026, 174, 1);
    });
  };
  pagoda(-15.7, 4.9, 1, 0.45);
  pagoda(-20.8, 11.9, 0.64, 0.51);

  const a = -10.7;
  const b = 6.8;
  const y = -6;
  const z = 2.15;
  for (const d of [-0.85, 0.85]) edge([a, y + d, z], [b, y + d, z], 0.43, 216, 1, 2);
  for (let j = 0; j < 8; j++) {
    const x = lerp(a, b, j / 7);
    edge([x, y - 0.85, z], [x, y + 0.85, z], 0.48, 134, 1);
    if (j === 1 || j === 3 || j === 5) edge([x, y, elev(x, y)], [x, y, z], 0.52, 179, 1);
  }

  const samples: MandalaySample[] = [];
  edges.forEach((item, index) => {
    if (item.color < 70) return;
    const count = 1 + (item.color > 150 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      samples.push({
        edge: index,
        along: random.random(),
        life: random.random(),
        driftY: random.random(),
        driftX: random.random(),
        spark: random.random(),
      });
    }
  });

  return { edges, samples };
}
