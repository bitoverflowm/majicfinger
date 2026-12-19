import "./landing-hero-plate.css";

/**
 * Static War Room map plate behind the landing headline. The geography,
 * dither, and signal blooms are one local image. Nothing here animates.
 */
export function LandingHeroPlate() {
  return (
    <div
      aria-hidden="true"
      className="hero-plate pointer-events-none absolute top-0 left-1/2 h-full w-screen max-w-[100vw] -translate-x-1/2 overflow-hidden"
    >
      <link rel="preload" href="/landing/hero-map-plate.webp" as="image" type="image/webp" />
      <div className="hero-plate-map" />
    </div>
  );
}
