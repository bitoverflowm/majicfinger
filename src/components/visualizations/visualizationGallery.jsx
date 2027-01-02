"use client";

import { Component, useMemo, useState } from "react";
import dynamic from "next/dynamic";

import { ActivityRichTableView } from "@/components/dashboardComposer/activityRichTableView";
import { CatalogRichTableView } from "@/components/dashboardComposer/catalogRichTableView";
import { CrossVenueMarketSummaryCard } from "@/components/dashboardComposer/crossVenueMarketSummaryCard";
import { DashboardSheetGrid } from "@/components/dashboardComposer/dashboardSheetGrid";
import { VisualTableView } from "@/components/dashboardComposer/visualTableView";
import { HolderEntryHistogram } from "@/components/terminals/holder/holderEntryHistogram";
import { HolderHeatmap } from "@/components/terminals/holder/holderHeatmap";
import { HolderHoldersTable } from "@/components/terminals/holder/holderHoldersTable";
import { HolderScoreDistribution } from "@/components/terminals/holder/holderScoreDistribution";
import { HolderSupplyPanels } from "@/components/terminals/holder/holderSupplyPanels";
import { describeSheet } from "@/lib/visualizations/datasetDescriptor";
import { galleryAssetState, galleryResolvedSheet, gallerySnapshots } from "@/lib/visualizations/galleryCache";
import { galleryEntries, gallerySheetFor } from "@/lib/visualizations/galleryCatalog";
import {
  GALLERY_DATA_SHEET,
  GALLERY_HOLDER_OUTCOMES,
  GALLERY_HOLDER_SIDES,
  GALLERY_LIVELINE_SHEET,
  GALLERY_MARKET_SUMMARY,
  GALLERY_SUPPLY_SIDES,
  galleryHolderDetails,
} from "@/lib/visualizations/galleryFixtures";
import { retryImport } from "@/lib/retryImport";

const SheetBlockChart = dynamic(
  () => retryImport(() => import("@/components/dashboardComposer/sheetBlockChart")).then((mod) => mod.SheetBlockChart),
  { ssr: false },
);
const PriceLivelineChart = dynamic(
  () => retryImport(() => import("@/components/dashboardComposer/priceLivelineChart")).then((mod) => mod.PriceLivelineChart),
  { ssr: false },
);

const HOLDER_FLAGS_ON = { newWallet: true, firstTrade: true, bothSides: true };
const DEV_DETAILS = process.env.NODE_ENV !== "production";

class GalleryErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <p className="px-3 py-4 text-[12px] text-muted-foreground">
          This asset did not render: {String(this.state.error?.message || this.state.error)}
        </p>
      );
    }
    return this.props.children;
  }
}

function visualTable(sheet) {
  const dataset = describeSheet(sheet);
  if (dataset?.datasetType === "trader_activity") return <ActivityRichTableView sheet={sheet} dataset={dataset} />;
  if (dataset?.datasetType === "markets" || dataset?.datasetType === "events" || dataset?.datasetType === "series") {
    return <CatalogRichTableView sheet={sheet} dataset={dataset} readOnly />;
  }
  return <VisualTableView sheet={sheet} dataset={dataset} readOnly />;
}

function bucketFromHolders(rows, sign) {
  const bucket = { value: 0, pnl: 0, users: 0 };
  for (const holder of rows || []) {
    if (!Number.isFinite(holder.unrealized)) continue;
    if (sign > 0 && !(holder.unrealized > 0)) continue;
    if (sign < 0 && !(holder.unrealized < 0)) continue;
    bucket.value += Number.isFinite(holder.value) ? holder.value : 0;
    bucket.pnl += holder.unrealized;
    bucket.users += 1;
  }
  return bucket;
}

function supplyFromHolderSides(sides) {
  return (sides || []).map((side) => {
    const rows = side.rows || [];
    const sampledShares = Number.isFinite(side.sampledShares)
      ? side.sampledShares
      : rows.reduce((sum, row) => sum + (Number.isFinite(row.amount) ? row.amount : 0), 0);
    const outstanding = Number.isFinite(side.outstandingSupply) ? side.outstandingSupply : null;
    const denominator = outstanding ?? sampledShares;
    const top1 = rows[0]?.amount || 0;
    const top10 = rows.slice(1, 10).reduce((sum, row) => sum + (row.amount || 0), 0);
    const rest = Math.max(0, (denominator || 0) - top1 - top10);
    const share = (amount) => (denominator > 0 ? (amount / denominator) * 100 : 0);
    return {
      outcome: side.outcome,
      price: rows[0]?.price,
      rows,
      holders: rows.length,
      count: side.count,
      countCapped: Boolean(side.capped),
      capped: true,
      sampledShares,
      outstandingSupply: outstanding,
      avgEntry: Number.isFinite(side.avgEntry) ? side.avgEntry : null,
      profit: bucketFromHolders(rows, 1),
      loss: bucketFromHolders(rows, -1),
      distribution: [
        { key: "top1", label: "Top 1", shares: top1, pct: share(top1) ?? 0, holder: rows[0]?.name || "" },
        { key: "top10", label: "Top 10 (excluding top 1)", shares: top10, pct: share(top10) ?? 0 },
        { key: "rest", label: outstanding == null ? "Rest of sampled holders" : "Rest", shares: rest, pct: share(rest) },
      ],
    };
  });
}

