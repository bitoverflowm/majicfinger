# Jarvis operation handbook

Generated from the same operation contracts the planner uses. Jarvis reasons. Lychee executes.

Contract version: 1.0.0.

Unimplemented sources stay unimplemented: NOAA, SPC, rain radar, Novig, OSINT, and other catalog-unavailable integrations.

## Families

### catalog

List and describe implemented Lychee data sources. Unavailable sources stay unavailable.

Operations: catalog.list, catalog.describe

### research

Find, list, and rank markets, events, and wallets with existing Lychee search and list operations.

Operations: research.resolve_entity, research.search_events, research.search_markets, research.list_markets, research.rank_markets, research.search_wallets

### data

Acquire, filter, join, aggregate, derive, and export owned datasets through existing Lychee resolvers.

Operations: data.estimate_query, data.query, data.integration_query, data.materialize, data.continue, data.read_preview, data.read_schema, data.sample, data.filter, data.sort, data.join, data.aggregate, data.transform, data.derive, data.export

### datasets

Attach, refresh, or stop an owned live feed snapshot.

Operations: datasets.attach_live, datasets.stop, datasets.refresh

### workspace

Create, open, read, rename, duplicate, and undo private workspace projects.

Operations: workspace.create, workspace.list, workspace.open, workspace.read, workspace.rename, workspace.duplicate

### tabs

Create, rename, reorder, and remove dashboard tabs.

Operations: tabs.create, tabs.rename, tabs.reorder, tabs.remove

### sheets

Create and edit native dashboard sheets bound to owned datasets.

Operations: sheets.create, sheets.read, sheets.mutate, sheets.filter, sheets.sort, sheets.bucket, sheets.derive, sheets.formula

### charts

Create and edit native charts from bound sheets, including Liveline and presentation presets.

Operations: charts.create, charts.read, charts.update_config, charts.update_style, charts.update_mapping, charts.update_text, charts.change_type, charts.resize, charts.move

### text

Create and style dashboard text blocks.

Operations: text.create, text.update, text.style

### blocks

Move, copy, resize, and delete dashboard blocks.

Operations: blocks.move, blocks.copy, blocks.resize, blocks.delete

### terminal

Open and control Holder Terminal, Market Terminal, Social Signals, Kalshi vs Polymarket, and War Room.

Operations: terminal.open, terminal.read_state, terminal.apply_controls

### map

Set War Room view, projection, filters, and supported layers.

Operations: map.set_view, map.set_projection, map.set_filters, map.toggle_supported_layer

### alerts

Create and manage existing product alerts.

Operations: alerts.create, alerts.list, alerts.update, alerts.pause, alerts.resume, alerts.delete

### publish

Preview, publish, and unpublish with existing permissions and confirmation.

Operations: publish.preview, publish.publish, publish.unpublish, publish.configure_domain

### exports

Preview, create, and download owned exports.

Operations: exports.preview, exports.create, exports.download

### watch

Create and manage durable watches.

Operations: watch.create, watch.list, watch.pause, watch.resume, watch.delete

### pulse

Read and write Jarvis Pulse preferences. Briefings use the same Lychee operations as ordinary research.

Operations: pulse.read_preferences, pulse.write_preferences

### tool

Discover capability families and expand one family without blocking later families.

Operations: tool.discover

## Operations

### tool.discover

List Jarvis capability families and which operations are currently wired.

Examples: What can you do with this chart?; Discover research tools

Parameters:

- `family` (string, optional)

Composition:

- What can you do with this chart?
- Discover research tools

### catalog.list

List Lychee data catalogs, integrations, and registered Jarvis capabilities.

Examples: List data catalogs

Composition:

- List data catalogs

### catalog.describe

Describe one catalog source, including availability, venue, and query fields.

Examples: Describe polymarket trades

Parameters:

- `sourceId` (string, optional)
- `catalogId` (string, optional)
- `datasetId` (string, optional)

Limitations: NOAA, SPC, rain radar, Novig, OSINT, coinGecko, twitter, geckoDex, and wallStreetBets are not implemented sources.

Composition:

- Describe polymarket trades

### research.resolve_entity

Resolve a market, event, ticker, condition id, or venue URL to exact Lychee identities.

Examples: Resolve this Polymarket condition; Find the Bills moneyline

Parameters:

- `query` (string, optional)
- `marketId` (string, optional)
- `condition_id` (string, optional)
- `ticker` (string, optional)
- `url` (string, optional)
- `venue` (string, optional, enum polymarket|kalshi|both)
- `acceptBest` (boolean, optional)

Composition:

- Resolve this Polymarket condition
- Find the Bills moneyline

### research.search_events

Search events by query, venue, category, and date window.

Examples: Search today's NFL events

Parameters:

- `query` (string, optional)
- `venue` (string, optional)
- `category` (string, optional)
- `start_utc` (string, optional)
- `end_utc` (string, optional)
- `limit` (integer, optional)

Composition:

- Search today's NFL events

### research.search_markets

Keyword search for markets. Requires query. Use list_markets or rank_markets when there is no keyword.

Examples: Search open CPI markets

Parameters:

- `query` (string, optional)
- `venue` (string, optional, enum polymarket|kalshi|both)
- `eventId` (string, optional)
- `status` (string, optional)
- `limit` (integer, optional)

Limitations: Requires a keyword, ticker, or name. Listing, ranking, and filtering without a keyword use list_markets or rank_markets.

