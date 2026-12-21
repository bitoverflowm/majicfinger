/**
 * Illustrative atlas events. Not live incidents.
 * Anchors use the same equirectangular plate and wing crop as the visible map.
 */

export type HeroEvent = {
  id: string;
  title: string;
  placeName: string;
  coordinates: { lon: number; lat: number };
  sceneId: string;
  side: "left" | "right";
  accent: string;
};

export const HERO_EVENTS: HeroEvent[] = [
  {
    id: "california-wildfire",
    title: "Wildfire",
    placeName: "California",
    coordinates: { lon: -119.4179, lat: 36.7783 },
    sceneId: "wildfire",
    side: "left",
    accent: "#E63946",
  },
  {
    id: "rotterdam-shipping",
    title: "Shipping disruption",
    placeName: "Rotterdam",
    coordinates: { lon: 4.4777, lat: 51.9244 },
    sceneId: "harbor",
    side: "right",
    accent: "#8FB4D4",
  },
];

/** Equirectangular plate coordinates, matching the baked atlas. */
export function projectPlate(lon: number, lat: number) {
  return {
    u: (lon + 180) / 360,
    v: (90 - lat) / 180,
  };
}

export function projectOnWorld(world: DOMRect, lon: number, lat: number) {
  const { u, v } = projectPlate(lon, lat);
  return {
    u,
    v,
    x: world.left + u * world.width,
    y: world.top + v * world.height,
  };
}

export function pointInRect(x: number, y: number, rect: DOMRect, pad = 0) {
  return x >= rect.left - pad && x <= rect.right + pad && y >= rect.top - pad && y <= rect.bottom + pad;
}
