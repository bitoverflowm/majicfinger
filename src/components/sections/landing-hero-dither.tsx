"use client";

import { Dither } from "@/components/magicui/dither";

/**
 * Bayer-dither field behind the landing headline. Cool navy / lychee-blue stops
 * stay close to the existing page colors. A copy-sized wash quiets the dots
 * behind the headline and subtitle, stronger on narrow screens, while the field
 * stays visible at the edges.
 */
export function LandingHeroDither() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      <Dither
        pattern="aurora"
        colors={[
          "var(--hero-dither-low)",
          "var(--hero-dither-mid)",
          "var(--hero-dither-high)",
        ]}
        intensity={0.7}
        speed={0.72}
        dotSize={2}
        fps={24}
        className="[--hero-dither-high:#6d7ea3] [--hero-dither-low:#e4e8f0] [--hero-dither-mid:#4a5899] dark:[--hero-dither-high:#d5dbe8] dark:[--hero-dither-low:#171b27] dark:[--hero-dither-mid:#4a5899]"
      />
      <div className="absolute left-1/2 top-[44%] h-[min(28rem,80%)] w-[min(42rem,90%)] -translate-x-1/2 -translate-y-1/2 rounded-full bg-background/70 blur-3xl sm:w-[min(42rem,68%)] sm:bg-background/45" />
      <div className="absolute left-1/2 top-[46%] h-[min(26rem,74%)] w-[min(44rem,94%)] -translate-x-1/2 -translate-y-1/2 bg-[radial-gradient(ellipse_at_center,var(--background)_0%,color-mix(in_oklab,var(--background)_86%,transparent)_58%,transparent_80%)] sm:bg-[radial-gradient(ellipse_at_center,var(--background)_0%,color-mix(in_oklab,var(--background)_72%,transparent)_50%,transparent_78%)]" />
      <div className="absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-background to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-background to-transparent" />
    </div>
  );
}