Downstream: research.resolve_entity, data.materialize, sheets.create

Composition:

- Search open CPI markets

### research.list_markets

List markets with the same filters as Polymarket listMarkets and Kalshi markets discovery. Venue is required. Date filters are market schedule bounds, not traded volume.

Examples: List open Kalshi markets for one series

Parameters:

- `venue` (string, optional, enum polymarket|kalshi|both)
- `limit` (integer, optional)
- `offset` (integer, optional)
- `order` (string, optional)
- `ascending` (boolean, optional)
- `closed` (boolean, optional)
- `active` (boolean, optional)
- `slug` (string, optional)
- `condition_ids` (string, optional)
- `tag_id` (string, optional)
- `volume_num_min` (number, optional)
- `volume_num_max` (number, optional)
- `start_date_min` (string, optional)
- `start_date_max` (string, optional)
- `end_date_min` (string, optional)
- `end_date_max` (string, optional)
- `sports_market_types` (string, optional)
- `id` (string, optional)
- `clob_token_ids` (string, optional)
- `market_maker_address` (string, optional)
- `liquidity_num_min` (number, optional)
- `liquidity_num_max` (number, optional)
- `related_tags` (boolean, optional)
- `cyom` (boolean, optional)
- `uma_resolution_status` (string, optional)
- `game_id` (string, optional)
- `rewards_min_size` (number, optional)
- `question_ids` (string, optional)
- `include_tag` (boolean, optional)
- `mveFilter` (string, optional)
- `minUpdatedTs` (integer, optional)
- `maxUpdatedTs` (integer, optional)
- `minSettledTs` (integer, optional)
- `maxSettledTs` (integer, optional)
- `status` (string, optional)
- `eventTicker` (string, optional)
- `seriesTicker` (string, optional)
- `tickers` (string, optional)
- `cursor` (string, optional)
- `minCreatedTs` (integer, optional)
- `maxCreatedTs` (integer, optional)
- `minCloseTs` (integer, optional)
- `maxCloseTs` (integer, optional)

Defaults: {"limit":20}

Limitations: Date filters are market schedule bounds, not traded volume. A full Gamma page is not the exchange universe.

Downstream: data.filter, data.sort, sheets.create

Composition:

- List open Polymarket markets ordered by volume24hr, then filter or sort the owned dataset.
- Category weather on Polymarket uses listEvents with tag_slug weather, then flatten nested markets. Gamma /markets?tag_slug ignores the tag.

### research.rank_markets

Rank markets by a supported volume or price-change field. windowHours must match a real field. Unsupported windows return a limitation and a labeled alternative, never a substituted metric.

Examples: Rank markets by 24 hour volume on each venue; Rank Polymarket markets by 24 hour price change

Parameters:

- `venue` (string, optional, enum polymarket|kalshi|both)
- `windowHours` (number, optional)
- `metric` (string, optional, enum window_volume|lifetime_volume|price_change)
- `limit` (integer, optional)
- `includeQualifiedAlternative` (boolean, optional)
- `timeZone` (string, optional)

Defaults: {"metric":"window_volume","limit":5,"venue":"both"}

Units: Polymarket Gamma volume is USD volume. Kalshi volume_fp and volume_24h_fp are fixed-point contract volume.

Limitations: Supported Polymarket volume windows: lifetime, 24, 168, 720, 8760 hours. Kalshi: lifetime and 24 hours on a featured or capped scan, not exchange-wide. An unsupported hour window is not replaced with 24 hour volume.

Downstream: data.read_preview, sheets.create, charts.create

Composition:

- Rank Polymarket by 24 hour volume, then sheets.create with the returned datasetId and placeCharts true.
- A six-hour volume question is not this 24 hour field. Retrieve trades for resolved markets and aggregate with data.aggregate, and label the coverage.

### research.search_wallets

Search wallets or trader handles on a supported venue.

Examples: Find this holder wallet

Parameters:

- `query` (string, optional)
- `venue` (string, optional)
- `wallet` (string, optional)
- `limit` (integer, optional)

Composition:

- Find this holder wallet

### data.estimate_query

Estimate rows, bytes, and credits for a historical or catalog query before pulling.

Examples: Estimate a 2024 election markets pull

Parameters:

- `sourceId` (string, optional)
- `catalogId` (string, optional)
- `venue` (string, optional)
- `query` (string, optional)
- `condition_id` (string, optional)
- `ticker` (string, optional)
- `data_type` (string, optional)
- `start_utc` (string, optional)
- `end_utc` (string, optional)
- `rows_requested` (integer, optional)
- `rowsRequested` (integer, optional)

Composition:

- Estimate a 2024 election markets pull

### data.query

Query a catalog dataset through the existing Lychee resolver. Arbitrary SQL is rejected. News headlines use sourceId lychee.newsPulse or news.archive.

Examples: Query polymarket trades for this condition; Query lychee.newsPulse for matched headlines

Parameters:

- `sourceId` (string, optional)
- `catalogId` (string, optional)
- `dataset` (string, optional)
- `venue` (string, optional)
- `condition_id` (string, optional)
- `ticker` (string, optional)
- `query` (string, optional)
- `limit` (integer, optional)
- `proxy_wallet` (string, optional)
- `interval` (string, optional)
- `start_utc` (string, optional)
- `end_utc` (string, optional)

