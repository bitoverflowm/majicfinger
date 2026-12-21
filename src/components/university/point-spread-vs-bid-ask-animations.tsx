"use client";

import { useMemo, useRef, useState } from "react";

import { BLUE, GREEN, RED } from "@/components/sections/features/feature-kit";
import { EASE, GuideAnimationFigure, ScaledStage, useGuidePhases } from "@/components/content/guide-animations/guide-animation-kit";
import { InteractiveFigure, PillButton } from "@/components/university/expected-wins-animations";
import { AMBER, Eyebrow, Frames, Panel, Reveal, Slider } from "@/components/university/pythagorean-animations";

const BID = BLUE;
const ASK = AMBER;
const MID = "#64748b";
const COVER = GREEN;
const MISS = RED;
const POINT = "#0f766e";

function centsLabel(cents: number) {
  const rounded = Math.round(cents * 10) / 10;
  return `${rounded.toFixed(Number.isInteger(rounded) ? 0 : 1)}¢`;
}

/* -------------------------------------------------------------------------- */
/* 1. Two meanings of “spread”                                                */
/* -------------------------------------------------------------------------- */

export function TwoKindsOfSpreadAnimation() {
  const rootRef = useRef<HTMLElement>(null);
  const { phase } = useGuidePhases([1500, 1700, 1900, 4200], rootRef, 3);

  const cards = [
    {
      title: "Point spread",
      value: "−5.5",
      detail: "A score-margin line on the game",
      color: POINT,
      show: phase >= 0,
    },
    {
      title: "Bid–ask spread",
      value: "4¢",
      detail: "Gap between best buy and sell quotes",
      color: ASK,
      show: phase >= 1,
    },
    {
      title: "Same game",
      value: "Both",
      detail: "One Vikings–Patriots kickoff, two spreads",
      color: BID,
      show: phase >= 2,
    },
  ] as const;

  return (
    <GuideAnimationFigure
      rootRef={rootRef}
      plain
      label="Three cards introduce a sports point spread of minus 5.5, a four-cent bid–ask spread, and the reminder that the same game can have both."
      caption="“Spread” is overloaded. One number is about the score. The other is about the order book."
    >
      <Frames />
      <div className="grid gap-3 sm:grid-cols-3">
        {cards.map((card) => (
          <Panel
            key={card.title}
            className="px-4 py-4"
            style={{
              opacity: card.show ? 1 : 0.2,
              transform: card.show ? "none" : "translateY(8px)",
              transition: `opacity 400ms ease, transform 500ms ${EASE}`,
            }}
          >
            <Eyebrow>{card.title}</Eyebrow>
            <p className="mt-2 font-mono text-[32px] font-semibold tabular-nums leading-none" style={{ color: card.color }}>
              {card.value}
            </p>
            <p className="mt-2 text-[13px] leading-snug text-muted-foreground">{card.detail}</p>
          </Panel>
        ))}
      </div>
      <Reveal show={phase >= 3}>
        <p className="mt-4 text-[14px] text-foreground">
          A Vikings −5.5 market is a point-spread contract. That contract can still have its own bid–ask spread in cents.
        </p>
      </Reveal>
    </GuideAnimationFigure>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Vikings YES book: bid, ask, spread                                      */
/* -------------------------------------------------------------------------- */

export function VikingsYesBookAnimation() {
  const rootRef = useRef<HTMLElement>(null);
  const { phase } = useGuidePhases([1400, 1600, 1600, 1800, 4200], rootRef, 4);

  return (
    <GuideAnimationFigure
      rootRef={rootRef}
      plain
      label="A price strip for a Vikings win YES contract shows a 48 cent bid, a 52 cent ask, and a four-cent bid–ask spread."
      caption="Hypothetical Kalshi YES book for Vikings win. Enough size at each quote for a small trade."
    >
      <Frames />
      <ScaledStage width={860} height={300}>
        <div className="flex h-full flex-col justify-center gap-5">
          <div className="relative mx-auto h-3 w-[92%] rounded-full bg-muted">
            <div
              className="absolute inset-y-0 rounded-full"
              style={{
                left: "22%",
                right: "22%",
                background: "rgba(100,116,139,0.25)",
                opacity: phase >= 3 ? 1 : 0,
                transition: `opacity 500ms ${EASE}`,
              }}
            />
            {[
              { left: "22%", label: "48¢ bid", color: BID, on: phase >= 0 },
              { left: "50%", label: "50¢ mid", color: MID, on: phase >= 2 },
              { left: "78%", label: "52¢ ask", color: ASK, on: phase >= 1 },
            ].map((mark) => (
              <div
                key={mark.label}
                className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
                style={{
                  left: mark.left,
                  opacity: mark.on ? 1 : 0.15,
                  transition: "opacity 400ms ease",
                }}
              >
                <div className="size-3.5 rounded-full border-2 border-background" style={{ background: mark.color }} />
                <p
                  className="absolute left-1/2 top-5 -translate-x-1/2 whitespace-nowrap font-mono text-[12px] font-semibold tabular-nums"
                  style={{ color: mark.color }}
                >
                  {mark.label}
                </p>
              </div>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Panel className="px-4 py-3">
              <Eyebrow>Trade now</Eyebrow>
              <p className="mt-1 text-[14px] text-foreground">
                Buy at{" "}
                <span className="font-mono font-semibold" style={{ color: ASK }}>
                  52¢
                </span>
                <span className="mx-1.5 text-muted-foreground">·</span>
                Sell at{" "}
                <span className="font-mono font-semibold" style={{ color: BID }}>
                  48¢
                </span>
              </p>
            </Panel>
            <Reveal show={phase >= 3}>
              <Panel className="px-4 py-3">
                <Eyebrow>Bid–ask spread</Eyebrow>
                <p className="mt-1 font-mono text-[22px] font-semibold tabular-nums text-foreground">4¢</p>
                <p className="text-[12.5px] text-muted-foreground">52¢ − 48¢. The midpoint describes the middle; it is not an offer.</p>
              </Panel>
            </Reveal>
          </div>
          <Reveal show={phase >= 4}>
            <p className="text-[13.5px] text-muted-foreground">
              In your head: a buyer is bidding 48¢ for YES, and a seller is asking 52¢ for theirs.
            </p>
          </Reveal>
        </div>
      </ScaledStage>
    </GuideAnimationFigure>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Midpoint vs tradable quotes                                             */
/* -------------------------------------------------------------------------- */

export function MidpointVsQuotesExplorer() {
  const [bid, setBid] = useState(48);
  const [ask, setAsk] = useState(53);
  const mid = (bid + ask) / 2;
  const spread = ask - bid;

  return (
    <InteractiveFigure caption="Drag the bid and ask. The midpoint moves with them, but immediate trades still hit the quotes.">
      <Panel className="p-5">
        <div className="space-y-4">
          <Slider label="Best YES bid (¢)" value={bid} min={30} max={ask - 1} step={1} onChange={setBid} color={BID} />
          <Slider label="Best YES ask (¢)" value={ask} min={bid + 1} max={70} step={1} onChange={setAsk} color={ASK} />
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-border px-3 py-2.5">
            <p className="text-[11px] text-muted-foreground">Displayed midpoint</p>
            <p className="font-mono text-[22px] font-semibold tabular-nums" style={{ color: MID }}>
              {centsLabel(mid)}
            </p>
          </div>
          <div className="rounded-lg border border-border px-3 py-2.5">
            <p className="text-[11px] text-muted-foreground">Buy now</p>
            <p className="font-mono text-[22px] font-semibold tabular-nums" style={{ color: ASK }}>
              {centsLabel(ask)}
            </p>
          </div>
          <div className="rounded-lg border border-border px-3 py-2.5">
            <p className="text-[11px] text-muted-foreground">Sell now</p>
            <p className="font-mono text-[22px] font-semibold tabular-nums" style={{ color: BID }}>
              {centsLabel(bid)}
            </p>
          </div>
        </div>
        <p className="mt-4 text-[13.5px] leading-relaxed text-muted-foreground" aria-live="polite">
          Midpoint = ({centsLabel(bid)} + {centsLabel(ask)}) ÷ 2 = <span className="text-foreground">{centsLabel(mid)}</span>. Spread ={" "}
          <span className="text-foreground">{centsLabel(spread)}</span>. Size at each level still decides whether that quote fills.
        </p>
      </Panel>
    </InteractiveFigure>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. Who wins vs cover the line                                              */
/* -------------------------------------------------------------------------- */

export function WhoWinsVsCoverAnimation() {
  const rootRef = useRef<HTMLElement>(null);
  const { phase } = useGuidePhases([1600, 1800, 2000, 4200], rootRef, 3);

  return (
    <GuideAnimationFigure
      rootRef={rootRef}
      plain
      label="Two contract questions for the same Vikings–Patriots game: who wins the game, versus whether the Vikings cover minus 5.5."
      caption="Same kickoff. Different resolution questions."
    >
      <Frames />
      <div className="grid gap-3 sm:grid-cols-2">
        <Panel
          className="px-4 py-4"
          style={{
            opacity: phase >= 0 ? 1 : 0.2,
            transform: phase >= 0 ? "none" : "translateY(8px)",
            transition: `opacity 400ms ease, transform 500ms ${EASE}`,
          }}
        >
          <Eyebrow>Moneyline / game winner</Eyebrow>
          <p className="mt-2 text-[18px] font-semibold tracking-tight text-foreground">Who wins?</p>
          <p className="mt-2 text-[13.5px] leading-snug text-muted-foreground">
            YES on Vikings pays if Minnesota wins the game — by any margin.
          </p>
        </Panel>
        <Panel
          className="px-4 py-4"
          style={{
            opacity: phase >= 1 ? 1 : 0.2,
            transform: phase >= 1 ? "none" : "translateY(8px)",
            transition: `opacity 400ms ease, transform 500ms ${EASE}`,
          }}
        >
          <Eyebrow>Point-spread market</Eyebrow>
          <p className="mt-2 text-[18px] font-semibold tracking-tight text-foreground">Do they cover −5.5?</p>
          <p className="mt-2 text-[13.5px] leading-snug text-muted-foreground">
            YES pays only if the Vikings win by <span className="font-mono font-semibold text-foreground">6+</span> points.
          </p>
        </Panel>
      </div>
      <Reveal show={phase >= 2}>
        <Panel className="mt-3 px-4 py-3">
          <Eyebrow>Threshold</Eyebrow>
          <p className="mt-1 text-[14px] text-foreground">
            Vikings −5.5 means the scoring margin must clear 5.5. A 2-point win is still a moneyline YES and a spread NO.
          </p>
        </Panel>
      </Reveal>
      <Reveal show={phase >= 3}>
        <p className="mt-4 text-[14px] text-foreground">
          The point spread is a line on the score. The spread contract still trades with its own bid–ask spread in cents.
        </p>
      </Reveal>
    </GuideAnimationFigure>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. Cover the line by final margin                                          */
/* -------------------------------------------------------------------------- */

const MARGIN_CASES = [
  { margin: 2, label: "Win by 2", moneyline: "YES", spread: "NO", note: "Won the game, missed the line" },
  { margin: 6, label: "Win by 6", moneyline: "YES", spread: "YES", note: "Clears −5.5" },
  { margin: -3, label: "Lose by 3", moneyline: "NO", spread: "NO", note: "Neither contract pays" },
] as const;

export function CoverTheLineExplorer() {
  const [index, setIndex] = useState(1);
  const row = MARGIN_CASES[index]!;

  return (
    <InteractiveFigure caption="Pick a final Vikings margin. Watch moneyline and −5.5 resolve differently.">
      <div className="flex flex-wrap gap-2">
        {MARGIN_CASES.map((item, i) => (
          <PillButton key={item.label} active={index === i} onClick={() => setIndex(i)}>
            {item.label}
          </PillButton>
        ))}
      </div>
      <Panel className="mt-4 p-5">
        <Eyebrow>Final margin · Vikings</Eyebrow>
        <p className="mt-2 font-mono text-[36px] font-semibold tabular-nums leading-none text-foreground">
          {row.margin > 0 ? `+${row.margin}` : row.margin}
        </p>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-border px-3 py-2.5">
            <p className="text-[11px] text-muted-foreground">Vikings win (moneyline)</p>
            <p
              className="font-mono text-[22px] font-semibold tabular-nums"
              style={{ color: row.moneyline === "YES" ? COVER : MISS }}
            >
              {row.moneyline}
            </p>
          </div>
          <div className="rounded-lg border border-border px-3 py-2.5">
            <p className="text-[11px] text-muted-foreground">Vikings −5.5</p>
            <p className="font-mono text-[22px] font-semibold tabular-nums" style={{ color: row.spread === "YES" ? COVER : MISS }}>
              {row.spread}
            </p>
          </div>
        </div>
        <p className="mt-4 text-[13.5px] leading-relaxed text-muted-foreground" aria-live="polite">
          {row.note}. Covering −5.5 needs a win by 6 or more.
        </p>
      </Panel>
    </InteractiveFigure>
  );
}

/* -------------------------------------------------------------------------- */
/* 6. Moneyline vs spread expected value                                      */
/* -------------------------------------------------------------------------- */

export function MoneylineVsSpreadEvExplorer() {
  const [pCoverPct, setPCoverPct] = useState(55);
  const moneylinePrice = 72;
  const spreadPrice = 48;
  const p = pCoverPct / 100;
  const expectedPayout = p;
  const evCents = useMemo(() => Math.round((expectedPayout * 100 - spreadPrice) * 10) / 10, [expectedPayout]);

  return (
    <InteractiveFigure caption="A favored moneyline can be expensive. Drag your cover probability and compare buying −5.5 at 48¢.">
      <Panel className="p-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-border px-3 py-2.5">
            <Eyebrow>Vikings win</Eyebrow>
            <p className="mt-2 font-mono text-[28px] font-semibold tabular-nums" style={{ color: ASK }}>
              {centsLabel(moneylinePrice)}
            </p>
            <p className="mt-1 text-[12.5px] text-muted-foreground">Pays $1 if they win at all</p>
          </div>
          <div className="rounded-lg border border-border px-3 py-2.5">
            <Eyebrow>Vikings −5.5</Eyebrow>
            <p className="mt-2 font-mono text-[28px] font-semibold tabular-nums" style={{ color: POINT }}>
              {centsLabel(spreadPrice)}
            </p>
            <p className="mt-1 text-[12.5px] text-muted-foreground">Pays $1 only if they cover</p>
          </div>
        </div>
        <div className="mt-5">
          <Slider
            label="Your P(cover −5.5) %"
            value={pCoverPct}
            min={35}
            max={75}
            step={1}
            onChange={setPCoverPct}
            color={POINT}
          />
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-border px-3 py-2.5">
            <p className="text-[11px] text-muted-foreground">Expected payout</p>
            <p className="font-mono text-[22px] font-semibold tabular-nums text-foreground">{expectedPayout.toFixed(2)}</p>
          </div>
          <div className="rounded-lg border border-border px-3 py-2.5">
            <p className="text-[11px] text-muted-foreground">You pay (−5.5)</p>
            <p className="font-mono text-[22px] font-semibold tabular-nums text-foreground">{centsLabel(spreadPrice)}</p>
          </div>
          <div className="rounded-lg border border-border px-3 py-2.5">
            <p className="text-[11px] text-muted-foreground">EV / contract</p>
            <p className="font-mono text-[22px] font-semibold tabular-nums" style={{ color: evCents >= 0 ? COVER : MISS }}>
              {evCents >= 0 ? "+" : "−"}
              {centsLabel(Math.abs(evCents))}
            </p>
          </div>
        </div>
        <p className="mt-4 text-[13.5px] leading-relaxed text-muted-foreground" aria-live="polite">
          At {pCoverPct}% cover chance, expected payout is {centsLabel(pCoverPct)} against a {centsLabel(spreadPrice)} ask —{" "}
          {evCents >= 0 ? `${centsLabel(evCents)} expected profit` : `${centsLabel(Math.abs(evCents))} expected loss`} before
          fees. A 3-point Vikings win still pays the moneyline and zeros the spread.
        </p>
      </Panel>
    </InteractiveFigure>
  );
}
