import { pythonRandom } from "./random";

export type XYZ = [number, number, number];

export type CubaEdge = {
  a: XYZ;
  b: XYZ;
  phase: number;
  color: number;
  width: number;
};

export type CubaSample = {
  edge: number;
  along: number;
  life: number;
  driftY: number;
  driftX: number;
};

export type LandPoint = { x: number; y: number; z: number; tone: number };

type Random = ReturnType<typeof pythonRandom>;

const COAST: [number, number][] = [
  [-84.97, 21.91],
  [-84.33, 22.19],
  [-83.87, 22.52],
  [-83.49, 22.89],
  [-82.88, 23.0],
  [-82.38, 23.14],
  [-81.98, 23.17],
  [-81.32, 23.14],
  [-80.97, 23.04],
  [-80.68, 22.87],
  [-79.97, 22.87],
  [-79.44, 22.53],
  [-78.97, 22.46],
  [-78.48, 22.26],
  [-77.99, 21.92],
  [-77.26, 21.56],
  [-76.75, 21.35],
  [-76.48, 21.21],
  [-76.05, 21.12],
  [-75.65, 20.64],
  [-75.23, 20.64],
  [-74.78, 20.45],
  [-74.3, 20.12],
  [-74.09, 20.07],
  [-74.53, 19.93],
  [-75.09, 19.91],
  [-75.57, 19.88],
  [-76.22, 19.93],
  [-77.1, 19.83],
  [-77.74, 19.86],
  [-77.51, 20.21],
  [-77.14, 20.39],
  [-77.31, 20.63],
  [-77.98, 20.72],
  [-78.65, 20.87],
  [-79.22, 21.42],
  [-79.88, 21.6],
  [-80.47, 22.02],
  [-81.04, 22.18],
  [-81.27, 22.02],
  [-81.74, 22.12],
  [-82.08, 22.65],
  [-82.52, 22.65],
  [-83.04, 22.35],
  [-83.66, 22.11],
  [-84.29, 21.94],
  [-84.97, 21.91],
];

const ISLE_KEY: [number, number][] = [
  [-83.18, 21.62],
  [-83.04, 21.85],
  [-82.8, 21.93],
  [-82.54, 21.65],
  [-82.68, 21.45],
  [-83.0, 21.42],
  [-83.18, 21.62],
];

export function loc(lon: number, lat: number, z = 0): XYZ {
  return [(lon + 80.1) * 6.08, (lat - 21.25) * 6, z];
}

export const HAVANA = loc(-82.36, 23.12);
export const GUANTANAMO_LOCAL = loc(-75.15, 19.93);

function dist(a: XYZ, b: XYZ) {
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
}

// CPython round() uses bankers' rounding at .5, which the sample counts follow.
function pyRound(value: number) {
  const floor = Math.floor(value);
  const frac = value - floor;
  if (frac > 0.5) return floor + 1;
  if (frac < 0.5) return floor;
  return floor % 2 === 0 ? floor : floor + 1;
}

function inside(x: number, y: number, ring: XYZ[]) {
  let hit = false;
  for (let i = 1; i < ring.length; i++) {
    const [u, v] = ring[i - 1];
    const [w, z] = ring[i];
    if (v > y !== z > y && x < ((w - u) * (y - v)) / (z - v) + u) hit = !hit;
  }
  return hit;
}