Limitations: Catalog preview does not apply start_utc or end_utc, except news sources which filter publication timestamps. Live matched headlines use lychee.newsPulse. Keyword headline search uses news.archive and a query.

Composition:

- Query polymarket trades for this condition
- Query lychee.newsPulse for matched headlines

### data.integration_query

Run one live or historical integration operation with that integration's own parameters. Hidden, broken, and unimplemented operations are refused.

Examples: List Polymarket markets ordered by volume24hr; Pull Kalshi trades for one ticker between two observation times

Parameters:

- `integrationId` (string, optional)
- `operation` (string, optional)
- `limit` (integer, optional)
- `offset` (integer, optional)
- `order` (string, optional)
- `ascending` (boolean, optional)
- `id` (string, optional)
- `slug` (string, optional)
- `condition_ids` (string, optional)
- `condition_id` (string, optional)
- `market` (string, optional)
- `closed` (boolean, optional)
- `active` (boolean, optional)
- `archived` (boolean, optional)
- `featured` (boolean, optional)
- `tag_id` (string, optional)
- `tag_slug` (string, optional)
- `exclude_tag_id` (string, optional)
- `related_tags` (boolean, optional)
- `cyom` (boolean, optional)
- `include_chat` (boolean, optional)
- `include_template` (boolean, optional)
- `recurrence` (string, optional)
- `liquidity_min` (number, optional)
- `liquidity_max` (number, optional)
- `volume_min` (number, optional)
- `volume_max` (number, optional)
- `sports_market_types` (string, optional)
- `clob_token_ids` (string, optional)
- `market_maker_address` (string, optional)
- `liquidity_num_min` (number, optional)
- `liquidity_num_max` (number, optional)
- `volume_num_min` (number, optional)
- `volume_num_max` (number, optional)
- `uma_resolution_status` (string, optional)
- `game_id` (string, optional)
- `rewards_min_size` (number, optional)
- `question_ids` (string, optional)
- `include_tag` (boolean, optional)
- `outcomeOptimizedFormat` (boolean, optional)
- `minBalance` (number, optional)
- `start_date_min` (string, optional)
- `start_date_max` (string, optional)
- `end_date_min` (string, optional)
- `end_date_max` (string, optional)
- `status` (string, optional)
- `eventTicker` (string, optional)
- `seriesTicker` (string, optional)
- `tickers` (string, optional)
- `ticker` (string, optional)
- `cursor` (string, optional)
- `mveFilter` (string, optional)
- `minCreatedTs` (integer, optional)
- `maxCreatedTs` (integer, optional)
- `minCloseTs` (integer, optional)
- `maxCloseTs` (integer, optional)
- `minUpdatedTs` (integer, optional)
- `maxUpdatedTs` (integer, optional)
- `minSettledTs` (integer, optional)
- `maxSettledTs` (integer, optional)
- `min_ts` (integer, optional)
- `max_ts` (integer, optional)
- `withNestedMarkets` (boolean, optional)
- `category` (string, optional)
- `tag` (string, optional)
- `includeVolume` (boolean, optional)
- `includeProductMetadata` (boolean, optional)
- `depth` (integer, optional)
- `market_tickers` (string, optional)
- `start_ts` (integer, optional)
- `end_ts` (integer, optional)
- `period_interval` (integer, optional)
- `include_latest_before_start` (boolean, optional)
- `feed` (string, optional)
- `symbol` (string, optional)
- `metric_name` (string, optional)
- `time_period` (string, optional)
- `query` (string, optional)
- `venue` (string, optional)
- `data_type` (string, optional)
- `start_utc` (string, optional)
- `end_utc` (string, optional)
- `markets_per_venue` (integer, optional)
- `fields` (array, optional)

Downstream: data.filter, data.sort, data.derive, sheets.create

Composition:

- Pull Kalshi trades for one ticker between min_ts and max_ts, then data.aggregate volume.
- Describe Binance or Chainlink with operation describe. Do not invent a one-shot snapshot.

### data.materialize

Start a durable historical materialization. Continuations use data.continue with the same dataset.

Examples: Pull this market's historical trades

Parameters:

- `catalogId` (string, optional)
- `venue` (string, optional)
- `query` (string, optional)
- `condition_id` (string, optional)
- `ticker` (string, optional)
- `data_type` (string, optional)
- `start_utc` (string, optional)
- `end_utc` (string, optional)
- `limit` (integer, optional)
- `markets_per_venue` (integer, optional)

Limitations: Requires a resolved market identity. This is not an exchange-wide ranking.

Downstream: data.filter, data.aggregate, data.derive, sheets.create

Composition:

- Resolve a market, materialize trades for start_utc and end_utc, then derive notional with Price * Size.

### data.continue

Continue a historical materialization from an owned dataset cursor. Do not charge the original pull twice.

Examples: Continue the previous historical pull

Parameters:

- `datasetId` (string, optional)
- `cursor` (string, optional)
- `next_cursor` (string, optional)
- `limit` (integer, optional)

Composition:

- Continue the previous historical pull

### data.read_preview

Read a bounded preview of an owned dataset.

Examples: Preview this dataset

Parameters:

- `datasetId` (string, required)
- `limit` (integer, optional)

Composition:

- Preview this dataset

### data.read_schema

Read the column schema of an owned dataset.

Examples: Show columns for this dataset

Parameters:

- `datasetId` (string, required)

Composition:

- Show columns for this dataset

