import { VisualizationGalleryClient } from "@/components/visualizations/visualizationGalleryClient";

export const metadata = {
  title: "Visualization gallery · Lychee",
  description: "Inspect canonical Lychee presentation assets with representative data.",
  robots: { index: false, follow: false },
};

export default function VisualizationsPage() {
  return <VisualizationGalleryClient />;
}
