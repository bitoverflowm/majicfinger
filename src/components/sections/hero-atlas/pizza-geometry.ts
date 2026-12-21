import { pythonRandom } from "./random";

export type XY = [number, number];

export type PizzaEdge = {
  a: XY;
  b: XY;
  start: number;
  color: number;
  width: number;
  shop: number;
};

export type PizzaFill = {
  shop: number;
  polygon: XY[];
};

export type PizzaSample = {
  x: number;
  y: number;
  seed: number;
  vx: number;
  vy: number;
};

export type PizzaShop = {
  x: number;
  w: number;
  h: number;
  depth: number;
};

export type PizzaRoad = {
  points: XY[];
  dist: number[];
  length: number;
};

const SHOP_PARTICLE_CAP = 2100;
const PENTAGON_PARTICLE_CAP = 3000;

export const PIZZA_SHOPS: PizzaShop[] = [
  { x: -29, w: 11, h: 16, depth: 12 },
  { x: -11, w: 13, h: 22, depth: 15 },
  { x: 4, w: 12, h: 17, depth: 13 },
  { x: 18, w: 14, h: 25, depth: 16 },
];

export const PIZZA_WARM = [3.65, 4.27, 4.76, 5.14];

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

export function projectPizza(x: number, y: number, z: number): XY {
  return [279 + 3.22 * x - 1.75 * y, 484 + 1.04 * x + 1.4 * y - 2.5 * z];
}

function pentpt(x: number, y: number, z = 0): XY {
  return [1184 + x + 0.22 * y, 465 + 0.48 * y + 0.08 * x - z];
}

function bez(a: XY, b: XY, c: XY, d: XY, t: number): XY {
  const u = 1 - t;
  return [
    u ** 3 * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t ** 3 * d[0],
    u ** 3 * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t ** 3 * d[1],
  ];
}