### data.sample

Draw a seeded sample from an owned dataset. Sampling markets groups by market or parent event.

Examples: Sample five weather events

Parameters:

- `datasetId` (string, optional)
- `seed` (string, optional)
- `size` (integer, optional)
- `groupBy` (string, optional)

Composition:

- Sample five weather events

### data.filter

Filter an owned dataset with validated column operators.

Examples: Filter trades where size is greater than 100

Parameters:

- `datasetId` (string, optional)
- `columnId` (string, optional)
- `op` (string, optional)
- `value` (unknown, optional)
- `selectColumns` (array, optional)
- `predicates` (array, optional)

Downstream: data.sort, data.aggregate, sheets.create

Composition:

- Filter trades where size is greater than 100

### data.sort

Sort an owned dataset by one column and optionally keep the first rows. Coverage stays that of the source pull.

Examples: Sort this dataset by volume and keep five rows

Parameters:

- `datasetId` (string, optional)
- `columnId` (string, optional)
- `direction` (string, optional, enum asc|desc)
- `limit` (integer, optional)

Limitations: Sorting a retrieved page keeps the source coverage. It is not an exchange-wide ranking.

Downstream: sheets.create, charts.create

Composition:

- Sort this dataset by volume and keep five rows

### data.join

Join two owned datasets on validated column ids. SQL is rejected.

Examples: Join these two sheets on market id

Parameters:

- `leftDatasetId` (string, optional)
- `rightDatasetId` (string, optional)
- `leftKey` (string, optional)
- `rightKey` (string, optional)

Downstream: sheets.create, charts.create

Composition:

- Join these two sheets on market id

### data.aggregate

Aggregate an owned dataset with validated group and metric columns.

Examples: Sum volume by venue

Parameters:

- `datasetId` (string, optional)
- `groupBy` (array, optional)
- `metrics` (array, optional)

Downstream: sheets.create, charts.create

Composition:

- Sum volume by venue

### data.transform

Apply a validated transform or named analysis to an owned dataset.

Examples: Compute tape stats for this dataset

Parameters:

- `datasetId` (string, optional)
- `kind` (string, optional)
- `formula` (string, optional)
- `columnId` (string, optional)

Composition:

- Compute tape stats for this dataset

### data.derive

Create a derived dataset from an owned source using a validated formula.

Examples: Add a notional column

Parameters:

- `datasetId` (string, optional)
- `formula` (string, optional)
- `columnId` (string, optional)
- `title` (string, optional)

Downstream: sheets.create, sheets.derive

Composition:

- Add a notional column

### data.export

Export an owned dataset through the existing streaming export path.

Examples: Export this dataset as CSV

Parameters:

- `datasetId` (string, optional)
- `format` (string, optional, enum csv|json|xlsx|parquet)

Composition:

- Export this dataset as CSV

### datasets.attach_live

Attach an existing live feed snapshot to a new server-generated dataset owned by the caller.

Examples: Attach this market's live tape

Parameters:

- `feed` (string, optional)
- `sourceId` (string, optional)
- `condition_id` (string, optional)
- `ticker` (string, optional)
- `limit` (integer, optional)
- `datasetId` (string, optional)

Composition:

- Attach this market's live tape

### datasets.stop

Stop one owned live subscription without touching unrelated consumers.

Examples: Stop this live tape

Parameters:

- `subscriptionId` (string, required)

Composition:

- Stop this live tape

### datasets.refresh

Refresh an owned live subscription using its stored feed identity.

Examples: Refresh this live tape

Parameters:

- `subscriptionId` (string, required)

Composition:

- Refresh this live tape

### workspace.create

Create a private workspace project.

Examples: Create a research dashboard

Parameters:

- `name` (string, optional)
- `projectId` (string, optional)

Composition:

- Create a research dashboard

### workspace.list

List workspace projects authorized for the current actor.

Examples: List my projects

Composition:

- List my projects

### workspace.open

Open an authorized workspace project.

Examples: Open this project

Parameters:

- `projectId` (string, optional)

Composition:

- Open this project

### workspace.read

Read an authorized workspace document and revision.

Examples: Read the current dashboard

Parameters:

- `projectId` (string, optional)

Composition:

- Read the current dashboard

### workspace.rename

Rename an authorized workspace project.

Examples: Rename this project

Parameters:

- `projectId` (string, optional)
- `name` (string, required)

Composition:

- Rename this project

### workspace.duplicate

Duplicate an authorized workspace project.

Examples: Duplicate this project

Parameters:

- `projectId` (string, optional)
- `name` (string, optional)

Composition:

- Duplicate this project

### workspace.undo

Undo the last reversible workspace mutation for an authorized project.

Examples: Undo that

Parameters:

- `projectId` (string, optional)

Composition:

- Undo that

### tabs.create

Create a tab on an authorized project.

Examples: Add a Notes tab

Parameters:

- `projectId` (string, optional)
- `tabId` (string, optional)
- `name` (string, optional)
- `active` (boolean, optional)
- `margins` (object, optional)

Composition:

- Add a Notes tab

### tabs.rename

Rename a tab on an authorized project.

Examples: Rename this tab

Parameters:

- `projectId` (string, optional)
- `tabId` (string, optional)
- `name` (string, optional)

Composition:

- Rename this tab

### tabs.reorder

Reorder tabs on an authorized project.

Examples: Move this tab first

Parameters:

