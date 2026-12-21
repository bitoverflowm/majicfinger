import { pythonRandom } from "./random";

export type XYZ = [number, number, number];
export type Role = "primary" | "secondary" | "guide";

export type Edge = {
  a: XYZ;
  b: XYZ;
  phase: number;
  color: number;
  group: number;
  width: number;
  role: Role;
};

export type Sample = {
  edge: number;
  along: number;
  driftX: number;
  life: number;
  driftY: number;
  spark: number;
};

type Random = ReturnType<typeof pythonRandom>;

function dist(a: XYZ, b: XYZ) {
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
}

// Geometry, group ids, phases, and colors follow the offline renderer.
// Roles only mark which edges stay clearest after the brief's cleanup.
export function buildPort(random: Random) {
  const edges: Edge[] = [];

  const seg = (
    a: XYZ,
    b: XYZ,
    phase = 0.5,
    color = 150,
    group = 0,
    width = 1,
    role: Role = "secondary",
  ) => {
    edges.push({ a, b, phase, color, group, width, role });
  };

  const path = (
    points: XYZ[],
    phase = 0.5,
    color = 150,
    group = 0,
    width = 1,
    role: Role = "secondary",
  ) => {
    for (let i = 1; i < points.length; i++) seg(points[i - 1], points[i], phase, color, group, width, role);
  };

  const box = (
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    h: number,
    phase: number,
    color: number,
    group = 0,
    ribs = 0,
    role: Role = "secondary",
  ) => {
    const base: XYZ[] = [
      [x, y, z],
      [x + w, y, z],
      [x + w, y + d, z],
      [x, y + d, z],
    ];
    const top: XYZ[] = base.map(([px, py]) => [px, py, z + h]);
    path([...base, base[0]], phase, color, group, 1, role);
    path([...top, top[0]], phase + 0.07, color, group, 1, role);
    for (let i = 0; i < 4; i++) seg(base[i], top[i], phase + 0.02, color, group, 1, role);
    for (let i = 0; i < ribs; i++) {
      const u = x + (w * (i + 1)) / (ribs + 1);
      path(
        [
          [u, y, z],
          [u, y, z + h],
          [u, y + d, z + h],
          [u, y + d, z],
        ],
        phase + 0.13,
        Math.trunc(color * 0.77),
        group,
        1,
        "guide",
      );
    }
  };

  path(
    [
      [-35, 0, 0],
      [38, 0, 0],
      [38, 23, 0],
      [29, 28, 0],
      [-35, 28, 0],
      [-35, 0, 0],
    ],
    0.04,
    195,
    0,
    2,
    "primary",
  );
  for (const y of [1.5, 3.5, 6.5, 14, 20, 25]) {
    for (let x = -35; x < 36; x += 3) seg([x, y, 0], [x + 3, y, 0], 0.11, 60, 0, 1, "guide");
  }
  for (const x of [-28, -16, -4, 9, 21, 34]) seg([x, 2, 0], [x, 24, 0], 0.13, 65, 0, 1, "guide");
  for (const y of [-29, -24, -19, -14, -9, -5]) {
    for (let x = -38; x < 38; x += 3) seg([x, y, 0], [x + 1.6, y, 0], 0.12, 44, 0, 1, "guide");
  }
  for (let i = 0; i < 21; i++) {
    const x = -34 + (i % 7) * 9.7 + random.uniform(-0.5, 0.5);
    const y = 15 + Math.floor(i / 7) * 4.05;
    box(x, y, 0, random.uniform(4, 6.8), random.uniform(2.3, 3.5), random.uniform(1, 4.7), 0.26 + i * 0.006, 95, 0, 2);
  }
  for (let i = 0; i < 24; i++) {
    const x = -32 + (i % 8) * 3;
    const y = 3 + Math.floor(i / 8) * 2.3;
    box(x, y, 0, 2.7, 1.95, 0.85, 0.36, 100, 0, 2);
    if (i % 3) box(x, y, 0.86, 2.7, 1.95, 0.85, 0.49, 106, 0, 2);
  }
  for (const [i, x] of [-25, -9, 9].entries()) {
    const phase = 0.29 + i * 0.044;
    for (const dx of [0, 3.9]) {
      const u = x + dx;
      path(
        [
          [u, 4, 0],
          [u + 0.6, 4, 8.2],
          [u + 1, 3, 12.9],
          [u + 1, 2, 16],
        ],
        phase,
        225,
        0,
        2,
        "primary",
      );
      path(
        [
          [u, 10, 0],
          [u + 0.4, 9, 8.2],
          [u + 1, 8.5, 12.9],
          [u + 1, 2, 16],
        ],
        phase + 0.03,
        190,
        0,
        1,
        "primary",
      );
      path(
        [
          [u + 1, 9, 12.65],
          [u + 1, -9, 12.65],
          [u + 1, -9, 13.45],
          [u + 1, 9, 13.45],
        ],
        phase + 0.14,
        209,
        0,
        1,
        "primary",
      );
      for (let j = -9; j < 8; j += 2) {
        seg([u + 1, j, 12.65], [u + 1, j + 2, 13.45], phase + 0.21, 130, 0, 1, "guide");
      }
    }
    seg([x + 1, 2, 16], [x + 4.9, 2, 16], phase + 0.11, 181, 0, 1, "primary");
    if (i === 1) seg([x + 2.95, -4, 12.65], [x + 2.95, -4, 7.2], 0.58, 150, 4, 1, "primary");
  }
  for (const side of [-1.3, 1.3]) {
    const x = 30 + side;
    path(
      [
        [x, -26, 1],
        [x, -24, 2.4],
        [x, 14, 2.4],
      ],
      0.31,
      203,
      0,
      2,
      "primary",
    );
    path(
      [
        [x, 1, 0],
        [x, 1, 8],
        [x - 0.4 * side, 4, 17],
        [x - 0.6 * side, 8.4, 22],
      ],
      0.43,
      244,
      0,
      2,
      "primary",
    );
    for (let i = 0; i < 9; i++) {
      seg([x - 0.58 * side, 8.1 - i * 0.63, 21.6 - i * 0.95], [x, -23 + i * 2.85, 2.4], 0.56 + i * 0.019, 155, 0, 1, "primary");
    }
    for (let i = 0; i < 3; i++) {
      seg([x - 0.55 * side, 8 - i * 0.8, 21 - i * 1.2], [x, 10 + i * 1.3, 2.4], 0.61 + i * 0.025, 152, 0, 1, "primary");
    }
  }
  for (let y = -24; y < 14; y += 2) seg([28.7, y, 2.4], [31.3, y, 2.4], 0.48, 108, 0, 1, "guide");

  for (const [group, scale, color] of [
    [1, 1, 220],
    [2, 0.62, 130],
    [3, 0.52, 113],
  ] as const) {
    const phase = group === 1 ? 0.48 : 0.59;
    const hull: [number, number][] = [
      [-11, -2],
      [-9, -2.8],
      [8, -2.8],
      [12, 0],
      [8, 2.8],
      [-9, 2.8],
      [-11, 2],
    ];
    for (const [z, ring] of [
      [0.25, 0.9],
      [1.1, 1],
      [1.85, 1],
    ] as const) {
      const loop: XYZ[] = [...hull, hull[0]].map(([x, y]) => [x * scale * ring, y * scale * ring, z * scale]);
      path(loop, phase, color, group, group === 1 && z > 1.8 ? 2 : 1, group === 1 ? "primary" : "secondary");
    }
    for (const [x, y] of hull) {
      seg([x * scale * 0.9, y * scale * 0.9, 0.25 * scale], [x * scale, y * scale, 1.85 * scale], phase + 0.1, color, group, 1, group === 1 ? "primary" : "secondary");
    }
    box(-8.9 * scale, -2 * scale, 1.85 * scale, 3.2 * scale, 4 * scale, 2.7 * scale, phase + 0.1, color, group, 2);
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 2; j++) {
        box((-4.9 + i * 1.94) * scale, (-2.3 + j * 2.35) * scale, 1.85 * scale, 1.75 * scale, 2.05 * scale, 1.05 * scale, phase + 0.11 + i * 0.005, Math.trunc(color * 0.8), group, 2);
      }
    }
  }

  box(-1.32, -0.85, 0, 2.64, 1.7, 0.88, 0.57, 255, 5, 3, "primary");
  box(-1.28, -0.82, 0, 2.56, 1.64, 0.88, 0.62, 202, 6, 3, "primary");

  const samples: Sample[] = [];
  edges.forEach((edge, index) => {
    const count = Math.max(1, Math.min(7, Math.trunc(dist(edge.a, edge.b) * 1.8)));
    for (let i = 0; i < count; i++) {
      samples.push({
        edge: index,
        along: random.random(),
        driftX: random.random(),
        life: random.random(),
        driftY: random.random(),
        spark: random.random(),
      });
    }
  });

  return { edges, samples };
}

export function drop(t: number, start: number, height: number) {
  const u = Math.max(0, t - start);
  const hit = Math.sqrt(height / 19);
  if (u < hit) return height - 19 * u * u;
  const age = u - hit;
  return 0.28 * Math.exp(-23 * age) * Math.max(0, Math.sin(age * 25));
}
