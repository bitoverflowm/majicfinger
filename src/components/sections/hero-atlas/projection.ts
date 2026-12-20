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