- `projectId` (string, optional)
- `tabIds` (array, optional)

Composition:

- Move this tab first

### tabs.remove

Remove a tab. Requires explicit confirmation.

Examples: Delete this tab

Parameters:

- `projectId` (string, optional)
- `tabId` (string, optional)

Composition:

- Delete this tab

### sheets.create

Create a sheet block on an authorized project, optionally bound to an owned dataset.

Examples: Create a sheet from this dataset

Parameters:

- `projectId` (string, optional)
- `tabId` (string, optional)
- `title` (string, optional)
- `datasetId` (string, optional)
- `role` (string, optional)
- `columns` (array, optional)
- `integrationId` (string, optional)
- `table` (string, optional)
- `placeCharts` (boolean, optional)
- `chartsFirst` (boolean, optional)

Defaults: {"placeCharts":true}

Downstream: charts.create, sheets.derive, sheets.sort

Composition:

- Bind datasetId from the preceding owned result. Native placement stamps descriptor, presentation, and default charts.

### sheets.read

Read a sheet block from an authorized project.

Examples: Read this sheet

Parameters:

- `projectId` (string, optional)
- `tabId` (string, optional)
- `sheetId` (string, optional)

Composition:

- Read this sheet

### sheets.mutate

Mutate sheet title, columns, or a single cell on an authorized project.

Examples: Rename this sheet

Parameters:

- `projectId` (string, optional)
- `tabId` (string, optional)
- `sheetId` (string, optional)
- `title` (string, optional)
- `renameColumn` (object, optional)
- `addColumn` (object, optional)
- `cell` (object, optional)

Composition:

- Rename this sheet

### sheets.sort

Sort a sheet by a validated column id.

Examples: Sort this sheet by volume descending

Parameters:

- `projectId` (string, optional)
- `sheetId` (string, optional)
- `columnId` (string, optional)
- `direction` (string, optional, enum asc|desc)

Composition:

- Sort this sheet by volume descending

### sheets.filter

Filter a sheet by a validated column operator.

Examples: Filter this sheet to Kalshi rows

Parameters:

- `projectId` (string, optional)
- `sheetId` (string, optional)
- `columnId` (string, optional)
- `op` (string, optional)
- `value` (unknown, optional)
- `title` (string, optional)

Composition:

- Filter this sheet to Kalshi rows

### sheets.bucket

Bucket a sheet by a validated column.

Examples: Bucket prices into categories

Parameters:

- `projectId` (string, optional)
- `sheetId` (string, optional)
- `bucketColumn` (string, optional)
- `bucketOutputColumn` (string, optional)
- `bucketMode` (string, optional)
- `valueColumn` (string, optional)
- `op` (string, optional)
- `as` (string, optional)
- `title` (string, optional)

Composition:

- Bucket prices into categories

### sheets.derive

Apply a native function column. Persists the formula, source sheet, and computed values. Placement is column, sheet, or tab.

Examples: Add a notional column

Parameters:

- `projectId` (string, optional)
- `sheetId` (string, optional)
- `formula` (string, optional)
- `columnId` (string, optional)
- `title` (string, optional)
- `sheetTitle` (string, optional)
- `placement` (string, optional, enum column|sheet|tab)
- `tabName` (string, optional)

Composition:

- Add a notional column

### sheets.formula

Set a cell or column formula using the shared formula runtime.

Examples: Set this cell to SUM of volume

Parameters:

- `projectId` (string, optional)
- `sheetId` (string, optional)
- `formula` (string, optional)
- `columnId` (string, optional)
- `col` (integer, optional)
- `row` (integer, optional)

Composition:

- Set this cell to SUM of volume

### charts.create

Create a chart from a real bound sheet. Sample fallback is not used for research charts.

Examples: Create a bar chart from this sheet

Parameters:

- `projectId` (string, optional)
- `tabId` (string, optional)
- `sheetId` (string, optional)
- `datasetId` (string, optional)
- `type` (string, optional)
- `style` (string, optional)
- `title` (string, optional)
- `width` (number, optional)
- `height` (number, optional)

Downstream: charts.update_mapping, charts.update_text, charts.change_type

Composition:

- Follow-up plot that binds the preceding sheet or dataset. Do not invent sample rows.

### charts.read

Read the persisted chart design, mapping, and size.

Examples: Read this chart

Parameters:

- `projectId` (string, optional)
- `tabId` (string, optional)
- `chartId` (string, optional)

Composition:

- Read this chart

### charts.update_config

Patch typed chart option fields. Arbitrary JSON config is rejected.

Examples: Turn off grid lines

Parameters:

- `projectId` (string, optional)
- `chartId` (string, optional)
- `field` (string, optional)
- `key` (string, optional)
- `value` (unknown, optional)
- `fields` (array, optional)

Composition:

- Turn off grid lines

### charts.update_style

Change a chart style or typed style fields without replacing unrelated options.

Examples: Use the compact chart style

Parameters:

- `projectId` (string, optional)
- `chartId` (string, optional)
- `style` (string, optional)
- `field` (string, optional)
- `key` (string, optional)
- `value` (unknown, optional)
- `fields` (array, optional)

Composition:

- Use the compact chart style

### charts.update_mapping

Update chart x/y/series mapping against the bound sheet schema.

Examples: Map the second series to volume

Parameters:

