"use client";

import { useEffect, useState } from "react";
import { LandingHeroAtlasDither } from "./landing-hero-atlas-dither";
import { LandingHeroAnchors } from "./landing-hero-anchors";
import { LandingHeroScenes } from "./landing-hero-scenes";
import "./landing-hero-plate.css";

/**
 * Fixed atlas behind the landing headline. Americas sit on the left wing,
 * Eurasia on the right, and the center stays quiet. The old zoom cycle is off.
 * Debug anchors: `?heroAnchors=1`.
 */
export function LandingHeroPlate() {
  const [motion, setMotion] = useState(false);
  const [anchors, setAnchors] = useState(false);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!reduced.matches) setMotion(true);
    try {
      const value = new URLSearchParams(window.location.search).get("heroAnchors");
      setAnchors(value === "1" || value === "true");
    } catch {
      setAnchors(false);
    }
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
      <div className="hero-plate-stage">
        <Wing side="left" motion={motion} />
        <Wing side="right" motion={motion} />
      </div>
      {anchors ? <LandingHeroAnchors /> : <LandingHeroScenes />}
    </div>
  );
}

function Wing({ side, motion }: { side: "left" | "right"; motion: boolean }) {
  return (
    <div className="hero-wing" data-wing={side}>
      <div className="hero-wing-world" data-wing={side}>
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
            <LandingHeroAtlasDither />
          </div>
        ) : null}
      </div>
    </div>
  );
}