function GalleryAsset({ entry, onViewShift }) {
  const snapshots = gallerySnapshots();
  const holderState = galleryAssetState(entry.id);
  const useHolderSnapshot = holderState.kind === "snapshot" && snapshots?.holderSides;
  const holderSides = useHolderSnapshot ? snapshots.holderSides : GALLERY_HOLDER_SIDES;
  const holderOutcomes = useHolderSnapshot ? snapshots?.holderOutcomes || GALLERY_HOLDER_OUTCOMES : GALLERY_HOLDER_OUTCOMES;
  const supplySides = useHolderSnapshot ? supplyFromHolderSides(snapshots.holderSides) : GALLERY_SUPPLY_SIDES;
  const [chartOutcome, setChartOutcome] = useState(null);
  const [chartTimeframe, setChartTimeframe] = useState(null);
  const noteShift = (nextOutcome, nextTimeframe) => {
    const outcome = nextOutcome ?? chartOutcome;
    const timeframe = nextTimeframe ?? chartTimeframe;
    onViewShift?.(Boolean((outcome && outcome !== "both") || (timeframe && timeframe !== "All")));
  };

  if (entry.view === "market-summary") {
    return (
      <div className="divide-y divide-border">
        <CrossVenueMarketSummaryCard market={snapshots?.markets?.kalshi || GALLERY_MARKET_SUMMARY} live={false} />
        {snapshots?.markets?.polymarket ? (
          <CrossVenueMarketSummaryCard market={snapshots.markets.polymarket} live={false} />
        ) : null}
      </div>
    );
  }
  if (entry.view === "liveline") {
    return (
      <div className="flex h-[360px] min-h-0 flex-col">
        <PriceLivelineChart sheet={GALLERY_LIVELINE_SHEET} live={false} />
      </div>
    );
  }
  if (entry.view === "table") {
    return (
      <div className="flex h-[360px] min-h-0 flex-col">
        <DashboardSheetGrid block={snapshots?.sheets?.["data-sheet"] || GALLERY_DATA_SHEET} readOnly onChange={() => {}} />
      </div>
    );
  }
  if (entry.view === "visual-table") {
    const sheet = galleryResolvedSheet(entry, gallerySheetFor(entry));
    return sheet ? visualTable(sheet) : null;
  }
  if (entry.view === "holder-heatmap") {
    const displayedSides = holderSides.map((side) => ({ ...side, count: (side.rows || []).length }));
    return <HolderHeatmap sides={displayedSides} outcomes={holderOutcomes} details={galleryHolderDetails} enabled={HOLDER_FLAGS_ON} />;
  }
  if (entry.view === "holder-table") {
    return (
      <HolderHoldersTable
        sides={holderSides}
        outcomes={holderOutcomes}
        details={galleryHolderDetails}
        enabled={HOLDER_FLAGS_ON}
        hasMore={false}
      />
    );
  }
  if (entry.view === "holder-supply") {
    return <HolderSupplyPanels sides={supplySides} outcomes={holderOutcomes} />;
  }
  if (entry.view === "holder-entry") {
    return <HolderEntryHistogram sides={supplySides} outcomes={holderOutcomes} loading={false} />;
  }
  if (entry.view === "holder-scores") {
    return (
      <HolderScoreDistribution
        sides={GALLERY_HOLDER_SIDES}
        details={galleryHolderDetails}
        outcomes={GALLERY_HOLDER_OUTCOMES}
        limit={60}
      />
    );
  }

  const sheet = galleryResolvedSheet(entry, gallerySheetFor(entry));
  if (!sheet) {
    return <p className="px-3 py-4 text-[12px] text-muted-foreground">No representative fixture is registered for this asset yet.</p>;
  }
  if (entry.view === "activity" || entry.view === "scatter") {
    return (
      <div className="flex min-h-[280px] flex-col">
        <SheetBlockChart
          sheet={sheet}
          view={entry.view}
          chartOutcome={chartOutcome}
          chartTimeframe={chartTimeframe}
          onChartOutcomeChange={(next) => {
            setChartOutcome(next);
            noteShift(next, chartTimeframe);
          }}
          onChartTimeframeChange={(next) => {
            setChartTimeframe(next);
            noteShift(chartOutcome, next);
          }}
        />
        <div className="flex h-[280px] min-h-0 flex-col border-t border-border">
          <DashboardSheetGrid block={sheet} readOnly onChange={() => {}} />
        </div>
      </div>
    );
  }
  return (
    <div className="flex h-[360px] min-h-0 flex-col">
      <SheetBlockChart
        sheet={sheet}
        view={entry.source === "PRESETS" ? "" : entry.view}
        chartOutcome={chartOutcome}
        chartTimeframe={chartTimeframe}
        onChartOutcomeChange={(next) => {
          setChartOutcome(next);
          noteShift(next, chartTimeframe);
        }}
        onChartTimeframeChange={(next) => {
          setChartTimeframe(next);
          noteShift(chartOutcome, next);
        }}
      />
    </div>
  );
}

