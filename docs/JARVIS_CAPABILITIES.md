# Jarvis capability inventory

Generated from product schemas and the Jarvis capability registry. Do not edit by hand.

Generator: `src/lib/jarvis/inventory/buildInventory.js`

Inventory is generated from product schemas and the Jarvis capability registry. Unimplemented capabilities are not marked done. Unavailable and permission-gated product features stay explicit.

Regenerate with `npm run jarvis:inventory`. CI runs `npm run jarvis:parity-gate`, which regenerates this file and fails if it is stale or if parity checks fail.

## Counts

| Metric | Count |
|---|---|
| productControls | 1752 |
| registeredCapabilities | 2 |
| registeredExecutors | 0 |
| productBindings | 0 |
| unboundProductControls | 1752 |
| unavailable | 32 |
| permissionGated | 1 |
| implemented | 0 |

## Authoritative sources

- `src/lib/jarvis/contract/registry.js`
- `src/lib/chartDesign.js`
- `src/components/dashboardComposer/chartDesign/chartLabelFormat.js`
- `src/lib/mcp/data/flowsCatalog.js`
- `src/lib/mcp/createServer.js`
- `src/lib/mcp/dispatch.js`
- `src/components/integrationsView/integrationsConfig.js`
- `src/lib/liveFeeds/registry.js`
- `src/lib/workspaceDashboardDocument.js`
- `src/lib/sheetOperations/computeSummaryRow.js`
- `src/lib/sheetOperations/computeMultiSheetSummary.js`
- `src/lib/sheetOperations/bucketTimeIntervals.js`
- `src/lib/sheetOperations/bucketAggFilterOperators.js`
- `src/lib/sheetOperations/bandsConfig.js`
- `src/lib/columnFormula.js`
- `src/lib/sheetFormulaRuntime/formulaModes.js`
- `src/lib/pageTitleTheme.js`
- `src/lib/dashboardFreeTextTheme.js`
- `src/lib/chartCardTextTheme.js`
- `src/lib/workspaceTerminals.js`
- `src/lib/projectsShellLaunch.js`
- `src/components/terminals/holder/holderPanels.jsx`
- `src/lib/markets/exploreCategories.js`
- `src/lib/warRoom/constants.js`
- `src/lib/warRoom/overlayLayers.ts`
- `src/lib/centaur/config.js`
- `src/components/socialSignals/useChartOverlays.ts`
- `src/lib/workspacePublish.js`
- `src/components/dashboardComposer/blockExport.js`
- `src/components/dashboardComposer/chartMotionExport.js`
- `src/lib/visualizations/datasetDescriptor.js`
- `src/lib/visualizations/presetRegistry.js`

## Product controls

