"use client";

import { Dither } from "@/components/magicui/dither";

/**
 * Bayer-dither field behind the landing headline. The layer breaks out of the
 * page column so the animation reaches both window edges, while the copy and
 * page margins stay where they are. Lychee-red stops stay quiet so the headline
 * and subcopy remain readable.
 */
export function LandingHeroDither() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute top-0 left-1/2 h-full w-screen max-w-[100vw] -translate-x-1/2 overflow-hidden"
    >
      <Dither
        pattern="aurora"
        colors={[
          "var(--hero-dither-low)",
          "var(--hero-dither-mid)",
          "var(--hero-dither-high)",
        ]}
        intensity={0.5}
        speed={0.72}
        dotSize={2}
        fps={24}
        className="[--hero-dither-high:#E63946] [--hero-dither-low:#f4e8e8] [--hero-dither-mid:#dc7a81] dark:[--hero-dither-high:#f2a8ad] dark:[--hero-dither-low:#1c1617] dark:[--hero-dither-mid:#cf636a]"
      />
      <div className="absolute left-1/2 top-[44%] h-[min(28rem,80%)] w-[min(42rem,92vw)] -translate-x-1/2 -translate-y-1/2 rounded-full bg-background/75 blur-3xl sm:w-[42rem] sm:bg-background/55" />
      <div className="absolute left-1/2 top-[46%] h-[min(26rem,74%)] w-[min(44rem,94vw)] -translate-x-1/2 -translate-y-1/2 bg-[radial-gradient(ellipse_at_center,var(--background)_0%,color-mix(in_oklab,var(--background)_88%,transparent)_58%,transparent_80%)] sm:w-[44rem] sm:bg-[radial-gradient(ellipse_at_center,var(--background)_0%,color-mix(in_oklab,var(--background)_78%,transparent)_52%,transparent_78%)]" />
      <div className="absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-background to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-background to-transparent" />
    </div>
  );
}