function ProvenanceLine({ state }) {
  if (state.kind === "snapshot" && state.provenance) {
    const p = state.provenance;
    return (
      <p className="text-[12px] text-muted-foreground">
        Snapshot · {p.source}
        {p.marketId ? ` · ${p.marketId}` : ""}
        {p.window ? ` · ${p.window}` : ""}
        {p.units ? ` · ${p.units}` : ""}
        {p.coverage ? ` · ${p.coverage}` : ""}
        {p.fetchedAt ? ` · ${p.fetchedAt}` : ""}
      </p>
    );
  }
  return (
    <p className="text-[12px] text-muted-foreground">
      Illustrative fixture{state.reason ? ` · ${state.reason}` : ""}
    </p>
  );
}

function DraftBlock({ draft, viewShifted }) {
  if (!draft || draft.status === "missing" || draft.status === "unapproved") {
    return <p className="text-[13px] text-muted-foreground">Jarvis draft is not available for this asset yet.</p>;
  }
  if (viewShifted) {
    return (
      <p className="text-[13px] text-muted-foreground">
        Interpretation stays scoped to the default view. Change the filter back to see it.
      </p>
    );
  }
  return (
    <div className="space-y-2">
      {draft.status === "stale" ? (
        <p className="text-[12px] text-amber-700 dark:text-amber-400">Interpretation is stale because the snapshot or default view changed. Regenerate explicitly.</p>
      ) : (
        <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Jarvis draft · default view</p>
      )}
      <p className="text-[13px] leading-relaxed text-foreground">
        <span className="font-medium">What Jarvis notices. </span>
        {draft.notices}
      </p>
      {draft.followUp ? <p className="text-[13px] text-muted-foreground">Follow-up: {draft.followUp}</p> : null}
    </div>
  );
}

export function VisualizationGallery() {
  const entries = useMemo(() => galleryEntries(), []);
  const snapshots = gallerySnapshots();
  const groups = useMemo(() => {
    const order = ["Cards", "Sheets", "Charts", "Order books", "Holders"];
    return order
      .map((group) => ({ group, items: entries.filter((entry) => entry.group === group) }))
      .filter((item) => item.items.length);
  }, [entries]);

  return (
    <main className="min-h-svh bg-background text-foreground">
      <header className="border-b border-border px-4 py-4">
        <h1 className="text-lg font-semibold tracking-tight">Visualization gallery</h1>
        <p className="mt-1 max-w-3xl text-[13px] text-muted-foreground">
          Canonical presentation assets with cached snapshots. This page reads saved examples only. Refresh snapshots and Jarvis drafts with an explicit command.
        </p>
        <p className="mt-1 text-[12px] text-muted-foreground">
          Cache {snapshots?.generatedAt || "not generated"} · {snapshots?.snapshotHash || "no hash"}
        </p>
      </header>
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-6">
        {groups.map(({ group, items }) => (
          <section key={group} className="space-y-4">
            <h2 className="text-sm font-medium text-muted-foreground">{group}</h2>
            {items.map((entry) => {
              const state = galleryAssetState(entry.id);
              const draft = state.draft;
              return (
                <GalleryArticle key={entry.id} entry={entry} state={state} draft={draft} />
              );
            })}
          </section>
        ))}
      </div>
    </main>
  );
}

function GalleryArticle({ entry, state, draft }) {
  const [viewShifted, setViewShifted] = useState(false);
  return (
                <article id={entry.id} className="overflow-hidden rounded-xl border border-border bg-background">
                  <div className="space-y-2 border-b border-border px-4 py-3">
                    <h3 className="text-base font-semibold tracking-tight">{draft?.title || entry.label}</h3>
                    <p className="text-[13px] leading-relaxed text-muted-foreground">
                      {draft?.description || "Jarvis has not drafted a description for this asset yet."}
                    </p>
                    <ProvenanceLine state={state} />
                    {String(entry.view || "").startsWith("holder-") && state.kind === "snapshot" ? (
                      <p className="text-[12px] text-muted-foreground">Sampled holder coverage. Outstanding supply is unavailable. Any concentration shares are of the sampled holders.</p>
                    ) : null}
                    {DEV_DETAILS ? (
                      <details className="text-[11px] text-muted-foreground">
                        <summary className="cursor-pointer">Development details</summary>
                        <p className="mt-1 font-mono">
                          {entry.source} · {entry.registryKey} · {entry.view}
                        </p>
                        <p className="truncate font-mono">{entry.path}</p>
                      </details>
                    ) : null}
                  </div>
                  <div className="min-h-[160px]">
                    <GalleryErrorBoundary>
                      <GalleryAsset entry={entry} onViewShift={setViewShifted} />
                    </GalleryErrorBoundary>
                  </div>
                  <div className="border-t border-border px-4 py-3">
                    <DraftBlock draft={draft} viewShifted={viewShifted} />
                  </div>
                </article>
  );
}