- `projectId` (string, optional)
- `chartId` (string, optional)
- `sheetId` (string, optional)
- `field` (string, optional)
- `columnId` (string, optional)
- `columnIndex` (integer, optional)
- `value` (unknown, optional)
- `mapping` (object, optional)

Composition:

- Map the second series to volume

### charts.update_text

Update chart title, subtitle, axis labels, or citation text and optional format.

Examples: Make this chart title 24px; Add this source citation

Parameters:

- `projectId` (string, optional)
- `chartId` (string, optional)
- `role` (string, optional)
- `text` (string, optional)
- `format` (object, optional)

Composition:

- Make this chart title 24px
- Add this source citation

### charts.change_type

Change chart type while preserving compatible design options.

Examples: Change this chart to a line chart

Parameters:

- `projectId` (string, optional)
- `chartId` (string, optional)
- `type` (string, optional)
- `style` (string, optional)

Composition:

- Change this chart to a line chart

### charts.resize

Resize a chart block and optional inner chart height.

Examples: Make this chart 1080 by 1350

Parameters:

- `projectId` (string, optional)
- `chartId` (string, optional)
- `width` (number, optional)
- `height` (number, optional)
- `chartHeight` (number, optional)

Composition:

- Make this chart 1080 by 1350

### charts.move

Move a chart block on the canvas.

Examples: Move this chart to the right

Parameters:

- `projectId` (string, optional)
- `chartId` (string, optional)
- `x` (number, optional)
- `y` (number, optional)

Composition:

- Move this chart to the right

### text.create

Create a text block on an authorized project.

Examples: Add a title block

Parameters:

- `projectId` (string, optional)
- `tabId` (string, optional)
- `title` (string, optional)
- `body` (string, optional)
- `text` (string, optional)
- `textVariant` (string, optional)

Composition:

- Add a title block

### text.update

Update text block title, body, or safe link.

Examples: Change this caption

Parameters:

- `projectId` (string, optional)
- `blockId` (string, optional)
- `title` (string, optional)
- `body` (string, optional)
- `text` (string, optional)
- `href` (string, optional)

Composition:

- Change this caption

### text.style

Update text block typography using the persisted text theme schema.

Examples: Make this heading bold

Parameters:

- `projectId` (string, optional)
- `blockId` (string, optional)
- `textTheme` (object, optional)

Composition:

- Make this heading bold

### blocks.move

Move a block, optionally to another tab.

Examples: Move this block

Parameters:

- `projectId` (string, optional)
- `tabId` (string, optional)
- `toTabId` (string, optional)
- `blockId` (string, optional)
- `x` (number, optional)
- `y` (number, optional)

Composition:

- Move this block

### blocks.copy

Copy a block onto the same or another tab.

Examples: Copy this chart

Parameters:

- `projectId` (string, optional)
- `blockId` (string, optional)
- `toTabId` (string, optional)

Composition:

- Copy this chart

### blocks.resize

Resize a block.

Examples: Make this block wider

Parameters:

- `projectId` (string, optional)
- `blockId` (string, optional)
- `w` (number, optional)
- `h` (number, optional)
- `width` (number, optional)
- `height` (number, optional)

Composition:

- Make this block wider

### blocks.delete

Delete a block. Requires explicit confirmation.

Examples: Delete this block

Parameters:

- `projectId` (string, optional)
- `blockId` (string, optional)
- `tabId` (string, optional)

Composition:

- Delete this block

### layout.set_margins

Set tab margins using the existing layout schema.

Examples: Increase dashboard margins

Parameters:

- `projectId` (string, optional)
- `tabId` (string, optional)
- `margins` (object, optional)

Composition:

- Increase dashboard margins

### terminal.open

Open a real terminal surface on the active authorized client.

Examples: Open War Room

Parameters:

- `surface` (string, optional)
- `clientId` (string, optional)
- `projectId` (string, optional)

Composition:

- Open War Room

### terminal.read_state

Read the current terminal view state for the active client.

Examples: What is selected on this terminal?

Parameters:

- `surface` (string, optional)
- `clientId` (string, optional)

Composition:

- What is selected on this terminal?

### terminal.apply_controls

Apply a typed terminal control to the active client. Nested args stay structured data.

Examples: Switch War Room to 2D; Select this market

Parameters:

- `surface` (string, optional)
- `clientId` (string, optional)
- `projectId` (string, optional)
- `control` (string, optional)
- `controlId` (string, optional)
- `value` (unknown, optional)
- `query` (string, optional)
- `marketId` (string, optional)
- `conditionId` (string, optional)
- `ticker` (string, optional)
- `walletId` (string, optional)
- `layerId` (string, optional)
- `layer` (string, optional)

Composition:

- Switch War Room to 2D
- Select this market

### map.set_view

Set War Room map center, zoom, or place.

Examples: Zoom into New York

Parameters:

- `surface` (string, optional)
- `clientId` (string, optional)
- `place` (string, optional)
- `zoom` (number, optional)
- `lon` (number, optional)
- `lat` (number, optional)
- `lng` (number, optional)

Composition:

- Zoom into New York

### map.set_projection

Set War Room projection when the product supports it.

Examples: Switch to 2D

Parameters:

- `surface` (string, optional)
- `clientId` (string, optional)
- `projection` (string, optional)
- `value` (string, optional)

Composition:

- Switch to 2D

### map.set_filters

Set War Room venue, category, and tradable filters.

Examples: Show weather markets that are tradable

Parameters:

