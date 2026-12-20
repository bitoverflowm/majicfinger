"use client";

import { Dither } from "@/components/magicui/dither";

/**
 * Same vendored MagicUI Dither settings as the pre-globe hero.
 * The parent wrapper applies the land alpha mask. This layer only draws dots.
 */
export function LandingHeroAtlasDither() {
  return (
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
  );
}
