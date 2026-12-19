"use client";

import { useEffect, useState } from "react";
import { LandingHeroDither } from "./landing-hero-dither";
import { LandingHeroEvents } from "./landing-hero-events";
import "./landing-hero-plate.css";

/**
 * Flat atlas behind the landing headline. The world plate is the base.
 * Moving Magic UI dither sits on the land. Event scenes sit on that atlas.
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
      <link
        rel="preload"
        href="/landing/hero-map-plate.webp"
        as="image"
        type="image/webp"
        media="(prefers-color-scheme: dark)"
        fetchPriority="high"
      />
      <link
        rel="preload"
        href="/landing/hero-map-plate-light.webp"
        as="image"
        type="image/webp"
        media="(prefers-color-scheme: light)"
        fetchPriority="high"
      />
      <div className="hero-plate-stage" data-wing="left">
        <div className="hero-plate-world">
          <img
            className="hero-plate-map hero-plate-map-light"
            src="/landing/hero-map-plate-light.webp"
            alt=""
            loading="lazy"
            decoding="async"
          />
          <img
            className="hero-plate-map hero-plate-map-dark"
            src="/landing/hero-map-plate.webp"
            alt=""
            fetchPriority="high"
            decoding="sync"
          />
          {motion ? (
            <div className="hero-plate-dither">
              <LandingHeroDither />
            </div>
          ) : null}
          {/* Scene canvas stays on the atlas so a zoom keeps the focus aligned. */}
          <LandingHeroEvents />
        </div>
        <div className="hero-plate-scrim" />
      </div>
    </div>
  );
}