- `surface` (string, optional)
- `clientId` (string, optional)
- `categoryId` (string, optional)
- `category` (string, optional)
- `venue` (string, optional)
- `feed` (string, optional)

Composition:

- Show weather markets that are tradable

### map.toggle_supported_layer

Toggle a supported War Room layer. Unimplemented weather or OSINT layers stay unavailable.

Examples: Turn on the trade feed

Parameters:

- `surface` (string, optional)
- `clientId` (string, optional)
- `layerId` (string, optional)
- `layer` (string, optional)
- `enabled` (boolean, optional)

Composition:

- Turn on the trade feed

### alerts.create

Create an alert through existing product alert controls when durable watches are available.

Examples: Alert me on large trades

Parameters:

- `surface` (string, optional)
- `clientId` (string, optional)
- `control` (string, optional)
- `marketId` (string, optional)
- `threshold` (number, optional)

Composition:

- Alert me on large trades

### alerts.list

List alerts visible to the current actor.

Examples: List my alerts

Parameters:

- `surface` (string, optional)

Composition:

- List my alerts

### alerts.update

Update an existing alert.

Examples: Change this alert threshold

Parameters:

- `surface` (string, optional)
- `control` (string, optional)
- `threshold` (number, optional)

Composition:

- Change this alert threshold

### alerts.pause

Pause an alert.

Examples: Pause this alert

Parameters:

- `surface` (string, optional)
- `control` (string, optional)

Composition:

- Pause this alert

### alerts.resume

Resume an alert.

Examples: Resume this alert

Parameters:

- `surface` (string, optional)
- `control` (string, optional)

Composition:

- Resume this alert

### alerts.delete

Delete an alert. Requires explicit confirmation.

Examples: Delete this alert

Parameters:

- `surface` (string, optional)
- `control` (string, optional)

Composition:

- Delete this alert

### watch.create

Create a durable watch when the watch executor is available.

Examples: Watch this market for large trades

Parameters:

- `surface` (string, optional)
- `marketId` (string, optional)
- `ticker` (string, optional)
- `condition_id` (string, optional)
- `threshold` (number, optional)

Composition:

- Watch this market for large trades

### watch.list

List durable watches for the current actor.

Examples: List my watches

Composition:

- List my watches

### watch.pause

Pause a durable watch.

Examples: Pause this watch

Parameters:

- `watchId` (string, optional)

Composition:

- Pause this watch

### watch.resume

Resume a durable watch.

Examples: Resume this watch

Parameters:

- `watchId` (string, optional)

Composition:

- Resume this watch

### watch.delete

Delete a durable watch. Requires explicit confirmation.

Examples: Delete this watch

Parameters:

- `watchId` (string, optional)

Composition:

- Delete this watch

### publish.preview

Preview canonical publication settings without publishing.

Examples: Preview publishing this project

Parameters:

- `projectId` (string, optional)
- `handle` (string, optional)

Composition:

- Preview publishing this project

### publish.publish

Publish a project through the canonical publish path. Requires confirmation.

Examples: Publish this dashboard

Parameters:

- `projectId` (string, optional)
- `handle` (string, optional)

Composition:

- Publish this dashboard

### publish.unpublish

Unpublish a project. Requires confirmation.

Examples: Unpublish this dashboard

Parameters:

- `projectId` (string, optional)

Composition:

- Unpublish this dashboard

### publish.configure_domain

Custom domain configuration. Currently unavailable until hosting is implemented.

Examples: Configure a custom domain

Parameters:

- `projectId` (string, optional)
- `hostname` (string, optional)

Limitations: Custom domain hosting is not implemented.

Composition:

- Configure a custom domain

### exports.preview

Preview an export of an owned dataset or workspace.

Examples: Preview this CSV export

Parameters:

- `projectId` (string, optional)
- `datasetId` (string, optional)
- `format` (string, optional)

Composition:

- Preview this CSV export

### exports.create

Create an export artifact for an owned dataset.

Examples: Export this data as CSV

Parameters:

- `datasetId` (string, optional)
- `format` (string, optional)
- `projectId` (string, optional)

Composition:

- Export this data as CSV

### exports.download

Download a previously created export owned by the actor.

Examples: Download the last export

Parameters:

- `exportId` (string, optional)
- `datasetId` (string, optional)
- `projectId` (string, optional)

Composition:

- Download the last export

### chart_dashboard.text_create

Create free text on a ChartDashboard layout.

Examples: Add a caption to this chart dashboard

Parameters:

- `dashboardId` (string, optional)
- `title` (string, optional)
- `body` (string, optional)
- `text` (string, optional)
- `textVariant` (string, optional)

Composition:

- Add a caption to this chart dashboard

### chart_dashboard.text_update

Update ChartDashboard free text.

Examples: Edit this caption

Parameters:

- `dashboardId` (string, optional)
- `rowId` (string, optional)
- `blockId` (string, optional)
- `body` (string, optional)
- `text` (string, optional)

Composition:

- Edit this caption

### pulse.read_preferences

Read the signed-in user's Jarvis Pulse preferences and default landing.

Examples: What are my Pulse preferences?

Composition:

- What are my Pulse preferences?

### pulse.write_preferences

Write validated Jarvis Pulse preferences for the signed-in user. Applies to the next briefing generation.

Examples: Only NYC weather on Polymarket; Take me straight to my projects

Parameters:

