"use client";

import { useEffect, useRef } from "react";
import { HERO_EVENTS, pointInRect, projectOnWorld } from "./landing-hero-field";

/**
 * Debug anchors for the geography gate. Each mark is projected from the
 * event coordinates onto the same wing world box as the visible map.
 */
export function LandingHeroAnchors() {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const plate = root.closest(".hero-plate");
    if (!plate) return;

    const place = () => {
      const marks = [...root.querySelectorAll<HTMLElement>("[data-anchor]")];
      for (const event of HERO_EVENTS) {
        const mark = marks.find((node) => node.dataset.anchor === event.id);
        const world = plate.querySelector<HTMLElement>(`.hero-wing-world[data-wing="${event.side}"]`);
        const wing = plate.querySelector<HTMLElement>(`.hero-wing[data-wing="${event.side}"]`);
        if (!mark || !world || !wing) continue;
        const worldBox = world.getBoundingClientRect();
        const wingBox = wing.getBoundingClientRect();
        const plateBox = plate.getBoundingClientRect();
        const point = projectOnWorld(worldBox, event.coordinates.lon, event.coordinates.lat);
        const visible = pointInRect(point.x, point.y, wingBox, 1);
        mark.style.left = `${point.x - plateBox.left}px`;
        mark.style.top = `${point.y - plateBox.top}px`;
        mark.dataset.visible = visible ? "1" : "0";
        mark.dataset.x = point.x.toFixed(1);
        mark.dataset.y = point.y.toFixed(1);
        mark.hidden = !visible;
      }
      root.dataset.ready = "1";
    };

    place();
    const observer = new ResizeObserver(place);
    observer.observe(plate);
    window.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
    };
  }, []);

  return (
    <div ref={rootRef} className="hero-anchors" aria-hidden="true">
      {HERO_EVENTS.map((event) => (
        <div
          key={event.id}
          className="hero-anchor"
          data-anchor={event.id}
          data-place={event.placeName}
          data-side={event.side}
          style={{ ["--anchor-accent" as string]: event.accent }}
        >
          <i className="hero-anchor-cross" />
          <span className="hero-anchor-label">
            {event.placeName}
            <small>
              {event.coordinates.lat.toFixed(2)}, {event.coordinates.lon.toFixed(2)}
            </small>
          </span>
        </div>
      ))}
    </div>
  );
}
