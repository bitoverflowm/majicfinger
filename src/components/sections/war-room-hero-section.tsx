"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { NewsletterInline } from "@/components/newsletter/newsletter-signup";
import { LandingDemoScrollManager } from "./landing-demo-scroll";
import { DemoScrollLink } from "./demo-scroll-link";
import { HomepageExploreTabs } from "./homepage-explore-tabs";
import { scrollToPricingSection } from "@/lib/scrollToPricing";

// Resolve the rollback before importing either effect. The ISR page renders the copy first.
const HeroBackground = dynamic(
  () =>
    new URLSearchParams(window.location.search).get("heroField") === "dither"
      ? import("./landing-hero-dither").then((mod) => mod.LandingHeroDither)
      : import("./hero-atlas").then((mod) => mod.HeroAtlas),
  { ssr: false },
);

export function WarRoomHeroSection({ fixture = false }: { fixture?: boolean }) {
  return (
    <section id="hero" className="relative w-full overflow-visible">
      <LandingDemoScrollManager />
      {/*
        Mobile: enough air that the first screen still ends on the explore tags + demo top.
        Desktop keeps the original copy padding. The hero and atlas canvas grow together,
        with clear space below the navbar and a wider gap above the explore tabs.
      */}
      <div className="relative isolate overflow-visible bg-white max-md:pb-36 dark:bg-black md:left-1/2 md:flex md:min-h-[945.6px] md:w-screen md:max-w-[100vw] md:-translate-x-1/2 md:items-center md:pb-[86.4px] md:pt-[43.2px] lg:min-h-[1029.6px]">
        <HeroBackground />
        <div className="relative z-10 mx-auto flex w-full max-w-[min(100%,48rem)] flex-col items-center px-6 py-[4.5rem] text-center sm:px-8 sm:py-20 lg:py-[150px]">
          <h1 className="text-balance text-[1.75rem] font-semibold leading-tight tracking-tight text-foreground sm:text-5xl sm:leading-none md:text-6xl">
            The Ultimate Intelligence Terminal for Predicting the Future
          </h1>
          <p className="mt-4 max-w-[40rem] text-pretty text-[0.9375rem] leading-relaxed text-muted-foreground sm:mt-5 sm:text-lg">
            Research Kalshi and Polymarket. Monitor real-world signals. Explore markets, trades,
            investigate wallets, build custom charts and live sharable dashboards. No code. No setup.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3 sm:mt-8">
            <DemoScrollLink
              href="#demo"
              className="inline-flex h-11 items-center justify-center rounded-full bg-foreground px-6 text-sm font-medium text-background transition hover:opacity-90"
            >
              Learn More
            </DemoScrollLink>
            <Link
              href="/#pricing"
              onClick={(e) => {
                e.preventDefault();
                scrollToPricingSection();
              }}
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-full border border-border bg-muted px-5 text-sm font-medium text-foreground transition hover:bg-muted/70"
            >
              See plans
              <span aria-hidden>→</span>
            </Link>
          </div>
        </div>
      </div>
      <HomepageExploreTabs fixture={fixture} />
      {/* Mobile-only: same newsletter form as the War Room interrupt, for dismissers. lg+ unchanged. */}
      <div className="w-full lg:hidden">
        <NewsletterInline
          band
          title="Stay in the Lychee loop."
          description="Kalshi and Polymarket research, guides, and product updates — plus subscriber offers."
        />
      </div>
    </section>
  );
}
