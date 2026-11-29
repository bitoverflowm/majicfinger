"use client";

import { useEffect, useState } from "react";

import { isLandingDemoEnabled, isWarRoomHeroEnabled } from "@/lib/warRoom/flags";
import { LandingHeroSection } from "./landing-hero-section";
import { WarRoomHeroSection } from "./war-room-hero-section";

/**
 * Reads `?hero=` / `?fixture=` on the client so the marketing `/` page stays
 * statically cacheable (server `searchParams` would force dynamic rendering).
 */
export function HeroSection() {
  const [forceLanding, setForceLanding] = useState(false);
  const [fixture, setFixture] = useState(false);

  useEffect(() => {
    try {
      const qs = new URLSearchParams(window.location.search);
      const heroParam = String(qs.get("hero") || "")
        .trim()
        .toLowerCase();
      setForceLanding(heroParam === "landing");
      setFixture(["1", "true", "yes"].includes(String(qs.get("fixture") || "").trim().toLowerCase()));
    } catch {
      /* ignore */
    }
  }, []);

  if (!forceLanding && isWarRoomHeroEnabled()) {
    return <WarRoomHeroSection fixture={fixture} />;
  }
  return <LandingHeroSection showDemo={isLandingDemoEnabled()} />;
}