function dist(a: XY, b: XY) {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

function buildRoad(): PizzaRoad {
  const pieces: [XY, XY, XY, XY][] = [
    [
      [129, 519],
      [25, 550],
      [31, 639],
      [94, 692],
    ],
    [
      [94, 692],
      [122, 746],
      [394, 744],
      [613, 741],
    ],
    [
      [613, 741],
      [828, 738],
      [925, 753],
      [1022, 705],
    ],
    [
      [1022, 705],
      [1146, 647],
      [1200, 551],
      [1160, 529],
    ],
  ];
  const points: XY[] = [];
  for (const segment of pieces) {
    for (let i = 0; i < 48; i++) points.push(bez(...segment, i / 48));
  }
  points.push(pieces[pieces.length - 1][3]);
  const distAlong = [0];
  for (let i = 1; i < points.length; i++) {
    distAlong.push(distAlong[i - 1] + dist(points[i - 1], points[i]));
  }
  return { points, dist: distAlong, length: distAlong[distAlong.length - 1] };
}

export function routePizza(road: PizzaRoad, q: number): XY {
  const target = Math.max(0, Math.min(1, q)) * road.length;
  const { points, dist: distAlong } = road;
  if (target <= 0) return points[0];
  for (let i = 1; i < distAlong.length; i++) {
    if (target <= distAlong[i]) {
      const span = distAlong[i] - distAlong[i - 1] || 1;
      const t = (target - distAlong[i - 1]) / span;
      return [lerp(points[i - 1][0], points[i][0], t), lerp(points[i - 1][1], points[i][1], t)];
    }
  }
  return points[points.length - 1];
}

function buildShops() {
  const edges: PizzaEdge[] = [];
  const fills: PizzaFill[] = [];

  const edge = (a: [number, number, number], b: [number, number, number], start = 0.2, color = 135, width = 1, shop = -1) => {
    edges.push({ a: projectPizza(...a), b: projectPizza(...b), start, color, width, shop });
  };
  const path = (pts: [number, number, number][], start: number, color: number, width = 1, shop = -1) => {
    for (let i = 1; i < pts.length; i++) edge(pts[i - 1], pts[i], start, color, width, shop);
  };
  const box = (x: number, y: number, z: number, w: number, l: number, h: number, t: number, c: number, n = 1) => {
    const q: [number, number, number][] = [
      [x, y, z],
      [x + w, y, z],
      [x + w, y + l, z],
      [x, y + l, z],
    ];
    const r = q.map(([a, b, d]) => [a, b, d + h] as [number, number, number]);
    path([...q, q[0]], t, Math.trunc(c * 0.57));
    path([...r, r[0]], t + 0.12, c, n);
    for (let i = 0; i < q.length; i++) edge(q[i], r[i], t + 0.07, c, n);
  };
  const front = (x: number, y: number, z: number, w: number, h: number): [number, number, number][] => [
    [x, y, z],
    [x + w, y, z],
    [x + w, y, z + h],
    [x, y, z + h],
  ];

  for (const [y, x1, x2, c] of [
    [-13, -34, 37, 114],
    [-10, -36, 38, 153],
    [3, -36, 38, 200],
    [5, -35, 37, 115],
    [22, -36, 40, 102],
    [24, -35, 39, 87],
  ] as const) {
    edge([x1, y, 0], [x2, y, 0], 0.02, c);
  }
  for (let x = -35; x < 36; x += 5) edge([x, -4, 0], [x + 2.5, -4, 0], 0.1, 97);
  for (const x of [-30, 30]) {
    for (let y = -10; y < 3; y += 2) edge([x - 1, y, 0], [x + 1, y, 0], 0.13, 132);
  }

  PIZZA_SHOPS.forEach((shop, j) => {
    const { x, w, h, depth } = shop;
    const y = 5;
    const t = 0.2 + j * 0.042;
    box(x, y, 0, w, depth, h, t, 180 + j * 6, 2);
    path(
      [
        [x, y, h],
        [x + w / 2, y, h + 3.6],
        [x + w, y, h],
      ],
      t + 0.12,
      212,
      1,
    );
    edge([x + w / 2, y, h + 3.6], [x + w / 2, y + depth, h + 3.6], t + 0.15, 146);
    for (const z of [6.9, 11.1, ...(h > 19 ? [16.8] : [])]) {
      edge([x, y - 0.04, z], [x + w, y - 0.04, z], t + 0.09, 109);
    }
    for (let z = 9; z < h - 4; z += 6) {
      for (const u of [x + 1.6, x + w / 2 + 1.2]) {
        const q = front(u, y - 0.1, z, w * 0.27, 3.1);
        path([...q, q[0]], t + 0.19, 112);
      }
    }
    for (const [u, ww] of [
      [x + 1.2, w * 0.44],
      [x + w * 0.61, w * 0.27],
    ] as const) {
      const q = front(u, y - 0.12, 1.05, ww, 4.9);
      path([...q, q[0]], t + 0.17, 169, 1, j);
      fills.push({ shop: j, polygon: q.map((vertex) => projectPizza(...vertex)) });
    }
    for (let k = 0; k < 7; k++) {
      const u = x + 0.45 + ((w - 0.9) * k) / 6;
      edge([u, y, 7.5], [u, y - 2.7, 6.2], t + 0.2, 169);
    }
    edge([x + 0.45, y - 2.7, 6.2], [x + w - 0.45, y - 2.7, 6.2], t + 0.2, 185);
    const u = x + w * 0.49;
    path(
      [
        [u - 1.6, y - 0.22, 8.6],
        [u + 1.6, y - 0.22, 8.6],
        [u, y - 0.22, 6.6],
        [u - 1.6, y - 0.22, 8.6],
      ],
      t + 0.23,
      192,
      1,
      j,
    );
  });

  for (const [x, w, h] of [
    [-35, 8, 10],
    [-12, 9, 10],
    [11, 11, 9],
    [27, 9, 12],
  ] as const) {
    box(x, 23, 0, w, 10, h, 0.23, 77);
  }
  for (const x of [-34, -17, 0, 17, 34]) {
    path(
      [
        [x, 3, 0],
        [x, 3, 7.7],
        [x, 1.3, 7.7],
        [x, 1.1, 7.2],
      ],
      0.35,
      144,
    );
  }

  return { edges, fills };
}

function buildPentagon() {
  const edges: PizzaEdge[] = [];
  const rings = new Map<number, XY[]>();
  for (const [rad, z] of [
    [124, 0],
    [124, 21],
    [115, 22],
    [102, 19],
    [96, 22],
    [82, 21],
    [77, 18],
    [66, 21],
    [54, 19],
    [44, 18],
    [38, 0],
  ] as const) {
    rings.set(
      rad,
      Array.from({ length: 5 }, (_, i) =>
        pentpt(rad * Math.cos(-Math.PI / 2 + (i * Math.PI * 2) / 5), rad * Math.sin(-Math.PI / 2 + (i * Math.PI * 2) / 5), z),
      ),
    );
  }
  const pentpath = (q: XY[], start: number, color: number, width = 1) => {
    for (let i = 1; i < q.length; i++) edges.push({ a: q[i - 1], b: q[i], start, color, width, shop: -1 });
  };
  [...rings.entries()].forEach(([rad, q], i) => {
    pentpath([...q, q[0]], 0.1 + i * 0.042, rad === 124 || rad === 115 || rad === 44 ? 218 : 126, rad === 115 || rad === 44 ? 2 : 1);
  });
  const ground = Array.from({ length: 5 }, (_, i) =>
    pentpt(124 * Math.cos(-Math.PI / 2 + (i * Math.PI * 2) / 5), 124 * Math.sin(-Math.PI / 2 + (i * Math.PI * 2) / 5)),
  );
  const topRing = rings.get(124)!;
  for (let i = 0; i < ground.length; i++) {
    const a = ground[i];
    const b = ground[(i + 1) % 5];
    const top1 = topRing[i];
    const top2 = topRing[(i + 1) % 5];
    if ((a[1] + b[1]) / 2 > 453) {
      for (let k = 0; k < 25; k++) {
        const f = (k + 0.5) / 25;
        const x = lerp(a[0], b[0], f);
        const y = lerp(a[1], b[1], f);
        const top = lerp(top1[1], top2[1], f);
        edges.push({ a: [x, y], b: [x, top], start: 0.36 + f * 0.16, color: k % 4 ? 120 : 190, width: 1, shop: -1 });
      }
    }
    edges.push({ a, b: top1, start: 0.27, color: 202, width: 1, shop: -1 });
  }
  for (let j = 0; j < 3; j++) {
    const r = 139 + 5 * j;
    const q = Array.from({ length: 5 }, (_, i) =>
      pentpt(r * Math.cos(-Math.PI / 2 + (i * Math.PI * 2) / 5), r * Math.sin(-Math.PI / 2 + (i * Math.PI * 2) / 5)),
    );
    pentpath([...q, q[0]], 0.03 + j * 0.034, 65);
  }
  return edges;
}

function sampleEdges(edges: PizzaEdge[], seed: number, spacing: number, minCount: number, vx: [number, number], vy: [number, number], cap: number) {
  const random = pythonRandom(seed);
  const samples: PizzaSample[] = [];
  for (const edge of edges) {
    const count = Math.max(minCount, Math.trunc(dist(edge.a, edge.b) / spacing));
    for (let i = 0; i < count; i++) {
      const along = random.random();
      samples.push({
        x: lerp(edge.a[0], edge.b[0], along),
        y: lerp(edge.a[1], edge.b[1], along),
        seed: random.random(),
        vx: random.uniform(vx[0], vx[1]),
        vy: random.uniform(vy[0], vy[1]),
      });
    }
  }
  if (samples.length <= cap) return samples;
  const stride = samples.length / cap;
  return Array.from({ length: cap }, (_, i) => samples[Math.min(samples.length - 1, Math.floor(i * stride))]);
}

export function buildPizza() {
  const shops = buildShops();
  const pentagon = buildPentagon();
  return {
    shops: shops.edges,
    fills: shops.fills,
    pentagon,
    shopDust: sampleEdges(shops.edges, 419, 3.3, 1, [-12, 16], [12, 47], SHOP_PARTICLE_CAP),
    pentagonDust: sampleEdges(pentagon, 713, 2.4, 2, [-28, 28], [13, 49], PENTAGON_PARTICLE_CAP),
    road: buildRoad(),
  };
}
