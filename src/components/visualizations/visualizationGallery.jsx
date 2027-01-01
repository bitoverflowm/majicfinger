"use client";

import { Component, useMemo } from "react";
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

function GalleryAsset({ entry }) {
  if (entry.view === "market-summary") {
    return <CrossVenueMarketSummaryCard market={GALLERY_MARKET_SUMMARY} live={false} />;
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
        <DashboardSheetGrid block={GALLERY_DATA_SHEET} readOnly onChange={() => {}} />
      </div>
    );
  }
  if (entry.view === "visual-table") {
    const sheet = gallerySheetFor(entry);
    return sheet ? visualTable(sheet) : null;
  }
  if (entry.view === "holder-heatmap") {
    return (
      <HolderHeatmap
        sides={GALLERY_HOLDER_SIDES}
        outcomes={GALLERY_HOLDER_OUTCOMES}
        details={galleryHolderDetails}
        enabled={HOLDER_FLAGS_ON}
      />
    );
  }
  if (entry.view === "holder-table") {
    return (
      <HolderHoldersTable
        sides={GALLERY_HOLDER_SIDES}
        outcomes={GALLERY_HOLDER_OUTCOMES}
        details={galleryHolderDetails}
        enabled={HOLDER_FLAGS_ON}
        hasMore={false}
      />
    );
  }
  if (entry.view === "holder-supply") {
    return <HolderSupplyPanels sides={GALLERY_SUPPLY_SIDES} outcomes={GALLERY_HOLDER_OUTCOMES} />;
  }
  if (entry.view === "holder-entry") {
    return <HolderEntryHistogram sides={GALLERY_SUPPLY_SIDES} outcomes={GALLERY_HOLDER_OUTCOMES} loading={false} />;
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

  const sheet = gallerySheetFor(entry);
  if (!sheet) {
    return <p className="px-3 py-4 text-[12px] text-muted-foreground">No representative fixture is registered for this asset yet.</p>;
  }
  if (entry.view === "activity" || entry.view === "scatter") {
    return (
      <div className="flex min-h-[280px] flex-col">
        <SheetBlockChart sheet={sheet} view={entry.view} />
        <div className="flex h-[280px] min-h-0 flex-col border-t border-border">
          <DashboardSheetGrid block={sheet} readOnly onChange={() => {}} />
        </div>
      </div>
    );
  }
  return (
    <div className="flex h-[360px] min-h-0 flex-col">
      <SheetBlockChart sheet={sheet} view={entry.source === "PRESETS" ? "" : entry.view} />
    </div>
  );
}

export function VisualizationGallery() {
  const entries = useMemo(() => galleryEntries(), []);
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
          Canonical presentation assets drawn from the shared visualization registry, with representative data for inspection.
        </p>
      </header>
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-6">
        {groups.map(({ group, items }) => (
          <section key={group} className="space-y-4">
            <h2 className="text-sm font-medium text-muted-foreground">{group}</h2>
            {items.map((entry) => (
              <article key={entry.id} id={entry.id} className="overflow-hidden rounded-xl border border-border bg-background">
                <div className="border-b border-border px-3 py-2">
                  <h3 className="text-sm font-medium">{entry.label}</h3>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    {entry.source} · {entry.registryKey} · {entry.view}
                  </p>
                  <p className="truncate font-mono text-[11px] text-muted-foreground">{entry.path}</p>
                </div>
                <div className="min-h-[160px]">
                  <GalleryErrorBoundary>
                    <GalleryAsset entry={entry} />
                  </GalleryErrorBoundary>
                </div>
              </article>
            ))}
          </section>
        ))}
      </div>
    </main>
  );
}
