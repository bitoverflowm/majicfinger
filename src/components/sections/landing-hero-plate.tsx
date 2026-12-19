"use client";

import { useEffect, useState } from "react";
import { LandingHeroDither } from "./landing-hero-dither";
import { LandingHeroEvents } from "./landing-hero-events";
import "./landing-hero-plate.css";

/**
 * Flat atlas behind the landing headline. The moving Magic UI dither sits
 * behind the atlas mask. Event scenes mount after the first paint.
 * Reduced motion keeps the composed static atlas.
 * Review the fixed scene order with `?heroPreview=1`.
 */
export function LandingHeroPlate() {
  const [motion, setMotion] = useState(false);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reduced.matches) return;
    // The first effect runs after the hero copy has painted.
    setMotion(true);
  }, []);

  return (
    <div
      aria-hidden="true"
      className="hero-plate pointer-events-none absolute top-0 left-1/2 h-full w-screen max-w-[100vw] -translate-x-1/2 overflow-hidden"
    >
      <link rel="preload" href="/landing/hero-map-plate.webp" as="image" type="image/webp" />
      <link rel="preload" href="/landing/hero-map-plate-light.webp" as="image" type="image/webp" />
      <div className="hero-plate-stage" data-wing="left">
        {motion ? (
          <div className="hero-plate-dither">
            <LandingHeroDither />
          </div>
        ) : null}
        <div className="hero-plate-map" />
        {/* Events are in the first HTML so the opening scene can start with the paint. */}
        <LandingHeroEvents />
      </div>
    </div>
  );
}
