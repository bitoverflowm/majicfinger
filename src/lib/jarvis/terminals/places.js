import { NYC_COORDINATES } from "../../warRoom/constants.js";

/** Geographically verified camera targets reused from War Room constants. */
export const MAP_PLACES = Object.freeze({
  nyc: { id: "nyc", label: "New York City", center: NYC_COORDINATES, zoom: 9.2 },
  "new york": { id: "nyc", label: "New York City", center: NYC_COORDINATES, zoom: 9.2 },
  "new york city": { id: "nyc", label: "New York City", center: NYC_COORDINATES, zoom: 9.2 },
});

export function resolveMapPlace(place) {
  const key = String(place || "")
    .trim()
    .toLowerCase();
  return MAP_PLACES[key] || null;
}