- `utterance` (string, optional)
- `enabled` (boolean, optional)
- `defaultLanding` (string, optional)
- `exchanges` (array, optional)
- `categories` (array, optional)
- `excludedTopics` (array, optional)
- `insightTypes` (array, optional)
- `locations` (array, optional)

Composition:

- Only NYC weather on Polymarket
- Take me straight to my projects

### chart_dashboard.text_style

Style ChartDashboard free text.

Examples: Make this caption larger

Parameters:

- `dashboardId` (string, optional)
- `rowId` (string, optional)
- `blockId` (string, optional)

Composition:

- Make this caption larger

# Jarvis research knowledge

Knowledge version: 1.1.0.

Capability contracts live in `src/lib/jarvis/contract/operations.js` and the operational handbook.
Playbooks live in `src/lib/jarvis/contract/researchKnowledge.js`.
Edit those files, then regenerate with `npm run jarvis:operation-handbook`.

## Presentation

- Highlight: #0d99ff
- Use the existing native presentation registry. Do not invent a second chart mapping.
- Mark headline timestamps and noteworthy transactions on the bound native chart. Highlights use sky blue #0d99ff.
- Research completion, persistence, and canvas visibility are distinct. Do not report canvas success until placement is confirmed.

## Playbooks

### news-to-market-impact

Version: 1.0.0

Investigate whether markets moved around Lychee News headlines, using existing headline-to-market matching, price history, and trades. Temporal association is not causation.

Example questions:

- What happened around the latest Fed headline?
- Did any matched market move after this morning's news?
- Show trades and price history around the headline you just mentioned.
- Investigate the news on this dashboard since I last looked.

Required evidence:

- Headline text, source, and publication timestamp
- Matched market identity on Polymarket and/or Kalshi when a match exists
- Price or trade observations around the publication time, with units

Capabilities: catalog.describe, data.query, research.resolve_entity, research.search_markets, data.materialize, data.integration_query, data.filter, data.aggregate, data.derive, sheets.create, charts.create, charts.update_config, text.create

Quality checks:

- Do not treat demo headlines as live coverage.
- Label missing market identity instead of inventing a match.
- Report source timestamps. Do not claim the article caused the move.

Limitations:

- News matching is lexical and bounded to the existing Lychee News path.
- A 24h volume snapshot is not interval volume around a headline.
- Holder history is optional and may be unavailable.

Fallbacks:

- If no market matches, present the headlines and say market impact was not measured.
- If trades are unavailable, keep the labeled news price window and say the tape was not retrieved.

Visuals: news sheet, price or trade chart with annotations, short finding text

Follow-ups:

- Inspect the trade tape around that headline.
- Compare the matched Kalshi and Polymarket contracts.
- Check whether the same market looks unusual versus its prior equivalent window.

### market-anomaly-investigation

Version: 1.0.0

Decide whether volume, price, or executions are unusual versus a comparable historical baseline. A large number alone is not an anomaly.

Example questions:

- Is trading on this market unusual compared with the previous window of the same length?
- Which recent prints stand out versus the rest of the tape?
- Investigate the price move on the first market you highlighted.
- What looks abnormal since my last visit?

Required evidence:

- Measured value in the requested window
- Equivalent prior window of the same length
- Enough baseline samples to compare
- Units and coverage

Capabilities: research.resolve_entity, research.rank_markets, data.materialize, data.integration_query, data.aggregate, data.sort, sheets.create, charts.create, text.create

Quality checks:

- Reject sampled trading totals compared with a 24h volume snapshot.
- A 24h snapshot may be shown only when labeled as a snapshot.
- Unsupported hour windows stay unsupported.

Limitations:

- Trade inspection is bounded to selected markets, not an exchange-wide tape.
- Wallet identity and insider status are not inferred.

Fallbacks:

- If the baseline is too thin, report the measured window and say the comparison is incomplete.
- If trades cannot be pulled, do not relabel a 24h snapshot as unusual interval activity.

Visuals: native market summary, price or trade chart, underlying trade sheet, finding text

Follow-ups:

- Show the largest prints on that tape.
- Check holders or liquidity if those sources are available.
- See whether a headline landed in the same window.

### cross-venue-investigation

Version: 1.0.0

Compare genuinely matched Kalshi and Polymarket contracts. Distinguish an indicative price gap from executable arbitrage.

Example questions:

- Are Kalshi and Polymarket pricing the same event differently?
- Compare the matched contracts for this market.
- Is that gap executable after bids, asks, and fees?
- Show both venues for the highlighted development.

Required evidence:

- Existing Lychee match with exact or close tier
- Venue-specific prices and units
- Match identity on both venues

Capabilities: research.resolve_entity, research.search_markets, data.integration_query, data.materialize, sheets.create, charts.create, terminal.open, text.create

Quality checks:

- Do not match unrelated titles.
- Do not convert Kalshi contract volume into Polymarket USD volume.
- Do not label a last-price gap as arbitrage.

Limitations:

- Featured Kalshi markets are not an exchange-wide universe.
- Resolution-rule differences can make similar titles incomparable.

Fallbacks:

- If no close match exists, say so and keep venue findings separate.
- If bids or asks are missing, keep the comparison indicative.

Visuals: paired comparison sheet, native market cards or price views, finding text

Follow-ups:

- Pull both order books.
- Compare resolution rules on the matched pair.
- Inspect trades on each venue in the same window.

