"use client";

import ChartDesignRenderer from "./ChartDesignRenderer";
import { useChartSheet } from "./useChartSheet";

export default function DashboardChart({ block, pages, tables, projectId, compact = true }) {
  const data = useChartSheet(block.chartData, pages, tables, projectId);
  return <ChartDesignRenderer design={block.chartDesign} selection={block.chartData} {...data} compact={compact} />;
}
