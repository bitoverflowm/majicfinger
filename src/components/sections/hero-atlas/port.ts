import { scatter } from "./projection";

// Local illustration units: x along the quay, y inland, z up.
type XYZ = [number, number, number];
type Sample = { along: number; dx: number; dy: number; strength: number };
type Edge = { a: XYZ; b: XYZ; samples: Sample[] };
type Layer = {
  phase: number;
  width: number;
  opacity: number;
  kind: "wire" | "quay" | "water" | "signal";
  move?: "ship" | "cable" | "load";
  edges: Edge[];
};

const random = scatter(5192);
const variation = scatter(448);
export const port: Layer[] = [];

function layer(
  phase: number,
  width: number,
  opacity: number,
  kind: Layer["kind"] = "wire",
  move?: Layer["move"],
) {
  const part: Layer = { phase, width, opacity, kind, move, edges: [] };
  port.push(part);
  return part;
}

// Sample each wire once. Interpolating its projected endpoints keeps the dust
// attached to the same edge through the turn, including moving cargo.
function path(part: Layer, ...vertices: XYZ[]) {
  for (let i = 1; i < vertices.length; i++) {
    const a = vertices[i - 1];
    const b = vertices[i];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const count = Math.ceil(length / (length > 9 ? 0.96 : 1.8));
    const samples = Array.from({ length: count }, (_, j) => ({
      along: (j + random()) / count,
      dx: random() - 0.5,
      dy: random() - 0.5,
      strength: random(),
    }));
    part.edges.push({ a, b, samples });
  }
}

function box(part: Layer, [x, y, z]: XYZ, w: number, d: number, h: number, ribs = 0) {
  for (const level of [z, z + h]) {
    path(part, [x, y, level], [x + w, y, level], [x + w, y + d, level],
      [x, y + d, level], [x, y, level]);
  }
  for (const u of [x, x + w]) {
    for (const v of [y, y + d]) path(part, [u, v, z], [u, v, z + h]);
  }
  for (let i = 1; i <= ribs; i++) {
    const u = x + (i * w) / (ribs + 1);
    path(part, [u, y, z + h], [u, y + d, z + h]);
  }
}

const water = layer(0.13, 0.7, 0.23, "water");
for (let y = -30; y <= -6; y += 4) path(water, [-38, y, 0], [39, y, 0]);
const quay = layer(0.14, 1.5, 0.91, "quay");
path(quay, [-37, -2, 0], [42, -2, 0], [42, 25, 0], [32, 31, 0],
  [-38, 31, 0], [-38, 10, 0], [-37, -2, 0]);
const tracks = layer(0.18, 0.68, 0.31);
for (const y of [1, 2, 5, 15, 21, 28]) path(tracks, [-37, y, 0], [y === 28 ? 37 : 41, y, 0]);
for (let x = -34; x <= 35; x += 10) path(tracks, [x, 0, 0], [x, 28, 0]);

for (let i = 0; i < 24; i++) {
  const warehouse = layer(0.38 + i * 0.003, 0.74, 0.52);
  const x = -33 + (i % 8) * 9 + variation() * 1.2;
  const y = 17 + Math.floor(i / 8) * 4.35 + variation() * 0.6;
  box(warehouse, [x, y, 0], 4 + variation() * 2.5, 2 + variation() * 1.8, 1 + variation() * 4, 2);
}

const stacks = layer(0.46, 0.64, 0.58);
for (const start of [-31, -19, -7]) {
  for (let i = 0; i < 6; i++) {
    const x = start + (i % 3) * 2.65;
    const y = i < 3 ? 5 : 7.7;
    box(stacks, [x, y, 0], 2.43, 2, 0.92, 2);
    if (i % 2) box(stacks, [x, y, 0.92], 2.43, 2, 0.92, 2);
  }
}

