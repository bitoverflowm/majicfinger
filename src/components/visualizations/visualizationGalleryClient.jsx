"use client";

import dynamic from "next/dynamic";
import { retryImport } from "@/lib/retryImport";

const VisualizationGallery = dynamic(
  () => retryImport(() => import("./visualizationGallery")).then((mod) => mod.VisualizationGallery),
  { ssr: false, loading: () => <p className="px-4 py-6 text-sm text-muted-foreground">Loading gallery…</p> },
);

export function VisualizationGalleryClient() {
  return <VisualizationGallery />;
}