// Geometry, phases, and colors follow cuba.py. Seed 883 is the island scatter.
export function buildCuba(random: Random = pythonRandom(883)) {
  const edges: CubaEdge[] = [];
  const isle = COAST.map(([lon, lat]) => loc(lon, lat));
  const other = ISLE_KEY.map(([lon, lat]) => loc(lon, lat));

  const edge = (a: XYZ, b: XYZ, phase: number, color: number, width = 1) => {
    edges.push({ a, b, phase, color, width });
  };
  const path = (points: XYZ[], phase: number, color: number, width = 1) => {
    for (let i = 1; i < points.length; i++) edge(points[i - 1], points[i], phase, color, width);
  };
  const cube = (x: number, y: number, z: number, w: number, d: number, h: number, phase: number, color: number) => {
    const base: XYZ[] = [
      [x, y, z],
      [x + w, y, z],
      [x + w, y + d, z],
      [x, y + d, z],
    ];
    const top: XYZ[] = base.map(([px, py]) => [px, py, z + h]);
    path([...base, base[0]], phase, color);
    path([...top, top[0]], phase + 0.055, color);
    for (let i = 0; i < 4; i++) edge(base[i], top[i], phase + 0.027, color);
  };

  for (const [index, ring] of [isle, other].entries()) {
    path(ring, 0.06, 208, index ? 1 : 2);
    const lower: XYZ[] = ring.map(([x, y]) => [x, y, -1.1]);
    path(lower, 0.16, 82);
    for (let i = 0; i < ring.length; i += 3) edge(ring[i], lower[i], 0.18, 114);
  }

  const land: LandPoint[] = [];
  for (let i = 0; i < 2350; i++) {
    const x = random.uniform(-31, 37);
    const y = random.uniform(-9, 12.5);
    if (inside(x, y, isle)) land.push({ x, y, z: random.uniform(0.1, 1), tone: random.random() });
  }

  for (let j = 0; j < 20; j++) {
    let prev: XYZ | null = null;
    for (let i = 0; i < 97; i++) {
      const x = -31 + i * 0.7;
      const y = -8 + j * 1.1 + Math.sin(x * 0.22 + j * 0.3) * 0.78;
      if (inside(x, y, isle)) {
        const next: XYZ = [x, y, 0.28 + Math.max(0, Math.sin(x * 0.2 + j * 0.44)) * 1.02];
        if (prev) edge(prev, next, 0.24 + j * 0.009, 32 + (j % 4 === 0 ? 19 : 0));
        prev = next;
      } else {
        prev = null;
      }
    }
  }

  let x = HAVANA[0] - 3;
  let y = HAVANA[1] + 1;
  cube(x - 4, y - 1, 0, 10.8, 5, 1.2, 0.34, 116);
  cube(x - 3, y, 1.2, 8.8, 3.5, 2.7, 0.39, 188);
  for (let j = 0; j < 7; j++) {
    const u = x - 2.5 + j * 1.22;
    edge([u, y - 0.08, 1.2], [u, y - 0.08, 3.9], 0.46, 187);
  }
  cube(x + 0.2, y + 0.64, 3.9, 2.5, 2.12, 1.08, 0.49, 201);
  for (let j = 0; j < 8; j++) {
    const a = (j * Math.PI * 2) / 8;
    const b = ((j + 1) * Math.PI * 2) / 8;
    for (const [z, r] of [
      [4.95, 1.22],
      [5.49, 1.31],
      [6.17, 1.02],
      [6.72, 0.63],
      [7.03, 0.15],
    ] as const) {
      edge(
        [x + 1.45 + Math.cos(a) * r, y + 1.71 + Math.sin(a) * r, z],
        [x + 1.45 + Math.cos(b) * r, y + 1.71 + Math.sin(b) * r, z],
        0.57 + z * 0.008,
        195,
      );
    }
    const rings: [number, number][] = [
      [4.95, 1.22],
      [5.49, 1.31],
      [6.17, 1.02],
      [6.72, 0.63],
      [7.03, 0.15],
    ];
    for (let k = 0; k < 4; k++) {
      edge(
        [x + 1.45 + Math.cos(a) * rings[k][1], y + 1.71 + Math.sin(a) * rings[k][1], rings[k][0]],
        [x + 1.45 + Math.cos(a) * rings[k + 1][1], y + 1.71 + Math.sin(a) * rings[k + 1][1], rings[k + 1][0]],
        0.59,
        220,
      );
    }
  }
  edge([x + 1.45, y + 1.7, 7], [x + 1.45, y + 1.7, 8.13], 0.71, 218);
  for (let j = 0; j < 4; j++) {
    edge([x - 2.8, y - 0.4 - j * 0.27, 1.1 - j * 0.27], [x + 5.3, y - 0.4 - j * 0.27, 1.1 - j * 0.27], 0.37, 165);
  }

  x = HAVANA[0] + 4.2;
  y = HAVANA[1] - 5.05;
  cube(x, y, 0, 5.9, 3.4, 3, 0.41, 145);
  for (const [u, v, h] of [
    [x - 1.1, 1.65, 5.4],
    [x + 4.75, 1.47, 4.77],
  ] as const) {
    cube(u, y - 0.22, 0, v, 2.15, h, 0.48, 205);
    path(
      [
        [u, y - 0.22, h],
        [u + v * 0.5, y - 0.22, h + 0.52],
        [u + v, y - 0.22, h],
      ],
      0.54,
      205,
    );
    for (let i = 0; i < 3; i++) {
      edge([u + v * 0.29, y - 0.28, 2.85 + i * 0.44], [u + v * 0.7, y - 0.28, 2.85 + i * 0.44], 0.57, 178);
    }
  }
  path(
    [
      [x + 0.54, y, 3],
      [x + 2.5, y, 4.43],
      [x + 4.58, y, 3],
    ],
    0.47,
    204,
  );
  for (let j = 0; j < 5; j++) {
    const u = x - 1 + j * 1.7;
    edge([u, y - 2, 0], [u + 1, y - 4.4, 0], 0.37, 72);
  }

  // Schematic southeastern waterfront. No base layout.
  x = GUANTANAMO_LOCAL[0] - 5;
  y = GUANTANAMO_LOCAL[1] - 0.95;
  path(
    [
      [x - 8, y - 0.2, 0],
      [x + 2, y - 0.2, 0],
      [x + 5.4, y + 2.1, 0],
      [x + 7.2, y + 2.1, 0],
    ],
    0.35,
    161,
    2,
  );
  path(
    [
      [x - 6, y - 0.2, 0],
      [x - 6, y - 3.7, 0],
      [x + 2, y - 3.7, 0],
      [x + 2, y - 0.2, 0],
    ],
    0.45,
    184,
  );
  for (let j = 0; j < 3; j++) cube(x - 0.7 + j * 2.1, y + 1.22, 0, 1.5, 1.65, 1.3 + j * 0.35, 0.51, 115);

  const samples: CubaSample[] = [];
  edges.forEach((item, index) => {
    if (item.color < 110) return;
    const count = Math.max(1, Math.min(5, pyRound(dist(item.a, item.b) * 1.4)));
    for (let i = 0; i < count; i++) {
      samples.push({
        edge: index,
        along: random.random(),
        life: random.random(),
        driftY: random.random(),
        driftX: random.random(),
      });
    }
  });

  return { edges, samples, land, havana: HAVANA, bay: GUANTANAMO_LOCAL };
}
