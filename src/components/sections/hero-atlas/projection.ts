// Study coordinates, not window pixels. The stretched Atlantic leaves room for the copy.
export const ATLAS_WIDTH = 1600;
const CROP_TOP = 45;
const CROP_HEIGHT = 704;

export function longitudeX(lon: number) {
  if (lon < -48) return 18 + ((lon + 180) / 132) * (535 - 18);
  if (lon < 4.48) return 535 + ((lon + 48) / 52.48) * (1167 - 535);
  return 1167 + ((lon - 4.48) / 175.52) * (ATLAS_WIDTH - 1167);
}

export function latitudeY(lat: number) {
  return 125 + (79 - lat) * 3.65;
}

export const ROTTERDAM = { x: longitudeX(4.48), y: latitudeY(51.92) };

export function smoothstep(from: number, to: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

export function scatter(seed: number) {
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
}

export function fitAtlas(width: number, height: number) {
  const mobile = width < 768;
  // Allow a small side crop on laptops: the real copy stays 40rem wide as the window narrows.
  const fieldWidth = mobile ? width : Math.max(width, Math.min(ATLAS_WIDTH, width * 1.125));
  const scaleX = fieldWidth / ATLAS_WIDTH;
  const left = (width - fieldWidth) / 2;
  // Below md the existing 72 + 144px of bottom padding can hold the entire field.
  const band = mobile ? Math.min(216, height) : height;
  const scaleY = Math.min((mobile ? Math.min(192, band) : band) / CROP_HEIGHT, scaleX * 1.15);
  const top = height - (band + CROP_HEIGHT * scaleY) / 2;

  return {
    mobile,
    scaleX,
    scaleY,
    x: (u: number) => left + u * scaleX,
    y: (v: number) => top + (v - CROP_TOP) * scaleY,
  };
}

export function fitPort(
  view: ReturnType<typeof fitAtlas>,
  width: number,
  height: number,
  copyWidth: number,
) {
  const pinX = view.x(ROTTERDAM.x);
  const pinY = view.y(ROTTERDAM.y);
  const copyRight = (width + copyWidth) / 2;
  // Over the full turn the quay reaches 35 units left and 49 right of its origin.
  // Keep real space between it and the copy; don't squeeze it into a miniature.
  const scale = Math.min((width - copyRight - 20) / 84, height / 107, (width / ATLAS_WIDTH) * 5.53);
  if (view.mobile || scale < 3.5 || pinX < copyRight + 8) return null;

  const leftLimit = copyRight + 18 + 35 * scale;
  const rightLimit = width - 49 * scale - 1;
  return {
    pinX,
    pinY,
    copyRight,
    scale,
    targetX: Math.max(leftLimit, Math.min((width / ATLAS_WIDTH) * 1332, rightLimit)),
    targetY: height * 0.64,
  };
}

export type PortLayout = NonNullable<ReturnType<typeof fitPort>>;