// Paired portal frames, stayed booms and transverse bracing.
for (const [i, x] of [-26, -9, 10].entries()) {
  const legs = layer(0.43 + i * 0.018, 1.28, 0.88);
  const truss = layer(0.49 + i * 0.018, 0.82, 0.81);
  for (const u of [x, x + 4.4]) {
    path(legs, [u, 3, 0], [u + 1, 2.8, 12.6], [u + 1, 1.8, 16],
      [u + 0.7, 8.5, 12.6], [u, 10, 0]);
    path(truss, [u + 1, 9, 12.3], [u + 1, -10.5, 12.3],
      [u + 1, -10.5, 13.1], [u + 1, 9, 13.1], [u + 1, 9, 12.3]);
    path(truss, [u + 1, -9, 13.1], [u + 1, 1.8, 16], [u + 1, 8.5, 13.1]);
    for (let y = -10.5; y < 7; y += 2) path(truss, [u + 1, y, 12.3], [u + 1, y + 2, 13.1]);
  }
  path(legs, [x + 1, 1.8, 16], [x + 5.4, 1.8, 16]);
  for (const y of [-10.5, -5, 2.8, 9]) path(truss, [x + 1, y, 12.3], [x + 5.4, y, 12.3]);
  if (i !== 1) path(truss, [x + 3.2, -10, 12.3], [x + 3.2, -10, 7.5]);
}
const cable = layer(0.55, 0.85, 0.92, "signal", "cable");
path(cable, [-5.8, -7.1, 12.5], [-5.8, -7.1, 5]);
box(layer(0.56, 1, 1, "signal", "load"), [-7.1, -8, 4], 2.6, 1.8, 1, 3);

const hull = layer(0.49, 1.05, 0.94, "wire", "ship");
const rim = [[-25, -17.2], [-23, -19.1], [1, -19.1], [7, -16.9], [1, -14.6], [-23, -14.6]];
const keel: XYZ[] = rim.map(([x, y]) => [x, -16.9 + (y + 16.9) * 0.91, 0.3]);
path(hull, ...keel, keel[0]);
for (const z of [1.6, 2.35]) {
  const ring: XYZ[] = rim.map(([x, y]) => [x, y, z]);
  path(hull, ...ring, ring[0]);
}
rim.forEach(([x, y], i) => path(hull, keel[i], [x, y, 2.35]));
const cabin = layer(0.54, 0.9, 0.87, "wire", "ship");
box(cabin, [-22, -18.5, 2.35], 4.1, 3.3, 3.1, 1);
box(cabin, [-21.4, -18.3, 5.45], 2.9, 2.9, 0.9);
path(cabin, [-20, -17, 6.35], [-20, -17, 7.8]);
const cargo = layer(0.545, 0.58, 0.61, "wire", "ship");
for (let i = 0; i < 18; i++) {
  const x = -17.2 + (i % 9) * 2.27;
  const y = i < 9 ? -18.8 : -16.83;
  box(cargo, [x, y, 2.35], 2.14, 1.8, 0.86, 2);
  if (i % 2 === 0) box(cargo, [x, y, 3.21], 2.14, 1.8, 0.86, 2);
}

const deck = layer(0.42, 1.48, 0.88);
const pylon = layer(0.55, 1.62, 0.94);
const stays = layer(0.625, 0.88, 0.9);
const ties = layer(0.5, 0.7, 0.52);
for (const side of [-1, 1]) {
  const x = 32 + side * 1.65;
  const dx = side * 1.12;
  path(deck, [x, -26, 0.7], [x, -25, 2.4], [x, 14, 2.4]);
  path(pylon, [32 + dx, 1, 0], [32 + dx, 1, 7],
    [32 + dx * 0.66, 3.2, 16], [32 + dx * 0.38, 8, 23]);
  for (let i = 0; i < 8; i++) {
    path(stays, [32 + dx * 0.38, 7.5 - i * 0.58, 22.7 - i * 0.88], [x, -23 + i * 2.8, 2.48]);
  }
  for (let i = 0; i < 3; i++) {
    path(stays, [32 + dx * 0.38, 7.5 - i * 0.6, 22.7 - i], [x, 14 - i * 2, 2.48]);
  }
}
for (let y = -24; y < 15; y += 2) path(ties, [30.35, y, 2.4], [33.65, y, 2.4]);
