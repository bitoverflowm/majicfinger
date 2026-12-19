"use client";

import { LandingHeroGlobeEvents } from "./landing-hero-globe-events";
import "./landing-hero-globe.css";

/**
 * Still dotted globe behind the landing headline. Left and right hemispheres
 * paint with the hero. Event motion starts after first paint and stays on the
 * limbs, away from the copy.
 */
export function LandingHeroGlobe() {
  return (
    <div
      aria-hidden="true"
      className="hero-globe pointer-events-none absolute top-0 left-1/2 h-full w-screen max-w-[100vw] -translate-x-1/2 overflow-hidden"
    >
      <link rel="preload" href="/landing/hero-globe-dots.webp" as="image" type="image/webp" />
      <div className="hero-globe-wash" />
      <div className="hero-globe-stage">
        <div className="hero-globe-map" />
        <LandingHeroGlobeEvents />
      </div>
      <div className="hero-globe-center" />
      <div className="hero-globe-fade-top" />
      <div className="hero-globe-fade-bottom" />
    </div>
  );
}
