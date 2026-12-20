// Study coordinates from the Crisis Red offline renderer, 1440×810.
export const STUDY_W = 1440;
export const STUDY_H = 810;
export const SCENE = 10.5;
export const IDLE = 2;
export const PIZZA_SCENE = 14.5;
export const CYCLE = SCENE + IDLE + SCENE + IDLE + SCENE + IDLE + PIZZA_SCENE + IDLE;

const LON = [-180, -48, 4.48, 180];
const X = [0, 503, 1060, 1460];

export function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

export function smoothstep(from: number, to: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

function interp(value: number, xs: number[], ys: number[]) {
  if (value <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++) {
    if (value <= xs[i]) {
      const t = (value - xs[i - 1]) / (xs[i] - xs[i - 1]);
      return ys[i - 1] + (ys[i] - ys[i - 1]) * t;
    }
  }
  return ys[ys.length - 1];
}

export function geo(lon: number, lat: number): [number, number] {
  return [interp(lon, LON, X), 150 + (74 - lat) * 3.55];
}

export const ROTTERDAM = { x: geo(4.48, 51.92)[0], y: geo(4.48, 51.92)[1] };
export const GUANTANAMO = { x: geo(-75.15, 19.93)[0], y: geo(-75.15, 19.93)[1] };
export const MANDALAY = { x: geo(95.936, 22.011)[0], y: geo(95.936, 22.011)[1] };
export const WASHINGTON = { x: geo(-77.055, 38.87)[0], y: geo(-77.055, 38.87)[1] };

export const CUBA_OX = 244;
export const CUBA_OY = 400;

export function projectCuba(x: number, y: number, z: number): [number, number] {
  return [CUBA_OX + 4.17 * (x + 0.34 * y), CUBA_OY - 3.38 * (0.31 * x + 0.65 * y + z)];
}

const AZIMUTH = -0.49;
const COS = Math.cos(AZIMUTH);
const SIN = Math.sin(AZIMUTH);

export function project(x: number, y: number, z: number): [number, number] {
  return [
    1206 + 4.75 * (COS * x - SIN * y),
    422 + 4.75 * (-0.62 * (SIN * x + COS * y) - 0.9 * z),
  ];
}

export type StudyView = {
  scale: number;
  left: number;
  top: number;
  width: number;
  height: number;
};

// Keep the reference proportions. Prefer the full study width; if the hero is
// shorter than the scaled study, crop equally so the port stays on the right.
export function fitStudy(width: number, height: number, copyBottom = 0): StudyView {
  const scale = width / STUDY_W;
  const drawn = STUDY_H * scale;
  // On a narrow hero the copy fills the middle, so park the static atlas below it.
  const top = width < 768 ? Math.min(height - drawn, Math.max(copyBottom + 12, height - drawn - 8)) : (height - drawn) / 2;
  return {
    scale,
    left: 0,
    top,
    width,
    height,
  };
}

export function toCanvas(view: StudyView, x: number, y: number): [number, number] {
  return [view.left + x * view.scale, view.top + y * view.scale];
}

const PORT_CORNERS: [number, number, number][] = [
  [-38, -30, 0],
  [42, -30, 0],
  [42, 32, 0],
  [-38, 32, 0],
  [30, 8, 24],
  [-35, 0, 0],
  [12, -16, 4],
  [38, 0, 0],
  [38, 23, 0],
];

export type PortFit = {
  scale: number;
  ox: number;
  oy: number;
  x: number;
  y: number;
};

export function portBounds(view: StudyView, fit?: PortFit) {
  const points = PORT_CORNERS.map(([x, y, z]) => {
    const [px, py] = project(x, y, z);
    const sx = fit ? fit.x + (px - fit.ox) * fit.scale : px;
    const sy = fit ? fit.y + (py - fit.oy) * fit.scale : py;
    return [view.left + sx * view.scale, view.top + sy * view.scale] as const;
  });
  return {
    left: Math.min(...points.map((point) => point[0])),
    right: Math.max(...points.map((point) => point[0])),
    top: Math.min(...points.map((point) => point[1])),
    bottom: Math.max(...points.map((point) => point[1])),
  };
}

// The mockup foreground is narrower than the live headline. Keep the atlas pin
// fixed and, only when needed, shrink and shift the port just enough to clear it.
export function fitPort(view: StudyView, copyRight: number): PortFit | null {
  if (view.width < 768) return null;
  const raw = portBounds(view);
  const gap = 18;
  const rightLimit = view.width - 10;
  const leftLimit = copyRight + gap;
  const width = raw.right - raw.left;
  const available = rightLimit - leftLimit;
  if (available < 280 || width <= 0) return null;
  const scale = Math.min(1, available / width);
  if (scale < 0.74) return null;
  const fittedWidth = width * scale;
  let left = raw.left;
  if (left < leftLimit) left = leftLimit;
  if (left + fittedWidth > rightLimit) left = rightLimit - fittedWidth;
  if (left < leftLimit - 0.5) return null;
  const ox = 1206;
  const oy = 422;
  // `left` is a canvas x. Convert the shift back into study coordinates.
  const shift = (left - raw.left) / view.scale;
  return { scale, ox, oy, x: ox + shift, y: oy };
}

export function placePort(fit: PortFit, x: number, y: number): [number, number] {
  return [fit.x + (x - fit.ox) * fit.scale, fit.y + (y - fit.oy) * fit.scale];
}

export type CubaFit = PortFit;

// Canvas pixels between the Cuba scene and the live headline.
export const CUBA_GAP = 92;

const CUBA_CORNERS: [number, number][] = [
  [120, 358],
  [418, 358],
  [418, 430],
  [120, 430],
  [146, 360],
  [202, 336],
  [358, 386],
  [76, 551],
  [280, 573],
];

export function cubaBounds(view: StudyView, fit?: CubaFit) {
  const points = CUBA_CORNERS.map(([x, y]) => {
    const sx = fit ? fit.x + (x - fit.ox) * fit.scale : x;
    const sy = fit ? fit.y + (y - fit.oy) * fit.scale : y;
    return [view.left + sx * view.scale, view.top + sy * view.scale] as const;
  });
  return {
    left: Math.min(...points.map((point) => point[0])),
    right: Math.max(...points.map((point) => point[0])),
    top: Math.min(...points.map((point) => point[1])),
    bottom: Math.max(...points.map((point) => point[1])),
  };
}

// Keep the Guantánamo pin fixed. If the live headline is wider than the study,
// shrink and shift the island left just enough to clear the copy.
export function fitCuba(view: StudyView, copyLeft: number): CubaFit | null {
  if (view.width < 768) return null;
  const raw = cubaBounds(view);
  // Live headline starts further left than the study title. Keep a visible gap
  // like the reference, measured in canvas pixels.
  const gap = CUBA_GAP;
  const leftLimit = 10;
  const rightLimit = copyLeft - gap;
  const width = raw.right - raw.left;
  const available = rightLimit - leftLimit;
  if (available < 220 || width <= 0) return null;
  const scale = Math.min(1, available / width);
  if (scale < 0.62) return null;
  const fittedWidth = width * scale;
  let right = raw.right;
  if (right > rightLimit) right = rightLimit;
  let left = right - fittedWidth;
  if (left < leftLimit) {
    left = leftLimit;
    right = left + fittedWidth;
  }
  if (right > rightLimit + 0.5) return null;
  const shift = (left - raw.left) / view.scale;
  return { scale, ox: CUBA_OX, oy: CUBA_OY, x: CUBA_OX + shift, y: CUBA_OY };
}

export function placeCuba(fit: CubaFit, x: number, y: number): [number, number] {
  return [fit.x + (x - fit.ox) * fit.scale, fit.y + (y - fit.oy) * fit.scale];
}

export const MANDALAY_OX = 1190;
export const MANDALAY_OY = 415;

export function projectMandalay(x: number, y: number, z: number): [number, number] {
  return [MANDALAY_OX + 5.98 * (x + 0.46 * y), MANDALAY_OY + 5.18 * (0.37 * x - 0.63 * y - 0.93 * z)];
}

export type MandalayFit = PortFit;

const MANDALAY_CORNERS: [number, number][] = [
  [974, 276],
  [1406, 276],
  [1406, 545],
  [974, 545],
  [1099, 284],
  [1110, 295],
  [1039, 600],
  [1370, 623],
];

export function mandalayBounds(view: StudyView, fit?: MandalayFit) {
  const points = MANDALAY_CORNERS.map(([x, y]) => {
    const sx = fit ? fit.x + (x - fit.ox) * fit.scale : x;
    const sy = fit ? fit.y + (y - fit.oy) * fit.scale : y;
    return [view.left + sx * view.scale, view.top + sy * view.scale] as const;
  });
  return {
    left: Math.min(...points.map((point) => point[0])),
    right: Math.max(...points.map((point) => point[0])),
    top: Math.min(...points.map((point) => point[1])),
    bottom: Math.max(...points.map((point) => point[1])),
  };
}

// Keep the Mandalay pin fixed. If the live headline is wider than the study,
// shrink and shift the terrain just enough to clear the copy.
export function fitMandalay(view: StudyView, copyRight: number): MandalayFit | null {
  if (view.width < 768) return null;
  const raw = mandalayBounds(view);
  const gap = 18;
  const rightLimit = view.width - 10;
  const leftLimit = copyRight + gap;
  const width = raw.right - raw.left;
  const available = rightLimit - leftLimit;
  if (available < 280 || width <= 0) return null;
  const scale = Math.min(1, available / width);
  if (scale < 0.74) return null;
  const fittedWidth = width * scale;
  let left = raw.left;
  if (left < leftLimit) left = leftLimit;
  if (left + fittedWidth > rightLimit) left = rightLimit - fittedWidth;
  if (left < leftLimit - 0.5) return null;
  const shift = (left - raw.left) / view.scale;
  return { scale, ox: MANDALAY_OX, oy: MANDALAY_OY, x: MANDALAY_OX + shift, y: MANDALAY_OY };
}

export function placeMandalay(fit: MandalayFit, x: number, y: number): [number, number] {
  return [fit.x + (x - fit.ox) * fit.scale, fit.y + (y - fit.oy) * fit.scale];
}

export type PizzaFit = PortFit & {
  leftShift: number;
  rightShift: number;
  yShift: number;
  copyLeft: number;
  copyRight: number;
};

export type CopyRect = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

const PIZZA_GUARD: [number, number][] = [
  [108, 418],
  [421, 418],
  [421, 568],
  [108, 568],
  [69, 582],
  [447, 670],
  [48, 519],
  [48, 742],
  [200, 746],
  [400, 744],
  [613, 741],
  [828, 738],
  [925, 753],
  [1022, 705],
  [1146, 647],
  [1173, 560],
  [1032, 384],
  [1316, 384],
  [1316, 560],
  [1221, 559],
  [1298, 575],
  [373, 462],
  [383, 395],
];

const PIZZA_LEFT = 540;
const PIZZA_RIGHT = 900;

function shiftPizzaX(fit: PizzaFit, x: number) {
  if (x <= PIZZA_LEFT) return x + fit.leftShift;
  if (x >= PIZZA_RIGHT) return x + fit.rightShift;
  const t = (x - PIZZA_LEFT) / (PIZZA_RIGHT - PIZZA_LEFT);
  return x + fit.leftShift * (1 - t) + fit.rightShift * t;
}

// Keep the shops and Pentagon at study size. Slide each flank outward just
// enough to clear the live copy, and lift the street onto the short hero canvas.
// If the full-size shops still cannot clear the copy, skip the scene.
export function fitPizza(view: StudyView, copy: CopyRect[]): PizzaFit | null {
  if (view.width < 768) return null;
  const visible = copy.filter((box) => box.right > 0 && box.left < view.width && box.bottom > 0 && box.top < view.height);
  if (!visible.length) return null;
  const copyLeft = Math.min(...visible.map((box) => box.left));
  const copyRight = Math.max(...visible.map((box) => box.right));
  const gap = 12;
  const shopRight = 448;
  const pentLeft = 1028;
  const pentRight = 1320;
  const leftLimit = (copyLeft - gap - view.left) / view.scale;
  const rightLimit = (copyRight + gap - view.left) / view.scale;
  const leftShift = Math.max(Math.min(0, leftLimit - shopRight), 2 - 48);
  let rightShift = Math.max(0, rightLimit - pentLeft);
  const maxRight = (view.width - 8 - view.left) / view.scale;
  if (pentRight + rightShift > maxRight) rightShift = maxRight - pentRight;
  if (pentLeft + rightShift < rightLimit - 0.5) return null;
  const yShift = (view.height - 28 - view.top) / view.scale - 753;
  const fit: PizzaFit = { scale: 1, ox: 0, oy: 0, x: 0, y: 0, leftShift, rightShift, yShift, copyLeft, copyRight };
  for (const [x, y] of PIZZA_GUARD) {
    const [sx, sy] = placePizza(fit, x, y);
    const cx = view.left + sx * view.scale;
    const cy = view.top + sy * view.scale;
    if (cx < 2 || cx > view.width - 2 || cy < 2 || cy > view.height - 2) return null;
  }
  return fit;
}

export function placePizza(fit: PizzaFit, x: number, y: number): [number, number] {
  return [shiftPizzaX(fit, x), y + fit.yShift];
}
