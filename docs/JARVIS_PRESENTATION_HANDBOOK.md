# Jarvis presentation handbook 1.0.0

This handbook is generated from the canonical visualization registry plus founder-editable overrides. Do not maintain a second copy of executable defaults.

## Where to edit

- Defaults: Change PRESETS or FIELD_NEEDS in src/lib/visualizations/presetRegistry.js, then add a targeted test.
- Descriptors: Change ENDPOINTS field/unit mappings in src/lib/visualizations/datasetDescriptor.js.
- Chart specs: Change chartSpecsForSheet in src/lib/visualizations/sheetCharts.js.
- Overrides: Change PRESENTATION_OVERRIDES in src/lib/visualizations/presentationOverrides.js.
- Verify: `npm run jarvis:presentation-handbook && npm run jarvis:parity-gate`

## Canonical sources

- `src/lib/visualizations/datasetDescriptor.js`
- `src/lib/visualizations/presetRegistry.js`
- `src/lib/visualizations/sheetCharts.js`
- `src/lib/visualizations/nativePlacement.js`
- `src/components/dashboardComposer/integrationRunSheets.js`
- `src/lib/visualizations/presentationOverrides.js`

## Dataset types

`candles`, `trades`, `price_history`, `orderbook`, `quote`, `spread`, `tick_size`, `open_interest`, `markets`, `events`, `series`, `holders`, `leaderboard`, `biggest_wins`, `positions_open`, `positions_closed`, `trader_positions`, `trader_pnl`, `trader_activity`, `holder_trades`

## Preset map

- `candles` → **candles** (Candlesticks)
- `candles:event` → **event-lines** (Event prices)
- `trades:one` → **trade-line** (Trade line)
- `trades:many` → **trade-volume** (Trade volume)
- `price_history` → **price** (Price)
- `price_history:token` → **price** (Outcome price)
- `orderbook` → **order-book** (Order book)
- `quote:midpoint` → **stat-cards** (Midpoint)
- `quote:trade` → **stat-cards** (Last traded price)
- `quote` → **quote** (Bid / ask)
- `quote:market` → **stat-cards** (Market price)
- `spread` → **stat-cards** (Spread)
- `tick_size` → **stat-cards** (Tick size)
- `open_interest` → **metric** (Open interest)
- `markets:one` → **overview** (Market)
- `markets` → **treemap** (24h volume)
- `events:one` → **overview** (Event)
- `events` → **treemap** (24h volume)
- `series:one` → **overview** (Series)
- `series:list` → **treemap** (24h volume)
- `series` → **overview** (Series)
- `holders` → **bars** (Shares)
- `leaderboard` → **bars** (Rank)
- `biggest_wins` → **bars** (Wins)
- `positions_open` → **bars** (Position value)
- `positions_closed` → **diverging** (Realized PnL)
- `trader_positions` → **treemap** (Portfolio)
- `trader_pnl` → **portfolio** (Portfolio)
- `trader_activity` → **activity-calendar** (Daily activity)
- `holder_trades` → **activity** (Buy / sell)

## Placement rules

- Manual integration revealRunSheets and Jarvis sheets.create both use nativePlacement helpers: layoutRunSheets, stampDataset, presentationForRunSheet, nativeChartBlocksForSheet/chartSpecsForSheet, and layoutRunCharts.
- Jarvis sheets.create stamps integrationId, table, pull, dataset, and presentation from the owned dataset catalog id.
- Jarvis charts.create without an explicit type uses the sheet's native chart spec. It does not default to a generic line chart.
- market-summary stays a market-card on the sheet.
- Table-only is valid when chartSpecsForSheet returns no specs.
- Saved user chart choices and explicit type/style requests override defaults.
- Rich tables follow visualPresentationLabel: markets/events/series with value and trader_activity use Rich Table.

## Founder notes

- trades:one maps to trade-line; trades:many maps to trade-volume.
- market-summary is a market-card presentation on the sheet, not a chart block.
- Quote, midpoint, last-trade, and spread snapshots use the existing stat-card path.
- Holder, portfolio, and activity views come from presetRegistry and holder helpers.
- Saved user chart choices and explicit Jarvis chart type/style requests win over these defaults.