| ID | Family | Product | Jarvis | Binding | Source |
|---|---|---|---|---|---|
| `chart.export.gif` | exports | product_present | not_implemented | none | `src/components/dashboardComposer/chartMotionExport.js` |
| `chart.export.jpg` | exports | product_present | not_implemented | none | `src/components/dashboardComposer/chartMotionExport.js` |
| `chart.export.mp4` | exports | product_present | not_implemented | none | `src/components/dashboardComposer/chartMotionExport.js` |
| `chart.export.png` | exports | product_present | not_implemented | none | `src/components/dashboardComposer/chartMotionExport.js` |
| `chart.export.svg` | exports | product_present | not_implemented | none | `src/components/dashboardComposer/chartMotionExport.js` |
| `chart.field.animated.x` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.animated.y` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.area.group` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.area.x` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.area.y` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.bar.group` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.bar.x` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.bar.y` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.calendar.x` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.calendar.y` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.candlestick.high` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.candlestick.low` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.candlestick.open` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.candlestick.volume` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.candlestick.x` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.candlestick.y` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.cohort.period` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.cohort.size` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.cohort.x` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.cohort.y` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.depth.side` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.depth.x` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.depth.y` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.heatmap.group` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.heatmap.heat` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.heatmap.x` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.heatmap.y` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.histogram.y` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.indicator.high` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.indicator.low` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.indicator.open` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.indicator.volume` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.indicator.x` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.indicator.y` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.line.group` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.line.x` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.line.y` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.market.high` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.market.low` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.market.open` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.market.volume` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.market.x` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.market.y` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.orderbook.side` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.orderbook.x` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.orderbook.y` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.pie.x` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.pie.y` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.portfolio.basis` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.portfolio.x` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.portfolio.y` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.price.compare` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.price.x` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.price.y` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.radar.x` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.radar.y` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.radial.x` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.radial.y` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.stats.target` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.stats.x` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.field.stats.y` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.label_format.labelFontSize` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.label_format.labelFontStyle` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.label_format.labelFontWeight` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.option.animated.aggregation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.animation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.animationDelay` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.animationDuration` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.background` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.color` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.color2` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.color3` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.color4` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.color5` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.color6` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.currency` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.curve` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.decimals` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.fillOpacity` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.format` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.grid` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.height` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.label` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.limit` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.loop` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.missing` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.padding` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.palette` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.prefix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.showHeader` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.sort` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.statDisplay` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.statSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.strokeWidth` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.subtitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.suffix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.title` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.tooltip` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.tooltipBackground` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.tooltipColor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.tooltipColumns` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.tooltipCursor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.tooltipFontSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.tooltipFormat` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.tooltipIndicator` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.tooltipLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.tooltipPercent` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.tooltipPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.tooltipTitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.animated.tooltipTotal` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.activeDot` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.aggregation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.allowDecimals` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.animation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.animationDuration` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.background` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.brush` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.color` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.color2` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.color3` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.color4` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.color5` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.color6` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.connectNulls` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.currency` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.curve` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.decimals` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.dots` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.dotSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.fill` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.fillOpacity` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.fontSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.format` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.grid` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.gridColor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.gridHorizontal` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.gridStyle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.gridVertical` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.height` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.labelPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.labels` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.legend` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.legendAlign` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.legendPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.limit` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.marginBottom` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.marginLeft` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.marginRight` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.marginTop` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.missing` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.padding` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.palette` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.prefix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.reference` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.referenceLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.referenceValue` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.showHeader` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.showX` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.showY` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.sort` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.stacking` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.strokeStyle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.strokeWidth` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.subtitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.suffix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.title` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.tooltip` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.tooltipBackground` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.tooltipColor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.tooltipColumns` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.tooltipCursor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.tooltipFontSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.tooltipFormat` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.tooltipIndicator` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.tooltipLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.tooltipPercent` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.tooltipPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.tooltipTitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.tooltipTotal` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.xAngle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.xIcons` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.xLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.xLine` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.xReversed` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.xScale` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.xTicks` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.yAuto` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.yLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.yMax` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.yMin` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.yPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.yReversed` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.yScale` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.yTicks` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.area.yWidth` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.aggregation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.allowDecimals` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.animation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.animationDuration` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.background` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.barBackground` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.barGap` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.barRadius` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.barSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.brush` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.categoryGap` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.color` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.color2` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.color3` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.color4` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.color5` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.color6` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.currency` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.decimals` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.fill` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.fillOpacity` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.fontSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.format` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.grid` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.gridColor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.gridHorizontal` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.gridStyle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.gridVertical` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.height` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.highlight` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.labelContent` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.labelPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.labels` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.legend` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.legendAlign` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.legendPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.limit` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.marginBottom` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.marginLeft` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.marginRight` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.marginTop` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.minPointSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.missing` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.mixed` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.negativeColors` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.orientation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.padding` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.palette` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.prefix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.reference` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.referenceLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.referenceValue` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.showHeader` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.showX` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.showY` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.sort` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.stacking` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.strokeStyle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.strokeWidth` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.subtitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.suffix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.title` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.tooltip` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.tooltipBackground` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.tooltipColor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.tooltipColumns` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.tooltipCursor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.tooltipFontSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.tooltipFormat` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.tooltipIndicator` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.tooltipLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.tooltipPercent` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.tooltipPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.tooltipTitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.tooltipTotal` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.xAngle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.xLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.xLine` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.xReversed` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.xScale` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.xTicks` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.yAuto` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.yLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.yMax` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.yMin` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.yPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.yReversed` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.yScale` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.yTicks` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.bar.yWidth` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.animation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.animationDuration` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.background` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.cell` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.color` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.color2` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.color3` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.color4` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.color5` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.color6` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.currency` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.dailyAggregation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.decimals` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.format` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.height` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.label` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.limit` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.missing` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.padding` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.palette` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.prefix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.showHeader` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.sort` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.subtitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.suffix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.title` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.tooltip` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.tooltipBackground` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.tooltipColor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.tooltipColumns` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.tooltipCursor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.tooltipFontSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.tooltipFormat` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.tooltipIndicator` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.tooltipLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.tooltipPercent` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.tooltipPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.tooltipTitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.calendar.tooltipTotal` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.animation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.animationDuration` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.background` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.color` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.color2` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.color3` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.color4` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.color5` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.color6` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.currency` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.decimals` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.format` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.glow` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.height` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.hollowUp` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.limit` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.missing` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.padding` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.palette` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.prefix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.showHeader` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.showVolume` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.sort` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.spectrumGrid` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.spectrumX` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.spectrumY` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.subtitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.suffix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.title` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.tooltip` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.tooltipBackground` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.tooltipColor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.tooltipColumns` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.tooltipCursor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.tooltipFontSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.tooltipFormat` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.tooltipIndicator` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.tooltipLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.tooltipPercent` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.tooltipPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.tooltipTitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.candlestick.tooltipTotal` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.animation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.animationDuration` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.background` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.color` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.color2` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.color3` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.color4` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.color5` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.color6` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.currency` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.decimals` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.format` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.height` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.label` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.limit` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.missing` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.padding` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.palette` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.periodName` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.prefix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.retentionScale` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.showHeader` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.sort` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.subtitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.suffix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.title` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.tooltip` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.tooltipBackground` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.tooltipColor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.tooltipColumns` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.tooltipCursor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.tooltipFontSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.tooltipFormat` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.tooltipIndicator` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.tooltipLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.tooltipPercent` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.tooltipPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.tooltipTitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.cohort.tooltipTotal` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.animation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.animationDuration` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.background` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.color` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.color2` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.color3` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.color4` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.color5` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.color6` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.currency` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.decimals` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.format` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.glow` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.height` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.levels` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.limit` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.mid` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.missing` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.name` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.padding` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.palette` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.prefix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.showHeader` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.sort` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.spectrumGrid` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.spectrumX` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.spectrumY` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.subtitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.suffix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.symbol` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.title` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.tooltip` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.tooltipBackground` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.tooltipColor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.tooltipColumns` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.tooltipCursor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.tooltipFontSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.tooltipFormat` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.tooltipIndicator` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.tooltipLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.tooltipPercent` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.tooltipPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.tooltipTitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.depth.tooltipTotal` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.aggregation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.animation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.animationDuration` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.background` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.color` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.color2` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.color3` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.color4` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.color5` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.color6` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.currency` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.decimals` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.foldSmall` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.format` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.heatMode` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.height` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.intensity` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.labels` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.legend` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.limit` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.maxTiles` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.missing` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.padding` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.palette` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.prefix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.showHeader` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.sort` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.subtitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.suffix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.tileGap` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.tileRadius` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.tileValue` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.title` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.tooltip` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.tooltipBackground` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.tooltipColor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.tooltipColumns` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.tooltipCursor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.tooltipFontSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.tooltipFormat` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.tooltipIndicator` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.tooltipLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.tooltipPercent` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.tooltipPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.tooltipTitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.heatmap.tooltipTotal` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.animation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.animationDuration` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.background` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.bins` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.color` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.color2` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.color3` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.color4` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.color5` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.color6` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.currency` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.decimals` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.format` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.glow` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.height` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.label` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.limit` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.missing` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.padding` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.palette` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.percentiles` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.prefix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.showHeader` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.sort` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.spectrumGrid` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.spectrumX` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.spectrumY` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.subtitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.suffix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.tailCutoff` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.title` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.tooltip` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.tooltipBackground` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.tooltipColor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.tooltipColumns` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.tooltipCursor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.tooltipFontSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.tooltipFormat` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.tooltipIndicator` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.tooltipLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.tooltipPercent` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.tooltipPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.tooltipTitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.histogram.tooltipTotal` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.animation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.animationDuration` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.background` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.color` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.color2` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.color3` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.color4` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.color5` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.color6` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.currency` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.decimals` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.format` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.glow` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.height` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.limit` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.macdFast` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.macdSignal` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.macdSlow` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.missing` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.name` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.padding` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.palette` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.prefix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.range` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.rsiPeriod` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.showHeader` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.showRangeSelector` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.sort` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.spectrumGrid` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.spectrumX` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.spectrumY` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.subtitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.suffix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.symbol` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.title` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.tooltip` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.tooltipBackground` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.tooltipColor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.tooltipColumns` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.tooltipCursor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.tooltipFontSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.tooltipFormat` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.tooltipIndicator` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.tooltipLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.tooltipPercent` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.tooltipPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.tooltipTitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.indicator.tooltipTotal` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.activeDot` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.aggregation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.allowDecimals` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.animation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.animationDuration` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.background` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.brush` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.color` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.color2` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.color3` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.color4` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.color5` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.color6` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.connectNulls` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.currency` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.curve` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.decimals` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.dots` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.dotSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.dotStyle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.fontSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.format` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.grid` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.gridColor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.gridHorizontal` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.gridStyle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.gridVertical` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.height` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.labelContent` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.labelPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.labels` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.legend` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.legendAlign` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.legendPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.limit` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.marginBottom` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.marginLeft` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.marginRight` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.marginTop` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.missing` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.mixed` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.padding` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.palette` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.prefix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.reference` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.referenceLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.referenceValue` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.showHeader` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.showX` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.showY` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.sort` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.strokeStyle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.strokeWidth` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.subtitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.suffix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.title` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.tooltip` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.tooltipBackground` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.tooltipColor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.tooltipColumns` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.tooltipCursor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.tooltipFontSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.tooltipFormat` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.tooltipIndicator` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.tooltipLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.tooltipPercent` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.tooltipPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.tooltipTitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.tooltipTotal` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.xAngle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.xLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.xLine` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.xReversed` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.xScale` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.xTicks` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.yAuto` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.yLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.yMax` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.yMin` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.yPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.yReversed` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.yScale` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.yTicks` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.line.yWidth` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.animation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.animationDuration` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.background` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.color` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.color2` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.color3` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.color4` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.color5` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.color6` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.compact` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.compactPrice` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.currency` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.decimals` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.format` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.glow` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.height` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.hollowUp` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.limit` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.live` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.marketVariant` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.missing` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.name` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.padding` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.palette` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.prefix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.range` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.showHeader` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.showRangeSelector` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.showVolume` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.sort` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.spectrumGrid` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.spectrumX` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.spectrumY` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.subtitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.suffix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.symbol` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.title` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.tooltip` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.tooltipBackground` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.tooltipColor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.tooltipColumns` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.tooltipCursor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.tooltipFontSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.tooltipFormat` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.tooltipIndicator` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.tooltipLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.tooltipPercent` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.tooltipPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.tooltipTitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.market.tooltipTotal` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.animation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.animationDuration` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.background` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.color` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.color2` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.color3` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.color4` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.color5` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.color6` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.currency` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.decimals` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.format` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.height` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.levels` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.limit` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.live` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.mid` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.missing` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.padding` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.palette` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.prefix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.showHeader` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.sort` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.subtitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.suffix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.symbol` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.title` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.tooltip` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.tooltipBackground` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.tooltipColor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.tooltipColumns` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.tooltipCursor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.tooltipFontSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.tooltipFormat` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.tooltipIndicator` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.tooltipLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.tooltipPercent` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.tooltipPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.tooltipTitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.orderbook.tooltipTotal` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.aggregation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.animation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.animationDuration` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.background` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.centerLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.centerText` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.color` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.color2` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.color3` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.color4` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.color5` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.color6` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.cornerRadius` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.currency` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.decimals` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.endAngle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.format` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.glow` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.height` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.highlight` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.innerRadius` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.interactive` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.labelLine` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.legend` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.legendPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.limit` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.missing` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.nested` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.outerRadius` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.padding` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.paddingAngle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.palette` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.pieLabels` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.prefix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.separator` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.showHeader` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.sort` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.startAngle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.subtitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.suffix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.title` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.tooltip` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.tooltipBackground` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.tooltipColor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.tooltipColumns` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.tooltipCursor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.tooltipFontSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.tooltipFormat` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.tooltipIndicator` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.tooltipLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.tooltipPercent` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.tooltipPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.tooltipTitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.pie.tooltipTotal` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.aggregation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.animation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.animationDuration` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.background` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.color` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.color2` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.color3` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.color4` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.color5` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.color6` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.compact` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.currency` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.decimals` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.format` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.glow` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.height` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.label` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.limit` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.missing` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.padding` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.palette` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.prefix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.range` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.showDrawdown` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.showHeader` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.showRangeSelector` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.sort` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.spectrumGrid` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.spectrumX` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.spectrumY` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.subtitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.suffix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.title` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.tooltip` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.tooltipBackground` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.tooltipColor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.tooltipColumns` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.tooltipCursor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.tooltipFontSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.tooltipFormat` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.tooltipIndicator` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.tooltipLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.tooltipPercent` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.tooltipPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.tooltipTitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.portfolio.tooltipTotal` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.aggregation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.animation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.animationDuration` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.background` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.color` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.color2` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.color3` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.color4` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.color5` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.color6` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.compareLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.currency` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.decimals` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.format` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.glow` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.height` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.limit` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.missing` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.name` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.padding` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.palette` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.prefix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.priceFormat` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.rebase` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.showCompare` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.showHeader` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.sort` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.spectrumGrid` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.spectrumX` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.spectrumY` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.subtitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.suffix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.symbol` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.title` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.tooltip` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.tooltipBackground` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.tooltipColor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.tooltipColumns` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.tooltipCursor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.tooltipFontSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.tooltipFormat` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.tooltipIndicator` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.tooltipLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.tooltipPercent` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.tooltipPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.tooltipTitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.price.tooltipTotal` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.aggregation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.animation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.animationDuration` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.background` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.color` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.color2` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.color3` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.color4` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.color5` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.color6` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.currency` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.decimals` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.dots` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.dotSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.endAngle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.fillOpacity` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.format` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.glow` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.grid` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.gridFill` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.gridStyle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.height` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.labels` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.legend` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.legendPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.limit` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.missing` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.outerRadius` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.padding` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.palette` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.prefix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.radarGrid` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.radialLines` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.showHeader` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.showX` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.showY` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.sort` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.startAngle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.strokeWidth` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.subtitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.suffix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.title` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.tooltip` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.tooltipBackground` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.tooltipColor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.tooltipColumns` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.tooltipCursor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.tooltipFontSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.tooltipFormat` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.tooltipIndicator` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.tooltipLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.tooltipPercent` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.tooltipPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.tooltipTitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.tooltipTotal` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.yMax` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radar.yMin` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.aggregation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.animation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.animationDuration` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.background` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.barBackground` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.centerLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.centerText` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.color` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.color2` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.color3` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.color4` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.color5` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.color6` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.cornerRadius` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.currency` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.decimals` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.endAngle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.format` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.glow` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.grid` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.height` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.innerRadius` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.labels` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.legend` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.legendPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.limit` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.missing` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.outerRadius` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.padding` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.palette` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.prefix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.radialMax` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.showHeader` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.single` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.sort` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.stackedRadial` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.startAngle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.subtitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.suffix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.title` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.tooltip` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.tooltipBackground` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.tooltipColor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.tooltipColumns` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.tooltipCursor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.tooltipFontSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.tooltipFormat` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.tooltipIndicator` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.tooltipLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.tooltipPercent` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.tooltipPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.tooltipTitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.radial.tooltipTotal` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.aggregation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.animation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.animationDuration` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.background` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.caption` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.cardColumns` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.color` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.color2` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.color3` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.color4` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.color5` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.color6` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.currency` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.decimals` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.deltaLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.format` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.goodWhen` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.height` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.limit` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.missing` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.padding` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.palette` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.prefix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.showHeader` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.showProgress` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.sort` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.statAggregation` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.subtitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.suffix` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.targetValue` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.title` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.tooltip` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.tooltipBackground` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.tooltipColor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.tooltipColumns` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.tooltipCursor` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.tooltipFontSize` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.tooltipFormat` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.tooltipIndicator` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.tooltipLabel` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.tooltipPercent` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.tooltipPosition` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.tooltipTitle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.option.stats.tooltipTotal` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.animated.default` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.animated.line` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.area.axes` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.area.default` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.area.gradient` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.area.icons` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.area.interactive` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.area.legend` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.area.linear` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.area.stacked` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.area.stacked-expand` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.area.step` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.bar.active` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.bar.default` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.bar.horizontal` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.bar.interactive` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.bar.label` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.bar.label-custom` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.bar.mixed` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.bar.multiple` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.bar.negative` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.bar.stacked` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.calendar.default` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.calendar.deploys` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.candlestick.hollow` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.candlestick.volume` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.cohort.default` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.cohort.weekly` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.depth.crypto` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.depth.default` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.heatmap.change` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.heatmap.score` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.heatmap.size` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.histogram.default` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.histogram.orders` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.indicator.default` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.indicator.stock` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.line.default` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.line.dots` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.line.dots-colors` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.line.dots-custom` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.line.interactive` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.line.label` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.line.label-custom` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.line.linear` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.line.multiple` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.line.step` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.market.area` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.market.compact` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.market.crypto` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.market.default` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.market.live` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.market.stock` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.orderbook.crypto` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.orderbook.default` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.orderbook.live` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.pie.default` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.pie.donut` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.pie.donut-active` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.pie.donut-text` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.pie.interactive` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.pie.label` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.pie.label-custom` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.pie.label-list` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.pie.legend` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.pie.separator-none` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.pie.spectrum-default` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.pie.spectrum-donut` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.pie.spectrum-glowing` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.pie.spectrum-labels` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.pie.spectrum-padded` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.pie.stacked` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.portfolio.default` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.portfolio.flat` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.price.compare` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.price.default` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.price.stock` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.price.tvl` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.radar.default` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.radar.dots` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.radar.grid-circle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.radar.grid-circle-fill` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.radar.grid-circle-no-lines` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.radar.grid-custom` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.radar.grid-fill` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.radar.grid-none` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.radar.label-custom` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.radar.legend` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.radar.lines-only` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.radar.multiple` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.radar.spectrum-circle` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.radar.spectrum-default` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.radar.spectrum-glowing` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.radar.spectrum-lines` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.radial.default` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.radial.grid` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.radial.label` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.radial.shape` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.radial.spectrum-default` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.radial.spectrum-glowing` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.radial.spectrum-semi` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.radial.stacked` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.radial.text` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.stats.budget` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.style.stats.default` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.text.caption` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.centerLabel` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.compareLabel` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.deltaLabel` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.axis.fontFamily` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.axis.fontSize` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.axis.fontStyle` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.axis.fontWeight` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.axis.underline` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.caption.fontFamily` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.caption.fontSize` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.caption.fontStyle` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.caption.fontWeight` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.caption.underline` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.centerLabel.fontFamily` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.centerLabel.fontSize` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.centerLabel.fontStyle` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.centerLabel.fontWeight` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.centerLabel.underline` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.chartLabel.fontFamily` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.chartLabel.fontSize` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.chartLabel.fontStyle` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.chartLabel.fontWeight` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.chartLabel.underline` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.compareLabel.fontFamily` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.compareLabel.fontSize` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.compareLabel.fontStyle` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.compareLabel.fontWeight` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.compareLabel.underline` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.deltaLabel.fontFamily` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.deltaLabel.fontSize` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.deltaLabel.fontStyle` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.deltaLabel.fontWeight` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.deltaLabel.underline` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.label.fontFamily` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.label.fontSize` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.label.fontStyle` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.label.fontWeight` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.label.underline` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.legend.fontFamily` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.legend.fontSize` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.legend.fontStyle` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.legend.fontWeight` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.legend.underline` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.name.fontFamily` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.name.fontSize` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.name.fontStyle` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.name.fontWeight` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.name.underline` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.referenceLabel.fontFamily` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.referenceLabel.fontSize` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.referenceLabel.fontStyle` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.referenceLabel.fontWeight` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.referenceLabel.underline` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.sample.fontFamily` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.sample.fontSize` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.sample.fontStyle` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.sample.fontWeight` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.sample.underline` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.sourceCaption.fontFamily` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.sourceCaption.fontSize` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.sourceCaption.fontStyle` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.sourceCaption.fontWeight` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.sourceCaption.underline` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.subtitle.fontFamily` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.subtitle.fontSize` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.subtitle.fontStyle` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.subtitle.fontWeight` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.subtitle.underline` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.symbol.fontFamily` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.symbol.fontSize` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.symbol.fontStyle` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.symbol.fontWeight` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.symbol.underline` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.title.fontFamily` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.title.fontSize` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.title.fontStyle` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.title.fontWeight` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.title.underline` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.tooltipTitle.fontFamily` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.tooltipTitle.fontSize` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.tooltipTitle.fontStyle` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.tooltipTitle.fontWeight` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.tooltipTitle.underline` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.xLabel.fontFamily` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.xLabel.fontSize` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.xLabel.fontStyle` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.xLabel.fontWeight` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.xLabel.underline` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.yLabel.fontFamily` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.yLabel.fontSize` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.yLabel.fontStyle` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.yLabel.fontWeight` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.format.yLabel.underline` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.label` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.name` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.referenceLabel` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.sourceCaption` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.subtitle` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.symbol` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.title` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.tooltipTitle` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.xLabel` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.text.yLabel` | charts | product_present | not_implemented | none | `src/components/dashboardComposer/chartDesign/chartLabelFormat.js` |
| `chart.type.animated` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.type.area` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.type.bar` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.type.calendar` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.type.candlestick` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.type.cohort` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.type.depth` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.type.heatmap` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.type.histogram` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.type.indicator` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.type.line` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.type.market` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.type.orderbook` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.type.pie` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.type.portfolio` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.type.price` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.type.radar` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.type.radial` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `chart.type.stats` | charts | product_present | not_implemented | none | `src/lib/chartDesign.js` |
| `dataset.kalshi.candlesticks` | data | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `dataset.kalshi.leaderboard` | data | unavailable: Catalog marks this item next, coming soon, or otherwise not live. | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `dataset.kalshi.market` | data | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `dataset.kalshi.orderbook` | data | unavailable: Catalog marks this item next, coming soon, or otherwise not live. | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `dataset.kalshi.trades` | data | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `dataset.lake.athena_kalshi_trades` | data | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `dataset.lake.athena_markets` | data | partial | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `dataset.lake.athena_polymarket_trades` | data | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `dataset.news.archive` | data | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `dataset.polymarket.biggest_wins` | data | unavailable: Catalog marks this item next, coming soon, or otherwise not live. | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `dataset.polymarket.holders` | data | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `dataset.polymarket.leaderboard` | data | unavailable: Catalog marks this item next, coming soon, or otherwise not live. | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `dataset.polymarket.midpoints` | data | unavailable: Catalog marks this item next, coming soon, or otherwise not live. | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `dataset.polymarket.open_interest` | data | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `dataset.polymarket.orderbook` | data | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `dataset.polymarket.prices` | data | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `dataset.polymarket.trader_activity` | data | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `dataset.polymarket.trader_pnl` | data | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `dataset.polymarket.trader_positions` | data | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `dataset.polymarket.trades` | data | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `dataset.price_stream.binance` | data | unavailable: Catalog marks this item next, coming soon, or otherwise not live. | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `dataset.price_stream.chainlink` | data | unavailable: Catalog marks this item next, coming soon, or otherwise not live. | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `dataset.twitter.search` | data | unavailable: Catalog marks this item next, coming soon, or otherwise not live. | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `flow.active_market_deep_dive` | research | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `flow.athena_lake_materialize` | research | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `flow.bot_realtime_poll` | research | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `flow.calibration_postmortem` | research | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `flow.cross_venue_gap` | research | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `flow.historical_market_data` | research | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `flow.holder_concentration` | research | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `flow.jarvis_proactive` | research | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `flow.kalshi_market_snapshot` | research | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `flow.lookalike_deadlines` | research | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `flow.news_and_social_context` | research | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `flow.price_and_book` | research | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `flow.realtime_webhook_push` | research | unavailable: Catalog marks this item next, coming soon, or otherwise not live. | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `flow.recipe_holder_analysis` | research | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `flow.recipe_trade_history` | research | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `flow.shareable_research` | research | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `flow.trader_deep_dive` | research | product_present | not_implemented | none | `src/lib/mcp/data/flowsCatalog.js` |
| `image.export.jpg` | exports | product_present | not_implemented | none | `src/components/dashboardComposer/blockExport.js` |
| `image.export.png` | exports | product_present | not_implemented | none | `src/components/dashboardComposer/blockExport.js` |
| `image.export.svg` | exports | product_present | not_implemented | none | `src/components/dashboardComposer/blockExport.js` |
| `integration.binance` | data | product_present | not_implemented | none | `src/components/integrationsView/integrationsConfig.js` |
| `integration.censusGov` | data | unavailable: integrationsConfig omits live:true; treated as coming soon / not live. | not_implemented | none | `src/components/integrationsView/integrationsConfig.js` |
| `integration.chainlink` | data | product_present | not_implemented | none | `src/components/integrationsView/integrationsConfig.js` |
| `integration.coinGecko` | data | unavailable: integrationsConfig marks this integration live:false. | not_implemented | none | `src/components/integrationsView/integrationsConfig.js` |
| `integration.crunchbase` | data | unavailable: integrationsConfig omits live:true; treated as coming soon / not live. | not_implemented | none | `src/components/integrationsView/integrationsConfig.js` |
| `integration.geckoDex` | data | unavailable: integrationsConfig marks this integration live:false. | not_implemented | none | `src/components/integrationsView/integrationsConfig.js` |
| `integration.hackerNews` | data | unavailable: integrationsConfig omits live:true; treated as coming soon / not live. | not_implemented | none | `src/components/integrationsView/integrationsConfig.js` |
| `integration.kalshiHistorical` | data | product_present | not_implemented | none | `src/components/integrationsView/integrationsConfig.js` |
| `integration.kalshiHistoricalV2` | data | product_present | not_implemented | none | `src/components/integrationsView/integrationsConfig.js` |
| `integration.kalshiLive` | data | product_present | not_implemented | none | `src/components/integrationsView/integrationsConfig.js` |
| `integration.polymarket` | data | product_present | not_implemented | none | `src/components/integrationsView/integrationsConfig.js` |
| `integration.polymarketHistorical` | data | product_present | not_implemented | none | `src/components/integrationsView/integrationsConfig.js` |
| `integration.productHunt` | data | unavailable: integrationsConfig omits live:true; treated as coming soon / not live. | not_implemented | none | `src/components/integrationsView/integrationsConfig.js` |
| `integration.secEdgar` | data | unavailable: integrationsConfig omits live:true; treated as coming soon / not live. | not_implemented | none | `src/components/integrationsView/integrationsConfig.js` |
| `integration.shortSqueeze` | data | unavailable: integrationsConfig marks this integration live:false. | not_implemented | none | `src/components/integrationsView/integrationsConfig.js` |
| `integration.twitter` | data | unavailable: integrationsConfig marks this integration live:false. | not_implemented | none | `src/components/integrationsView/integrationsConfig.js` |
| `integration.usTreasuries` | data | unavailable: integrationsConfig omits live:true; treated as coming soon / not live. | not_implemented | none | `src/components/integrationsView/integrationsConfig.js` |
| `integration.wallStreetBets` | data | unavailable: integrationsConfig marks this integration live:false. | not_implemented | none | `src/components/integrationsView/integrationsConfig.js` |
| `livefeed.kalshi-live:candlesticks` | datasets | product_present | not_implemented | none | `src/lib/liveFeeds/registry.js` |
| `livefeed.kalshi-live:event_candlesticks` | datasets | product_present | not_implemented | none | `src/lib/liveFeeds/registry.js` |
| `livefeed.kalshi-live:orderbook` | datasets | product_present | not_implemented | none | `src/lib/liveFeeds/registry.js` |
| `livefeed.kalshi-live:trades` | datasets | product_present | not_implemented | none | `src/lib/liveFeeds/registry.js` |
| `map.desk.all` | map | product_present | not_implemented | none | `src/lib/warRoom/constants.js` |
| `map.desk.geopolitics` | map | product_present | not_implemented | none | `src/lib/warRoom/constants.js` |
| `map.desk.weather` | map | product_present | not_implemented | none | `src/lib/warRoom/constants.js` |
| `markets.explore.category.crypto` | terminal | product_present | not_implemented | none | `src/lib/markets/exploreCategories.js` |
| `markets.explore.category.culture` | terminal | product_present | not_implemented | none | `src/lib/markets/exploreCategories.js` |
| `markets.explore.category.economics` | terminal | product_present | not_implemented | none | `src/lib/markets/exploreCategories.js` |
| `markets.explore.category.elections` | terminal | product_present | not_implemented | none | `src/lib/markets/exploreCategories.js` |
| `markets.explore.category.finance` | terminal | product_present | not_implemented | none | `src/lib/markets/exploreCategories.js` |
| `markets.explore.category.geopolitics` | terminal | product_present | not_implemented | none | `src/lib/markets/exploreCategories.js` |
| `markets.explore.category.politics` | terminal | product_present | not_implemented | none | `src/lib/markets/exploreCategories.js` |
| `markets.explore.category.sports` | terminal | product_present | not_implemented | none | `src/lib/markets/exploreCategories.js` |
| `markets.explore.category.tech` | terminal | product_present | not_implemented | none | `src/lib/markets/exploreCategories.js` |
| `markets.explore.category.weather` | terminal | product_present | not_implemented | none | `src/lib/markets/exploreCategories.js` |
| `markets.explore.feed.closed` | terminal | product_present | not_implemented | none | `src/lib/markets/exploreCategories.js` |
| `markets.explore.feed.competitive` | terminal | product_present | not_implemented | none | `src/lib/markets/exploreCategories.js` |
| `markets.explore.feed.liquidity` | terminal | product_present | not_implemented | none | `src/lib/markets/exploreCategories.js` |
| `markets.explore.feed.new` | terminal | product_present | not_implemented | none | `src/lib/markets/exploreCategories.js` |
| `markets.explore.feed.tradable` | terminal | product_present | not_implemented | none | `src/lib/markets/exploreCategories.js` |
| `markets.explore.feed.trending` | terminal | product_present | not_implemented | none | `src/lib/markets/exploreCategories.js` |
| `markets.explore.feed.volume` | terminal | product_present | not_implemented | none | `src/lib/markets/exploreCategories.js` |
| `mcp.add_insight_blocks` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.add_sheet_with_chart` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.analyze_calibration` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.analyze_holders` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.analyze_tape` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.analyze_trader_theme` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.approve_pending` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.call.jarvis_on` | mcp | product_present | not_implemented | none | `src/lib/mcp/dispatch.js` |
| `mcp.call.jarvis_pulse` | mcp | product_present | not_implemented | none | `src/lib/mcp/dispatch.js` |
| `mcp.call.jarvis_research` | mcp | product_present | not_implemented | none | `src/lib/mcp/dispatch.js` |
| `mcp.call.lookup_trades` | mcp | product_present | not_implemented | none | `src/lib/mcp/dispatch.js` |
| `mcp.call.lookup_wallet` | mcp | product_present | not_implemented | none | `src/lib/mcp/dispatch.js` |
| `mcp.call.platform` | mcp | product_present | not_implemented | none | `src/lib/mcp/dispatch.js` |
| `mcp.call.preview_market_activity` | mcp | product_present | not_implemented | none | `src/lib/mcp/dispatch.js` |
| `mcp.call.preview_trader` | mcp | product_present | not_implemented | none | `src/lib/mcp/dispatch.js` |
| `mcp.call.pull_historical_data` | mcp | product_present | not_implemented | none | `src/lib/mcp/dispatch.js` |
| `mcp.call.run_recipe_trade_history` | mcp | product_present | not_implemented | none | `src/lib/mcp/dispatch.js` |
| `mcp.call.search_news` | mcp | product_present | not_implemented | none | `src/lib/mcp/dispatch.js` |
| `mcp.compare_venues` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.create_research_project` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.estimate_pull` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.evaluate_formula` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.explain_lychee_platform` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.get_lookalike_markets` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.get_lychee_skill_score` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.get_most_active_markets` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.get_range` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.get_realtime_snapshot` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.get_usage` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.jarvis_on` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.jarvis_pulse` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.jarvis_research` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.list_capabilities` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.list_crazy_workflows` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.list_datasets` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.list_pending_approvals` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.list_realtime_feeds` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.list_recent_projects` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.list_research_flows` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.list_sheet_formulas` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.lookup_trades` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.lookup_wallet` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.lychee_about` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.lychee_call` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.open_project` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.prepare_full_pull` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.preview_holders` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.preview_kalshi_market` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.preview_market_activity` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.preview_open_interest` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.preview_orderbook` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.preview_prices` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.preview_trader` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.publish_project` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.pull_and_compose` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.pull_historical_data` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.pull_market_bundle` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.pull_trader_bundle` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.run_recipe_holder_analysis` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.run_recipe_trade_history` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.search_closed_markets` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.search_markets` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.search_news` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `mcp.set_cell_formula` | mcp | product_present | not_implemented | none | `src/lib/mcp/createServer.js` |
| `publish.category.crypto` | publish | product_present | not_implemented | none | `src/lib/workspacePublish.js` |
| `publish.category.culture` | publish | product_present | not_implemented | none | `src/lib/workspacePublish.js` |
| `publish.category.economics` | publish | product_present | not_implemented | none | `src/lib/workspacePublish.js` |
| `publish.category.elections` | publish | product_present | not_implemented | none | `src/lib/workspacePublish.js` |
| `publish.category.other` | publish | product_present | not_implemented | none | `src/lib/workspacePublish.js` |
| `publish.category.politics` | publish | product_present | not_implemented | none | `src/lib/workspacePublish.js` |
| `publish.category.science_weather` | publish | product_present | not_implemented | none | `src/lib/workspacePublish.js` |
| `publish.category.sports` | publish | product_present | not_implemented | none | `src/lib/workspacePublish.js` |
| `publish.category.tech_ai` | publish | product_present | not_implemented | none | `src/lib/workspacePublish.js` |
| `publish.category.trader_research` | publish | product_present | not_implemented | none | `src/lib/workspacePublish.js` |
| `publish.limit.description` | publish | product_present | not_implemented | none | `src/lib/workspacePublish.js` |
| `publish.limit.image` | publish | product_present | not_implemented | none | `src/lib/workspacePublish.js` |
| `publish.limit.keyword` | publish | product_present | not_implemented | none | `src/lib/workspacePublish.js` |
| `publish.limit.keywords` | publish | product_present | not_implemented | none | `src/lib/workspacePublish.js` |
| `publish.limit.label` | publish | product_present | not_implemented | none | `src/lib/workspacePublish.js` |
| `publish.limit.labels` | publish | product_present | not_implemented | none | `src/lib/workspacePublish.js` |
| `publish.limit.passwordMax` | publish | product_present | not_implemented | none | `src/lib/workspacePublish.js` |
| `publish.limit.passwordMin` | publish | product_present | not_implemented | none | `src/lib/workspacePublish.js` |
| `publish.limit.seoDescription` | publish | product_present | not_implemented | none | `src/lib/workspacePublish.js` |
| `publish.limit.seoTitle` | publish | product_present | not_implemented | none | `src/lib/workspacePublish.js` |
| `publish.limit.slug` | publish | product_present | not_implemented | none | `src/lib/workspacePublish.js` |
| `publish.limit.title` | publish | product_present | not_implemented | none | `src/lib/workspacePublish.js` |
| `publish.mode.live` | publish | product_present | not_implemented | none | `src/lib/workspacePublish.js` |
| `publish.mode.snapshot` | publish | product_present | not_implemented | none | `src/lib/workspacePublish.js` |
| `publish.visibility.public` | publish | product_present | not_implemented | none | `src/lib/workspacePublish.js` |
| `publish.visibility.unlisted` | publish | product_present | not_implemented | none | `src/lib/workspacePublish.js` |
| `sheet.band.between` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/bandsConfig.js` |
| `sheet.band.eq` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/bandsConfig.js` |
| `sheet.band.gt` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/bandsConfig.js` |
| `sheet.band.gte` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/bandsConfig.js` |
| `sheet.band.lt` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/bandsConfig.js` |
| `sheet.band.lte` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/bandsConfig.js` |
| `sheet.bucket.filter.!=` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/bucketAggFilterOperators.js` |
| `sheet.bucket.filter.<` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/bucketAggFilterOperators.js` |
| `sheet.bucket.filter.<=` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/bucketAggFilterOperators.js` |
| `sheet.bucket.filter.=` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/bucketAggFilterOperators.js` |
| `sheet.bucket.filter.>` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/bucketAggFilterOperators.js` |
| `sheet.bucket.filter.>=` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/bucketAggFilterOperators.js` |
| `sheet.bucket.filter.contains` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/bucketAggFilterOperators.js` |
| `sheet.bucket.filter.is_empty` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/bucketAggFilterOperators.js` |
| `sheet.bucket.filter.is_not_empty` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/bucketAggFilterOperators.js` |
| `sheet.bucket.filter.not_contains` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/bucketAggFilterOperators.js` |
| `sheet.bucket.interval.15_minutes` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/bucketTimeIntervals.js` |
| `sheet.bucket.interval.day` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/bucketTimeIntervals.js` |
| `sheet.bucket.interval.hour` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/bucketTimeIntervals.js` |
| `sheet.bucket.interval.minute` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/bucketTimeIntervals.js` |
| `sheet.bucket.interval.month` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/bucketTimeIntervals.js` |
| `sheet.bucket.interval.second` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/bucketTimeIntervals.js` |
| `sheet.bucket.interval.week` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/bucketTimeIntervals.js` |
| `sheet.bucket.interval.year` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/bucketTimeIntervals.js` |
| `sheet.export.csv` | exports | product_present | not_implemented | none | `src/components/dashboardComposer/blockExport.js` |
| `sheet.export.json` | exports | product_present | not_implemented | none | `src/components/dashboardComposer/blockExport.js` |
| `sheet.export.xlsx` | exports | product_present | not_implemented | none | `src/components/dashboardComposer/blockExport.js` |
| `sheet.formula.ABS` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.AND` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.AVERAGE` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.AVERAGEIF` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.AVERAGEIFS` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.CONCAT` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.COUNT` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.COUNTA` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.COUNTIF` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.COUNTIFS` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.FILTER` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.GROUP` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.IF` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.IFERROR` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.IFS` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.INT` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.LEFT` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.LEN` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.LOWER` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.MAX` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.MID` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.MIN` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.MOD` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.mode.live` | sheets | product_present | not_implemented | none | `src/lib/sheetFormulaRuntime/formulaModes.js` |
| `sheet.formula.mode.snapshot` | sheets | product_present | not_implemented | none | `src/lib/sheetFormulaRuntime/formulaModes.js` |
| `sheet.formula.NOT` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.OR` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.POWER` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.PRODUCT` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.RIGHT` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.ROUND` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.runtime.ABS` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.runtime.AND` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.runtime.AVERAGE` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.runtime.CONCAT` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.runtime.IF` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.runtime.MAX` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.runtime.MIN` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.runtime.NOT` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.runtime.OR` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.runtime.ROUND` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.runtime.SUM` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.SORT` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.SQRT` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.SUM` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.SUMIF` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.SUMIFS` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.SUMPRODUCT` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.SWITCH` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.TEXTJOIN` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.TRIM` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.UNIQUE` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.UPPER` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.VLOOKUP` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.formula.XLOOKUP` | sheets | product_present | not_implemented | none | `src/lib/columnFormula.js` |
| `sheet.multi_summary.avg` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/computeMultiSheetSummary.js` |
| `sheet.multi_summary.count` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/computeMultiSheetSummary.js` |
| `sheet.multi_summary.count_distinct` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/computeMultiSheetSummary.js` |
| `sheet.multi_summary.count_rows` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/computeMultiSheetSummary.js` |
| `sheet.multi_summary.max` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/computeMultiSheetSummary.js` |
| `sheet.multi_summary.mean` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/computeMultiSheetSummary.js` |
| `sheet.multi_summary.median` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/computeMultiSheetSummary.js` |
| `sheet.multi_summary.min` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/computeMultiSheetSummary.js` |
| `sheet.multi_summary.stdev` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/computeMultiSheetSummary.js` |
| `sheet.multi_summary.sum` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/computeMultiSheetSummary.js` |
| `sheet.summary.avg` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/computeSummaryRow.js` |
| `sheet.summary.binary` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/computeSummaryRow.js` |
| `sheet.summary.count` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/computeSummaryRow.js` |
| `sheet.summary.count_distinct` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/computeSummaryRow.js` |
| `sheet.summary.if_else` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/computeSummaryRow.js` |
| `sheet.summary.max` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/computeSummaryRow.js` |
| `sheet.summary.mean` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/computeSummaryRow.js` |
| `sheet.summary.median` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/computeSummaryRow.js` |
| `sheet.summary.min` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/computeSummaryRow.js` |
| `sheet.summary.stdev` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/computeSummaryRow.js` |
| `sheet.summary.sum` | sheets | product_present | not_implemented | none | `src/lib/sheetOperations/computeSummaryRow.js` |
| `shell.historical` | terminal | product_present | not_implemented | none | `src/lib/projectsShellLaunch.js` |
| `shell.holders` | terminal | product_present | not_implemented | none | `src/lib/projectsShellLaunch.js` |
| `shell.integrations` | terminal | product_present | not_implemented | none | `src/lib/projectsShellLaunch.js` |
| `shell.kalshi-vs-polymarket` | terminal | product_present | not_implemented | none | `src/lib/projectsShellLaunch.js` |
| `shell.markets` | terminal | product_present | not_implemented | none | `src/lib/projectsShellLaunch.js` |
| `shell.present` | terminal | product_present | not_implemented | none | `src/lib/projectsShellLaunch.js` |
| `shell.war-room` | terminal | product_present | not_implemented | none | `src/lib/projectsShellLaunch.js` |
| `signals.filter.all` | terminal | product_present | not_implemented | none | `src/lib/centaur/config.js` |
| `signals.filter.commodities` | terminal | product_present | not_implemented | none | `src/lib/centaur/config.js` |
| `signals.filter.crypto` | terminal | product_present | not_implemented | none | `src/lib/centaur/config.js` |
| `signals.filter.fx` | terminal | product_present | not_implemented | none | `src/lib/centaur/config.js` |
| `signals.filter.indices` | terminal | product_present | not_implemented | none | `src/lib/centaur/config.js` |
| `signals.filter.stocks` | terminal | product_present | not_implemented | none | `src/lib/centaur/config.js` |
| `signals.overlay.centaur` | terminal | permission_gated: Centaur overlay requires CENTAUR_REST_DEV or CENTAUR_REST_PROD credentials; it is not an unrestricted public feed. | not_implemented | none | `src/components/socialSignals/useChartOverlays.ts` |
| `signals.overlay.news` | terminal | product_present | not_implemented | none | `src/components/socialSignals/useChartOverlays.ts` |
| `signals.overlay.whales` | terminal | product_present | not_implemented | none | `src/components/socialSignals/useChartOverlays.ts` |
| `terminal.holder` | terminal | product_present | not_implemented | none | `src/lib/workspaceTerminals.js` |
| `terminal.holder.category.combos` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/browse/holderBrowseFeeds.js` |
| `terminal.holder.category.crypto` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/browse/holderBrowseFeeds.js` |
| `terminal.holder.category.culture` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/browse/holderBrowseFeeds.js` |
| `terminal.holder.category.economics` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/browse/holderBrowseFeeds.js` |
| `terminal.holder.category.esports` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/browse/holderBrowseFeeds.js` |
| `terminal.holder.category.finance` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/browse/holderBrowseFeeds.js` |
| `terminal.holder.category.mentions` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/browse/holderBrowseFeeds.js` |
| `terminal.holder.category.politics` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/browse/holderBrowseFeeds.js` |
| `terminal.holder.category.sports` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/browse/holderBrowseFeeds.js` |
| `terminal.holder.category.tech` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/browse/holderBrowseFeeds.js` |
| `terminal.holder.category.weather` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/browse/holderBrowseFeeds.js` |
| `terminal.holder.feed.pnl` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/browse/holderBrowseFeeds.js` |
| `terminal.holder.feed.volume` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/browse/holderBrowseFeeds.js` |
| `terminal.holder.feed.winners` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/browse/holderBrowseFeeds.js` |
| `terminal.holder.flag.bothSides` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderHoldersTable.jsx` |
| `terminal.holder.flag.firstTrade` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderHoldersTable.jsx` |
| `terminal.holder.flag.newWallet` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderHoldersTable.jsx` |
| `terminal.holder.heatmap.pnl` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderHeatmap.jsx` |
| `terminal.holder.heatmap.score` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderHeatmap.jsx` |
| `terminal.holder.heatmap.size` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderHeatmap.jsx` |
| `terminal.holder.panel.browse` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderPanels.jsx` |
| `terminal.holder.panel.intro` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderPanels.jsx` |
| `terminal.holder.panel.market.entry` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderPanels.jsx` |
| `terminal.holder.panel.market.heatmap` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderPanels.jsx` |
| `terminal.holder.panel.market.holders` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderPanels.jsx` |
| `terminal.holder.panel.market.lastPrice` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderPanels.jsx` |
| `terminal.holder.panel.market.price` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderPanels.jsx` |
| `terminal.holder.panel.market.priceNews` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderPanels.jsx` |
| `terminal.holder.panel.market.scores` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderPanels.jsx` |
| `terminal.holder.panel.market.stats` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderPanels.jsx` |
| `terminal.holder.panel.market.supply` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderPanels.jsx` |
| `terminal.holder.panel.market.trades` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderPanels.jsx` |
| `terminal.holder.panel.search` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderPanels.jsx` |
| `terminal.holder.panel.trader.categoryTable` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderPanels.jsx` |
| `terminal.holder.panel.trader.finished` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderPanels.jsx` |
| `terminal.holder.panel.trader.holdEdge` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderPanels.jsx` |
| `terminal.holder.panel.trader.marketFocus` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderPanels.jsx` |
| `terminal.holder.panel.trader.pnl` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderPanels.jsx` |
| `terminal.holder.panel.trader.pnlCategory` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderPanels.jsx` |
| `terminal.holder.panel.trader.pnlPeriod` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderPanels.jsx` |
| `terminal.holder.panel.trader.pnlQuestion` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderPanels.jsx` |
| `terminal.holder.panel.trader.positions` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderPanels.jsx` |
| `terminal.holder.panel.trader.stats` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderPanels.jsx` |
| `terminal.holder.panel.trader.trades` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/holderPanels.jsx` |
| `terminal.holder.period.all` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/browse/holderBrowseFeeds.js` |
| `terminal.holder.period.day` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/browse/holderBrowseFeeds.js` |
| `terminal.holder.period.month` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/browse/holderBrowseFeeds.js` |
| `terminal.holder.period.week` | terminal | product_present | not_implemented | none | `src/components/terminals/holder/browse/holderBrowseFeeds.js` |
| `terminal.view.browse` | terminal | product_present | not_implemented | none | `src/lib/workspaceTerminals.js` |
| `terminal.view.market` | terminal | product_present | not_implemented | none | `src/lib/workspaceTerminals.js` |
| `terminal.view.trader` | terminal | product_present | not_implemented | none | `src/lib/workspaceTerminals.js` |
| `text.theme.chartCardHeading.bold` | text | product_present | not_implemented | none | `src/lib/chartCardTextTheme.js` |
| `text.theme.chartCardHeading.color` | text | product_present | not_implemented | none | `src/lib/chartCardTextTheme.js` |
| `text.theme.chartCardHeading.fontFamily` | text | product_present | not_implemented | none | `src/lib/chartCardTextTheme.js` |
| `text.theme.chartCardHeading.fontSize` | text | product_present | not_implemented | none | `src/lib/chartCardTextTheme.js` |
| `text.theme.chartCardHeading.italic` | text | product_present | not_implemented | none | `src/lib/chartCardTextTheme.js` |
| `text.theme.chartCardHeading.strikethrough` | text | product_present | not_implemented | none | `src/lib/chartCardTextTheme.js` |
| `text.theme.chartCardHeading.textAlign` | text | product_present | not_implemented | none | `src/lib/chartCardTextTheme.js` |
| `text.theme.chartCardHeading.underline` | text | product_present | not_implemented | none | `src/lib/chartCardTextTheme.js` |
| `text.theme.chartCardMicrotext.bold` | text | product_present | not_implemented | none | `src/lib/chartCardTextTheme.js` |
| `text.theme.chartCardMicrotext.color` | text | product_present | not_implemented | none | `src/lib/chartCardTextTheme.js` |
| `text.theme.chartCardMicrotext.fontFamily` | text | product_present | not_implemented | none | `src/lib/chartCardTextTheme.js` |
| `text.theme.chartCardMicrotext.fontSize` | text | product_present | not_implemented | none | `src/lib/chartCardTextTheme.js` |
| `text.theme.chartCardMicrotext.italic` | text | product_present | not_implemented | none | `src/lib/chartCardTextTheme.js` |
| `text.theme.chartCardMicrotext.strikethrough` | text | product_present | not_implemented | none | `src/lib/chartCardTextTheme.js` |
| `text.theme.chartCardMicrotext.textAlign` | text | product_present | not_implemented | none | `src/lib/chartCardTextTheme.js` |
| `text.theme.chartCardMicrotext.underline` | text | product_present | not_implemented | none | `src/lib/chartCardTextTheme.js` |
| `text.theme.chartCardSubheading.bold` | text | product_present | not_implemented | none | `src/lib/chartCardTextTheme.js` |
| `text.theme.chartCardSubheading.color` | text | product_present | not_implemented | none | `src/lib/chartCardTextTheme.js` |
| `text.theme.chartCardSubheading.fontFamily` | text | product_present | not_implemented | none | `src/lib/chartCardTextTheme.js` |
| `text.theme.chartCardSubheading.fontSize` | text | product_present | not_implemented | none | `src/lib/chartCardTextTheme.js` |
| `text.theme.chartCardSubheading.italic` | text | product_present | not_implemented | none | `src/lib/chartCardTextTheme.js` |
| `text.theme.chartCardSubheading.strikethrough` | text | product_present | not_implemented | none | `src/lib/chartCardTextTheme.js` |
| `text.theme.chartCardSubheading.textAlign` | text | product_present | not_implemented | none | `src/lib/chartCardTextTheme.js` |
| `text.theme.chartCardSubheading.underline` | text | product_present | not_implemented | none | `src/lib/chartCardTextTheme.js` |
| `text.theme.freeTextHeading.bold` | text | product_present | not_implemented | none | `src/lib/dashboardFreeTextTheme.js` |
| `text.theme.freeTextHeading.color` | text | product_present | not_implemented | none | `src/lib/dashboardFreeTextTheme.js` |
| `text.theme.freeTextHeading.fontFamily` | text | product_present | not_implemented | none | `src/lib/dashboardFreeTextTheme.js` |
| `text.theme.freeTextHeading.fontSize` | text | product_present | not_implemented | none | `src/lib/dashboardFreeTextTheme.js` |
| `text.theme.freeTextHeading.italic` | text | product_present | not_implemented | none | `src/lib/dashboardFreeTextTheme.js` |
| `text.theme.freeTextHeading.strikethrough` | text | product_present | not_implemented | none | `src/lib/dashboardFreeTextTheme.js` |
| `text.theme.freeTextHeading.textAlign` | text | product_present | not_implemented | none | `src/lib/dashboardFreeTextTheme.js` |
| `text.theme.freeTextHeading.underline` | text | product_present | not_implemented | none | `src/lib/dashboardFreeTextTheme.js` |
| `text.theme.freeTextParagraph.bold` | text | product_present | not_implemented | none | `src/lib/dashboardFreeTextTheme.js` |
| `text.theme.freeTextParagraph.color` | text | product_present | not_implemented | none | `src/lib/dashboardFreeTextTheme.js` |
| `text.theme.freeTextParagraph.fontFamily` | text | product_present | not_implemented | none | `src/lib/dashboardFreeTextTheme.js` |
| `text.theme.freeTextParagraph.fontSize` | text | product_present | not_implemented | none | `src/lib/dashboardFreeTextTheme.js` |
| `text.theme.freeTextParagraph.italic` | text | product_present | not_implemented | none | `src/lib/dashboardFreeTextTheme.js` |
| `text.theme.freeTextParagraph.strikethrough` | text | product_present | not_implemented | none | `src/lib/dashboardFreeTextTheme.js` |
| `text.theme.freeTextParagraph.textAlign` | text | product_present | not_implemented | none | `src/lib/dashboardFreeTextTheme.js` |
| `text.theme.freeTextParagraph.underline` | text | product_present | not_implemented | none | `src/lib/dashboardFreeTextTheme.js` |
| `text.theme.pageSubheading.bold` | text | product_present | not_implemented | none | `src/lib/pageTitleTheme.js` |
| `text.theme.pageSubheading.color` | text | product_present | not_implemented | none | `src/lib/pageTitleTheme.js` |
| `text.theme.pageSubheading.fontFamily` | text | product_present | not_implemented | none | `src/lib/pageTitleTheme.js` |
| `text.theme.pageSubheading.fontSize` | text | product_present | not_implemented | none | `src/lib/pageTitleTheme.js` |
| `text.theme.pageSubheading.italic` | text | product_present | not_implemented | none | `src/lib/pageTitleTheme.js` |
| `text.theme.pageSubheading.strikethrough` | text | product_present | not_implemented | none | `src/lib/pageTitleTheme.js` |
| `text.theme.pageSubheading.textAlign` | text | product_present | not_implemented | none | `src/lib/pageTitleTheme.js` |
| `text.theme.pageSubheading.underline` | text | product_present | not_implemented | none | `src/lib/pageTitleTheme.js` |
| `text.theme.pageTitle.bold` | text | product_present | not_implemented | none | `src/lib/pageTitleTheme.js` |
| `text.theme.pageTitle.color` | text | product_present | not_implemented | none | `src/lib/pageTitleTheme.js` |
| `text.theme.pageTitle.fontFamily` | text | product_present | not_implemented | none | `src/lib/pageTitleTheme.js` |
| `text.theme.pageTitle.fontSize` | text | product_present | not_implemented | none | `src/lib/pageTitleTheme.js` |
| `text.theme.pageTitle.italic` | text | product_present | not_implemented | none | `src/lib/pageTitleTheme.js` |
| `text.theme.pageTitle.strikethrough` | text | product_present | not_implemented | none | `src/lib/pageTitleTheme.js` |
| `text.theme.pageTitle.textAlign` | text | product_present | not_implemented | none | `src/lib/pageTitleTheme.js` |
| `text.theme.pageTitle.underline` | text | product_present | not_implemented | none | `src/lib/pageTitleTheme.js` |
| `visualization.dataset.biggest_wins` | sheets | product_present | not_implemented | none | `src/lib/visualizations/datasetDescriptor.js` |
| `visualization.dataset.candles` | sheets | product_present | not_implemented | none | `src/lib/visualizations/datasetDescriptor.js` |
| `visualization.dataset.events` | sheets | product_present | not_implemented | none | `src/lib/visualizations/datasetDescriptor.js` |
| `visualization.dataset.holder_trades` | sheets | product_present | not_implemented | none | `src/lib/visualizations/datasetDescriptor.js` |
| `visualization.dataset.holders` | sheets | product_present | not_implemented | none | `src/lib/visualizations/datasetDescriptor.js` |
| `visualization.dataset.leaderboard` | sheets | product_present | not_implemented | none | `src/lib/visualizations/datasetDescriptor.js` |
| `visualization.dataset.markets` | sheets | product_present | not_implemented | none | `src/lib/visualizations/datasetDescriptor.js` |
| `visualization.dataset.open_interest` | sheets | product_present | not_implemented | none | `src/lib/visualizations/datasetDescriptor.js` |
| `visualization.dataset.orderbook` | sheets | product_present | not_implemented | none | `src/lib/visualizations/datasetDescriptor.js` |
| `visualization.dataset.positions_closed` | sheets | product_present | not_implemented | none | `src/lib/visualizations/datasetDescriptor.js` |
| `visualization.dataset.positions_open` | sheets | product_present | not_implemented | none | `src/lib/visualizations/datasetDescriptor.js` |
| `visualization.dataset.price_history` | sheets | product_present | not_implemented | none | `src/lib/visualizations/datasetDescriptor.js` |
| `visualization.dataset.quote` | sheets | product_present | not_implemented | none | `src/lib/visualizations/datasetDescriptor.js` |
| `visualization.dataset.series` | sheets | product_present | not_implemented | none | `src/lib/visualizations/datasetDescriptor.js` |
| `visualization.dataset.spread` | sheets | product_present | not_implemented | none | `src/lib/visualizations/datasetDescriptor.js` |
| `visualization.dataset.tick_size` | sheets | product_present | not_implemented | none | `src/lib/visualizations/datasetDescriptor.js` |
| `visualization.dataset.trader_activity` | sheets | product_present | not_implemented | none | `src/lib/visualizations/datasetDescriptor.js` |
| `visualization.dataset.trader_pnl` | sheets | product_present | not_implemented | none | `src/lib/visualizations/datasetDescriptor.js` |
| `visualization.dataset.trader_positions` | sheets | product_present | not_implemented | none | `src/lib/visualizations/datasetDescriptor.js` |
| `visualization.dataset.trades` | sheets | product_present | not_implemented | none | `src/lib/visualizations/datasetDescriptor.js` |
| `visualization.view.activity` | charts | product_present | not_implemented | none | `src/lib/visualizations/presetRegistry.js` |
| `visualization.view.activity-calendar` | charts | product_present | not_implemented | none | `src/lib/visualizations/presetRegistry.js` |
| `visualization.view.bars` | charts | product_present | not_implemented | none | `src/lib/visualizations/presetRegistry.js` |
| `visualization.view.candles` | charts | product_present | not_implemented | none | `src/lib/visualizations/presetRegistry.js` |
| `visualization.view.diverging` | charts | product_present | not_implemented | none | `src/lib/visualizations/presetRegistry.js` |
| `visualization.view.event-lines` | charts | product_present | not_implemented | none | `src/lib/visualizations/presetRegistry.js` |
| `visualization.view.metric` | charts | product_present | not_implemented | none | `src/lib/visualizations/presetRegistry.js` |
| `visualization.view.order-book` | charts | product_present | not_implemented | none | `src/lib/visualizations/presetRegistry.js` |
| `visualization.view.overview` | charts | product_present | not_implemented | none | `src/lib/visualizations/presetRegistry.js` |
| `visualization.view.portfolio` | charts | product_present | not_implemented | none | `src/lib/visualizations/presetRegistry.js` |
| `visualization.view.price` | charts | product_present | not_implemented | none | `src/lib/visualizations/presetRegistry.js` |
| `visualization.view.quote` | charts | product_present | not_implemented | none | `src/lib/visualizations/presetRegistry.js` |
| `visualization.view.stat-cards` | charts | product_present | not_implemented | none | `src/lib/visualizations/presetRegistry.js` |
| `visualization.view.trade-line` | charts | product_present | not_implemented | none | `src/lib/visualizations/presetRegistry.js` |
| `visualization.view.trade-volume` | charts | product_present | not_implemented | none | `src/lib/visualizations/presetRegistry.js` |
| `visualization.view.treemap` | charts | product_present | not_implemented | none | `src/lib/visualizations/presetRegistry.js` |
| `warroom.overlay.hazards.earthquakes` | map | unavailable: overlayLayers.ts keeps future groups gated; emptyOverlaySelection enables none. | not_implemented | none | `src/lib/warRoom/overlayLayers.ts` |
| `warroom.overlay.hazards.fires` | map | unavailable: overlayLayers.ts keeps future groups gated; emptyOverlaySelection enables none. | not_implemented | none | `src/lib/warRoom/overlayLayers.ts` |
| `warroom.overlay.hazards.severe_weather` | map | unavailable: overlayLayers.ts keeps future groups gated; emptyOverlaySelection enables none. | not_implemented | none | `src/lib/warRoom/overlayLayers.ts` |
| `warroom.overlay.intel.conflicts` | map | unavailable: overlayLayers.ts keeps future groups gated; emptyOverlaySelection enables none. | not_implemented | none | `src/lib/warRoom/overlayLayers.ts` |
| `warroom.overlay.intel.global_incidents` | map | unavailable: overlayLayers.ts keeps future groups gated; emptyOverlaySelection enables none. | not_implemented | none | `src/lib/warRoom/overlayLayers.ts` |
| `warroom.overlay.intel.live_alerts` | map | unavailable: overlayLayers.ts keeps future groups gated; emptyOverlaySelection enables none. | not_implemented | none | `src/lib/warRoom/overlayLayers.ts` |
| `warroom.overlay.intel.threats` | map | unavailable: overlayLayers.ts keeps future groups gated; emptyOverlaySelection enables none. | not_implemented | none | `src/lib/warRoom/overlayLayers.ts` |
| `warroom.overlay.monitor.cctv` | map | unavailable: overlayLayers.ts keeps future groups gated; emptyOverlaySelection enables none. | not_implemented | none | `src/lib/warRoom/overlayLayers.ts` |
| `warroom.overlay.monitor.satellite` | map | unavailable: overlayLayers.ts keeps future groups gated; emptyOverlaySelection enables none. | not_implemented | none | `src/lib/warRoom/overlayLayers.ts` |
| `warroom.overlay.weather.rain` | map | unavailable: overlayLayers.ts keeps future groups gated; emptyOverlaySelection enables none. | not_implemented | none | `src/lib/warRoom/overlayLayers.ts` |
| `warroom.overlay.weather.temperature` | map | unavailable: overlayLayers.ts keeps future groups gated; emptyOverlaySelection enables none. | not_implemented | none | `src/lib/warRoom/overlayLayers.ts` |
| `warroom.overlay.weather.wind` | map | unavailable: overlayLayers.ts keeps future groups gated; emptyOverlaySelection enables none. | not_implemented | none | `src/lib/warRoom/overlayLayers.ts` |
| `workspace.block.cards` | blocks | product_present | not_implemented | none | `src/lib/workspaceDashboardDocument.js` |
| `workspace.block.chart` | blocks | product_present | not_implemented | none | `src/lib/workspaceDashboardDocument.js` |
| `workspace.block.function` | blocks | product_present | not_implemented | none | `src/lib/workspaceDashboardDocument.js` |
| `workspace.block.sheet` | blocks | product_present | not_implemented | none | `src/lib/workspaceDashboardDocument.js` |
| `workspace.block.source` | blocks | product_present | not_implemented | none | `src/lib/workspaceDashboardDocument.js` |
| `workspace.block.terminal` | blocks | product_present | not_implemented | none | `src/lib/workspaceDashboardDocument.js` |
| `workspace.block.text` | blocks | product_present | not_implemented | none | `src/lib/workspaceDashboardDocument.js` |

## Registered Jarvis capabilities

| ID | Availability | Executor | Scopes | Metering | Bindings |
|---|---|---|---|---|---|
| `capability.tool.discover` | contract_only | none | jarvis.discover | orient/zero_discovery | 0 |
| `capability.catalog.list` | contract_only | none | jarvis.discover | orient/zero_discovery | 0 |

## Planned family operations

These IDs come from `src/lib/jarvis/contract/families.js`. They are not implemented.

- `capability.catalog.describe` — not_implemented
- `capability.research.resolve_entity` — not_implemented
- `capability.research.search_events` — not_implemented
- `capability.research.search_markets` — not_implemented
- `capability.research.search_wallets` — not_implemented
- `capability.data.estimate_query` — not_implemented
- `capability.data.query` — not_implemented
- `capability.data.materialize` — not_implemented
- `capability.data.continue` — not_implemented
- `capability.data.read_preview` — not_implemented
- `capability.data.read_schema` — not_implemented
- `capability.data.sample` — not_implemented
- `capability.data.filter` — not_implemented
- `capability.data.join` — not_implemented
- `capability.data.aggregate` — not_implemented
- `capability.data.transform` — not_implemented
- `capability.data.derive` — not_implemented
- `capability.data.export` — not_implemented
- `capability.datasets.attach_live` — not_implemented
- `capability.datasets.stop` — not_implemented
- `capability.datasets.refresh` — not_implemented
- `capability.workspace.create` — not_implemented
- `capability.workspace.list` — not_implemented
- `capability.workspace.open` — not_implemented
- `capability.workspace.read` — not_implemented
- `capability.workspace.rename` — not_implemented
- `capability.workspace.duplicate` — not_implemented
- `capability.tabs.create` — not_implemented
- `capability.tabs.rename` — not_implemented
- `capability.tabs.reorder` — not_implemented
- `capability.tabs.remove` — not_implemented
- `capability.sheets.create` — not_implemented
- `capability.sheets.read` — not_implemented
- `capability.sheets.mutate` — not_implemented
- `capability.sheets.filter` — not_implemented
- `capability.sheets.sort` — not_implemented
- `capability.sheets.bucket` — not_implemented
- `capability.sheets.derive` — not_implemented
- `capability.sheets.formula` — not_implemented
- `capability.charts.create` — not_implemented
- `capability.charts.read` — not_implemented
- `capability.charts.update_config` — not_implemented
- `capability.charts.update_style` — not_implemented
- `capability.charts.update_mapping` — not_implemented
- `capability.charts.update_text` — not_implemented
- `capability.charts.change_type` — not_implemented
- `capability.charts.resize` — not_implemented
- `capability.charts.move` — not_implemented
- `capability.text.create` — not_implemented
- `capability.text.update` — not_implemented
- `capability.text.style` — not_implemented
- `capability.blocks.move` — not_implemented
- `capability.blocks.copy` — not_implemented
- `capability.blocks.resize` — not_implemented
- `capability.blocks.delete` — not_implemented
- `capability.terminal.open` — not_implemented
- `capability.terminal.read_state` — not_implemented
- `capability.terminal.apply_controls` — not_implemented
- `capability.map.set_view` — not_implemented
- `capability.map.set_projection` — not_implemented
- `capability.map.set_filters` — not_implemented
- `capability.map.toggle_supported_layer` — not_implemented
- `capability.alerts.create` — not_implemented
- `capability.alerts.list` — not_implemented
- `capability.alerts.update` — not_implemented
- `capability.alerts.pause` — not_implemented
- `capability.alerts.resume` — not_implemented
- `capability.alerts.delete` — not_implemented
- `capability.publish.preview` — not_implemented
- `capability.publish.publish` — not_implemented
- `capability.publish.unpublish` — not_implemented
- `capability.publish.configure_domain` — not_implemented
- `capability.exports.preview` — not_implemented
- `capability.exports.create` — not_implemented
- `capability.exports.download` — not_implemented
- `capability.watch.create` — not_implemented
- `capability.watch.list` — not_implemented
- `capability.watch.pause` — not_implemented
- `capability.watch.resume` — not_implemented
- `capability.watch.delete` — not_implemented

## Unavailable and permission-gated product features

- `dataset.kalshi.leaderboard` — unavailable: Catalog marks this item next, coming soon, or otherwise not live.
- `dataset.kalshi.orderbook` — unavailable: Catalog marks this item next, coming soon, or otherwise not live.
- `dataset.polymarket.biggest_wins` — unavailable: Catalog marks this item next, coming soon, or otherwise not live.
- `dataset.polymarket.leaderboard` — unavailable: Catalog marks this item next, coming soon, or otherwise not live.
- `dataset.polymarket.midpoints` — unavailable: Catalog marks this item next, coming soon, or otherwise not live.
- `dataset.price_stream.binance` — unavailable: Catalog marks this item next, coming soon, or otherwise not live.
- `dataset.price_stream.chainlink` — unavailable: Catalog marks this item next, coming soon, or otherwise not live.
- `dataset.twitter.search` — unavailable: Catalog marks this item next, coming soon, or otherwise not live.
- `flow.realtime_webhook_push` — unavailable: Catalog marks this item next, coming soon, or otherwise not live.
- `integration.censusGov` — unavailable: integrationsConfig omits live:true; treated as coming soon / not live.
- `integration.coinGecko` — unavailable: integrationsConfig marks this integration live:false.
- `integration.crunchbase` — unavailable: integrationsConfig omits live:true; treated as coming soon / not live.
- `integration.geckoDex` — unavailable: integrationsConfig marks this integration live:false.
- `integration.hackerNews` — unavailable: integrationsConfig omits live:true; treated as coming soon / not live.
- `integration.productHunt` — unavailable: integrationsConfig omits live:true; treated as coming soon / not live.
- `integration.secEdgar` — unavailable: integrationsConfig omits live:true; treated as coming soon / not live.
- `integration.shortSqueeze` — unavailable: integrationsConfig marks this integration live:false.
- `integration.twitter` — unavailable: integrationsConfig marks this integration live:false.
- `integration.usTreasuries` — unavailable: integrationsConfig omits live:true; treated as coming soon / not live.
- `integration.wallStreetBets` — unavailable: integrationsConfig marks this integration live:false.
- `signals.overlay.centaur` — permission_gated: Centaur overlay requires CENTAUR_REST_DEV or CENTAUR_REST_PROD credentials; it is not an unrestricted public feed.
- `warroom.overlay.hazards.earthquakes` — unavailable: overlayLayers.ts keeps future groups gated; emptyOverlaySelection enables none.
- `warroom.overlay.hazards.fires` — unavailable: overlayLayers.ts keeps future groups gated; emptyOverlaySelection enables none.
- `warroom.overlay.hazards.severe_weather` — unavailable: overlayLayers.ts keeps future groups gated; emptyOverlaySelection enables none.
- `warroom.overlay.intel.conflicts` — unavailable: overlayLayers.ts keeps future groups gated; emptyOverlaySelection enables none.
- `warroom.overlay.intel.global_incidents` — unavailable: overlayLayers.ts keeps future groups gated; emptyOverlaySelection enables none.
- `warroom.overlay.intel.live_alerts` — unavailable: overlayLayers.ts keeps future groups gated; emptyOverlaySelection enables none.
- `warroom.overlay.intel.threats` — unavailable: overlayLayers.ts keeps future groups gated; emptyOverlaySelection enables none.
- `warroom.overlay.monitor.cctv` — unavailable: overlayLayers.ts keeps future groups gated; emptyOverlaySelection enables none.
- `warroom.overlay.monitor.satellite` — unavailable: overlayLayers.ts keeps future groups gated; emptyOverlaySelection enables none.
- `warroom.overlay.weather.rain` — unavailable: overlayLayers.ts keeps future groups gated; emptyOverlaySelection enables none.
- `warroom.overlay.weather.temperature` — unavailable: overlayLayers.ts keeps future groups gated; emptyOverlaySelection enables none.
- `warroom.overlay.weather.wind` — unavailable: overlayLayers.ts keeps future groups gated; emptyOverlaySelection enables none.

