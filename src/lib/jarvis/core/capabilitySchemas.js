/**
 * Provider-compatible capability schemas derived from actual product executors.
 * Model-facing tools must not advertise additionalProperties: true.
 */

const STR = (maxLength = 240) => ({ type: "string", maxLength });
const NUM = () => ({ type: "number" });
const INT = () => ({ type: "integer" });
const BOOL = () => ({ type: "boolean" });
const STR_LIST = (maxItems = 40) => ({
  type: "array",
  maxItems,
  items: { type: "string", maxLength: 240 },
});

function obj(properties, required = []) {
  const schema = {
    type: "object",
    additionalProperties: false,
    properties,
  };
  if (required.length) schema.required = required;
  return schema;
}

const IDS = {
  projectId: STR(80),
  tabId: STR(80),
  toTabId: STR(80),
  sheetId: STR(80),
  chartId: STR(80),
  blockId: STR(80),
  dashboardId: STR(80),
  datasetId: STR(80),
  clientId: STR(120),
  surface: STR(40),
};

const TARGET = obj({
  ...IDS,
  revision: INT(),
});

const CHART_PATCH_FIELDS = obj({
  field: STR(80),
  key: STR(80),
  value: {},
});

const SCHEMAS = {
  "tool.discover": {
    description: "List Jarvis capability families and which operations are currently wired.",
    examples: ["What can you do with this chart?", "Discover research tools"],
    inputSchema: obj({ family: STR(40) }),
  },
  "catalog.list": {
    description: "List Lychee data catalogs, integrations, and registered Jarvis capabilities.",
    examples: ["List data catalogs"],
    inputSchema: obj({}),
  },
  "catalog.describe": {
    description: "Describe one catalog source, including availability, venue, and query fields.",
    examples: ["Describe polymarket trades"],
    inputSchema: obj({ sourceId: STR(120), catalogId: STR(120), datasetId: STR(120) }),
  },
  "research.resolve_entity": {
    description: "Resolve a market, event, ticker, condition id, or venue URL to exact Lychee identities.",
    examples: ["Resolve this Polymarket condition", "Find the Bills moneyline"],
    inputSchema: obj({
      query: STR(240),
      marketId: STR(120),
      condition_id: STR(80),
      ticker: STR(80),
      url: STR(240),
      venue: { type: "string", enum: ["polymarket", "kalshi", "both"] },
      acceptBest: BOOL(),
    }),
  },
  "research.search_events": {
    description: "Search events by query, venue, category, and date window.",
    examples: ["Search today's NFL events"],
    inputSchema: obj({
      query: STR(240),
      venue: STR(40),
      category: STR(80),
      start_utc: STR(40),
      end_utc: STR(40),
      limit: INT(),
    }),
  },
  "research.search_markets": {
    description: "Keyword search for markets. Requires query. Use list_markets or rank_markets when there is no keyword.",
    examples: ["Search open CPI markets"],
    inputSchema: obj({
      query: STR(240),
      venue: { type: "string", enum: ["polymarket", "kalshi", "both"] },
      eventId: STR(120),
      status: STR(40),
      limit: INT(),
    }),
  },
  "research.list_markets": {
    description: "List markets with the same filters as Polymarket listMarkets and Kalshi markets discovery. Venue is required. Date filters are market schedule bounds, not traded volume.",
    examples: ["List open Kalshi markets for one series"],
    inputSchema: obj({
      venue: { type: "string", enum: ["polymarket", "kalshi", "both"] },
      limit: INT(),
      offset: INT(),
      order: STR(40),
      ascending: BOOL(),
      closed: BOOL(),
      active: BOOL(),
      slug: STR(160),
      condition_ids: STR(240),
      tag_id: STR(40),
      volume_num_min: NUM(),
      volume_num_max: NUM(),
      start_date_min: STR(40),
      start_date_max: STR(40),
      end_date_min: STR(40),
      end_date_max: STR(40),
      sports_market_types: STR(120),
      id: STR(240),
      clob_token_ids: STR(240),
      market_maker_address: STR(240),
      liquidity_num_min: NUM(),
      liquidity_num_max: NUM(),
      related_tags: BOOL(),
      cyom: BOOL(),
      uma_resolution_status: STR(40),
      game_id: STR(80),
      rewards_min_size: NUM(),
      question_ids: STR(240),
      include_tag: BOOL(),
      mveFilter: STR(20),
      minUpdatedTs: INT(),
      maxUpdatedTs: INT(),
      minSettledTs: INT(),
      maxSettledTs: INT(),
      status: STR(40),
      eventTicker: STR(80),
      seriesTicker: STR(80),
      tickers: STR(240),
      cursor: STR(240),
      minCreatedTs: INT(),
      maxCreatedTs: INT(),
      minCloseTs: INT(),
      maxCloseTs: INT(),
    }),
  },
  "research.rank_markets": {
    description: "Rank markets by a supported volume or price-change field. windowHours must match a real field. Unsupported windows return a limitation and a labeled alternative, never a substituted metric.",
    examples: ["Rank markets by 24 hour volume on each venue", "Rank Polymarket markets by 24 hour price change"],
    inputSchema: obj({
      venue: { type: "string", enum: ["polymarket", "kalshi", "both"] },
      windowHours: NUM(),
      metric: { type: "string", enum: ["window_volume", "lifetime_volume", "price_change"] },
      limit: INT(),
      includeQualifiedAlternative: BOOL(),
      timeZone: STR(64),
    }),
  },
  "research.search_wallets": {
    description: "Search wallets or trader handles on a supported venue.",
    examples: ["Find this holder wallet"],
    inputSchema: obj({
      query: STR(240),
      venue: STR(40),
      wallet: STR(120),
      limit: INT(),
    }),
  },
  "data.estimate_query": {
    description: "Estimate rows, bytes, and credits for a historical or catalog query before pulling.",
    examples: ["Estimate a 2024 election markets pull"],
    inputSchema: obj({
      sourceId: STR(120),
      catalogId: STR(120),
      venue: STR(40),
      query: STR(240),
      condition_id: STR(80),
      ticker: STR(80),
      data_type: STR(40),
      start_utc: STR(40),
      end_utc: STR(40),
      rows_requested: INT(),
      rowsRequested: INT(),
    }),
  },
  "data.query": {
    description: "Query a catalog dataset through the existing Lychee resolver. Arbitrary SQL is rejected. News headlines use sourceId lychee.newsPulse or news.archive.",
    examples: ["Query polymarket trades for this condition", "Query lychee.newsPulse for matched headlines"],
    inputSchema: obj({
      sourceId: STR(120),
      catalogId: STR(120),
      dataset: STR(120),
      venue: STR(40),
      condition_id: STR(80),
      ticker: STR(80),
      query: STR(240),
      limit: INT(),
      proxy_wallet: STR(80),
      interval: STR(20),
      start_utc: STR(40),
      end_utc: STR(40),
    }),
  },
  "data.integration_query": {
    description: "Run one live or historical integration operation with that integration's own parameters. Hidden, broken, and unimplemented operations are refused.",
    examples: ["List Polymarket markets ordered by volume24hr", "Pull Kalshi trades for one ticker between two observation times"],
    inputSchema: obj({
      integrationId: STR(40),
      operation: STR(40),
      limit: INT(),
      offset: INT(),
      order: STR(40),
      ascending: BOOL(),
      id: STR(120),
      slug: STR(160),
      condition_ids: STR(240),
      condition_id: STR(80),
      market: STR(240),
      closed: BOOL(),
      active: BOOL(),
      archived: BOOL(),
      featured: BOOL(),
      tag_id: STR(40),
      tag_slug: STR(80),
      exclude_tag_id: STR(80),
      related_tags: BOOL(),
      cyom: BOOL(),
      include_chat: BOOL(),
      include_template: BOOL(),
      recurrence: STR(40),
      liquidity_min: NUM(),
      liquidity_max: NUM(),
      volume_min: NUM(),
      volume_max: NUM(),
      sports_market_types: STR(120),
      clob_token_ids: STR(240),
      market_maker_address: STR(240),
      liquidity_num_min: NUM(),
      liquidity_num_max: NUM(),
      volume_num_min: NUM(),
      volume_num_max: NUM(),
      uma_resolution_status: STR(40),
      game_id: STR(80),
      rewards_min_size: NUM(),
      question_ids: STR(240),
      include_tag: BOOL(),
      outcomeOptimizedFormat: BOOL(),
      minBalance: NUM(),
      start_date_min: STR(40),
      start_date_max: STR(40),
      end_date_min: STR(40),
      end_date_max: STR(40),
      status: STR(40),
      eventTicker: STR(80),
      seriesTicker: STR(80),
      tickers: STR(500),
      ticker: STR(80),
      cursor: STR(240),
      mveFilter: STR(20),
      minCreatedTs: INT(),
      maxCreatedTs: INT(),
      minCloseTs: INT(),
      maxCloseTs: INT(),
      minUpdatedTs: INT(),
      maxUpdatedTs: INT(),
      minSettledTs: INT(),
      maxSettledTs: INT(),
      min_ts: INT(),
      max_ts: INT(),
      withNestedMarkets: BOOL(),
      category: STR(80),
      tag: STR(80),
      includeVolume: BOOL(),
      includeProductMetadata: BOOL(),
      depth: INT(),
      market_tickers: STR(500),
      start_ts: INT(),
      end_ts: INT(),
      period_interval: INT(),
      include_latest_before_start: BOOL(),
      feed: STR(40),
      symbol: STR(40),
      metric_name: STR(40),
      time_period: STR(40),
      query: STR(240),
      venue: STR(40),
      data_type: STR(40),
      start_utc: STR(40),
      end_utc: STR(40),
      markets_per_venue: INT(),
      fields: STR_LIST(40),
    }),
  },
  "data.materialize": {
    description: "Start a durable historical materialization. Continuations use data.continue with the same dataset.",
    examples: ["Pull this market's historical trades"],
    inputSchema: obj({
      catalogId: STR(120),
      venue: STR(40),
      query: STR(240),
      condition_id: STR(80),
      ticker: STR(80),
      data_type: STR(40),
      start_utc: STR(40),
      end_utc: STR(40),
      limit: INT(),
      markets_per_venue: INT(),
    }),
  },
  "data.continue": {
    description: "Continue a historical materialization from an owned dataset cursor. Do not charge the original pull twice.",
    examples: ["Continue the previous historical pull"],
    inputSchema: obj({
      datasetId: STR(80),
      cursor: STR(160),
      next_cursor: STR(160),
      limit: INT(),
    }),
  },
  "data.read_preview": {
    description: "Read a bounded preview of an owned dataset.",
    examples: ["Preview this dataset"],
    inputSchema: obj({ datasetId: STR(80), limit: INT() }, ["datasetId"]),
  },
  "data.read_schema": {
    description: "Read the column schema of an owned dataset.",
    examples: ["Show columns for this dataset"],
    inputSchema: obj({ datasetId: STR(80) }, ["datasetId"]),
  },
  "data.sample": {
    description: "Draw a seeded sample from an owned dataset. Sampling markets groups by market or parent event.",
    examples: ["Sample five weather events"],
    inputSchema: obj({
      datasetId: STR(80),
      seed: STR(80),
      size: INT(),
      groupBy: STR(40),
    }),
  },
  "data.filter": {
    description: "Filter an owned dataset with validated column operators.",
    examples: ["Filter trades where size is greater than 100"],
    inputSchema: obj({
      datasetId: STR(80),
      columnId: STR(80),
      op: STR(20),
      value: {},
      selectColumns: STR_LIST(40),
      predicates: { type: "array", maxItems: 12, items: obj({ column: STR(80), op: STR(20), value: {} }) },
    }),
  },
  "data.sort": {
    description: "Sort an owned dataset by one column and optionally keep the first rows. Coverage stays that of the source pull.",
    examples: ["Sort this dataset by volume and keep five rows"],
    inputSchema: obj({
      datasetId: STR(80),
      columnId: STR(80),
      direction: { type: "string", enum: ["asc", "desc"] },
      limit: INT(),
    }),
  },
  "data.join": {
    description: "Join two owned datasets on validated column ids. SQL is rejected.",
    examples: ["Join these two sheets on market id"],
    inputSchema: obj({
      leftDatasetId: STR(80),
      rightDatasetId: STR(80),
      leftKey: STR(80),
      rightKey: STR(80),
    }),
  },
  "data.aggregate": {
    description: "Aggregate an owned dataset with validated group and metric columns.",
    examples: ["Sum volume by venue"],
    inputSchema: obj({
      datasetId: STR(80),
      groupBy: STR_LIST(8),
      metrics: { type: "array", maxItems: 8, items: obj({ column: STR(80), op: STR(20), as: STR(80) }) },
    }),
  },
  "data.transform": {
    description: "Apply a validated transform or named analysis to an owned dataset.",
    examples: ["Compute tape stats for this dataset"],
    inputSchema: obj({
      datasetId: STR(80),
      kind: STR(40),
      formula: STR(400),
      columnId: STR(80),
    }),
  },
  "data.derive": {
    description: "Create a derived dataset from an owned source using a validated formula.",
    examples: ["Add a notional column"],
    inputSchema: obj({
      datasetId: STR(80),
      formula: STR(400),
      columnId: STR(80),
      title: STR(120),
    }),
  },
  "data.export": {
    description: "Export an owned dataset through the existing streaming export path.",
    examples: ["Export this dataset as CSV"],
    inputSchema: obj({
      datasetId: STR(80),
      format: { type: "string", enum: ["csv", "json", "xlsx", "parquet"] },
    }),
  },
  "datasets.attach_live": {
    description: "Attach an existing live feed snapshot to a new server-generated dataset owned by the caller.",
    examples: ["Attach this market's live tape"],
    inputSchema: obj({
      feed: STR(80),
      sourceId: STR(80),
      condition_id: STR(80),
      ticker: STR(80),
      limit: INT(),
      datasetId: STR(80),
    }),
  },
  "datasets.stop": {
    description: "Stop one owned live subscription without touching unrelated consumers.",
    examples: ["Stop this live tape"],
    inputSchema: obj({ subscriptionId: STR(80) }, ["subscriptionId"]),
  },
  "datasets.refresh": {
    description: "Refresh an owned live subscription using its stored feed identity.",
    examples: ["Refresh this live tape"],
    inputSchema: obj({ subscriptionId: STR(80) }, ["subscriptionId"]),
  },
  "workspace.create": {
    description: "Create a private workspace project.",
    examples: ["Create a research dashboard"],
    inputSchema: obj({ name: STR(120), projectId: STR(80) }),
  },
  "workspace.list": {
    description: "List workspace projects authorized for the current actor.",
    examples: ["List my projects"],
    inputSchema: obj({}),
  },
  "workspace.open": {
    description: "Open an authorized workspace project.",
    examples: ["Open this project"],
    inputSchema: obj({ projectId: STR(80) }),
  },
  "workspace.read": {
    description: "Read an authorized workspace document and revision.",
    examples: ["Read the current dashboard"],
    inputSchema: obj({ projectId: STR(80) }),
  },
  "workspace.rename": {
    description: "Rename an authorized workspace project.",
    examples: ["Rename this project"],
    inputSchema: obj({ projectId: STR(80), name: STR(120) }, ["name"]),
  },
  "workspace.duplicate": {
    description: "Duplicate an authorized workspace project.",
    examples: ["Duplicate this project"],
    inputSchema: obj({ projectId: STR(80), name: STR(120) }),
  },
  "workspace.undo": {
    description: "Undo the last reversible workspace mutation for an authorized project.",
    examples: ["Undo that"],
    inputSchema: obj({ projectId: STR(80) }),
  },
  "tabs.create": {
    description: "Create a tab on an authorized project.",
    examples: ["Add a Notes tab"],
    inputSchema: obj({
      projectId: STR(80),
      tabId: STR(80),
      name: STR(80),
      active: BOOL(),
      margins: obj({ top: NUM(), right: NUM(), bottom: NUM(), left: NUM() }),
    }),
  },
  "tabs.rename": {
    description: "Rename a tab on an authorized project.",
    examples: ["Rename this tab"],
    inputSchema: obj({ projectId: STR(80), tabId: STR(80), name: STR(80) }),
  },
  "tabs.reorder": {
    description: "Reorder tabs on an authorized project.",
    examples: ["Move this tab first"],
    inputSchema: obj({ projectId: STR(80), tabIds: STR_LIST(40) }),
  },
  "tabs.remove": {
    description: "Remove a tab. Requires explicit confirmation.",
    examples: ["Delete this tab"],
    inputSchema: obj({ projectId: STR(80), tabId: STR(80) }),
  },
  "sheets.create": {
    description: "Create a sheet block on an authorized project, optionally bound to an owned dataset.",
    examples: ["Create a sheet from this dataset"],
    inputSchema: obj({
      projectId: STR(80),
      tabId: STR(80),
      title: STR(200),
      datasetId: STR(80),
      role: STR(40),
      columns: { type: "array", maxItems: 80, items: obj({ id: STR(80), title: STR(120), type: STR(20) }) },
      integrationId: STR(80),
      table: STR(80),
      placeCharts: BOOL(),
      chartsFirst: BOOL(),
    }),
  },
  "sheets.read": {
    description: "Read a sheet block from an authorized project.",
    examples: ["Read this sheet"],
    inputSchema: obj({ projectId: STR(80), tabId: STR(80), sheetId: STR(80) }),
  },
  "sheets.mutate": {
    description: "Mutate sheet title, columns, or a single cell on an authorized project.",
    examples: ["Rename this sheet"],
    inputSchema: obj({
      projectId: STR(80),
      tabId: STR(80),
      sheetId: STR(80),
      title: STR(200),
      renameColumn: obj({ columnId: STR(80), title: STR(120) }),
      addColumn: obj({ id: STR(80), title: STR(120), type: STR(20) }),
      cell: obj({ columnId: STR(80), col: INT(), row: INT(), value: {} }),
    }),
  },
  "sheets.sort": {
    description: "Sort a sheet by a validated column id.",
    examples: ["Sort this sheet by volume descending"],
    inputSchema: obj({
      projectId: STR(80),
      sheetId: STR(80),
      columnId: STR(80),
      direction: { type: "string", enum: ["asc", "desc"] },
    }),
  },
  "sheets.filter": {
    description: "Filter a sheet by a validated column operator.",
    examples: ["Filter this sheet to Kalshi rows"],
    inputSchema: obj({
      projectId: STR(80),
      sheetId: STR(80),
      columnId: STR(80),
      op: STR(20),
      value: {},
      title: STR(200),
    }),
  },
  "sheets.bucket": {
    description: "Bucket a sheet by a validated column.",
    examples: ["Bucket prices into categories"],
    inputSchema: obj({
      projectId: STR(80),
      sheetId: STR(80),
      bucketColumn: STR(80),
      bucketOutputColumn: STR(80),
      bucketMode: STR(40),
      valueColumn: STR(80),
      op: STR(20),
      as: STR(80),
      title: STR(200),
    }),
  },
  "sheets.derive": {
    description: "Apply a native function column. Persists the formula, source sheet, and computed values. Placement is column, sheet, or tab.",
    examples: ["Add a notional column"],
    inputSchema: obj({
      projectId: STR(80),
      sheetId: STR(80),
      formula: STR(400),
      columnId: STR(80),
      title: STR(120),
      sheetTitle: STR(200),
      placement: { type: "string", enum: ["column", "sheet", "tab"] },
      tabName: STR(80),
    }),
  },
  "sheets.formula": {
    description: "Set a cell or column formula using the shared formula runtime.",
    examples: ["Set this cell to SUM of volume"],
    inputSchema: obj({
      projectId: STR(80),
      sheetId: STR(80),
      formula: STR(400),
      columnId: STR(80),
      col: INT(),
      row: INT(),
    }),
  },
  "charts.create": {
    description: "Create a chart from a real bound sheet. Sample fallback is not used for research charts.",
    examples: ["Create a bar chart from this sheet"],
    inputSchema: obj({
      projectId: STR(80),
      tabId: STR(80),
      sheetId: STR(80),
      datasetId: STR(80),
      type: STR(40),
      style: STR(40),
      title: STR(200),
      width: NUM(),
      height: NUM(),
    }),
  },
  "charts.read": {
    description: "Read the persisted chart design, mapping, and size.",
    examples: ["Read this chart"],
    inputSchema: obj({ projectId: STR(80), tabId: STR(80), chartId: STR(80) }),
  },
  "charts.update_config": {
    description: "Patch typed chart option fields. Arbitrary JSON config is rejected.",
    examples: ["Turn off grid lines"],
    inputSchema: obj({
      projectId: STR(80),
      chartId: STR(80),
      field: STR(80),
      key: STR(80),
      value: {},
      fields: { type: "array", maxItems: 20, items: CHART_PATCH_FIELDS },
    }),
  },
  "charts.update_style": {
    description: "Change a chart style or typed style fields without replacing unrelated options.",
    examples: ["Use the compact chart style"],
    inputSchema: obj({
      projectId: STR(80),
      chartId: STR(80),
      style: STR(40),
      field: STR(80),
      key: STR(80),
      value: {},
      fields: { type: "array", maxItems: 20, items: CHART_PATCH_FIELDS },
    }),
  },
  "charts.update_mapping": {
    description: "Update chart x/y/series mapping against the bound sheet schema.",
    examples: ["Map the second series to volume"],
    inputSchema: obj({
      projectId: STR(80),
      chartId: STR(80),
      sheetId: STR(80),
      field: STR(80),
      columnId: STR(80),
      columnIndex: INT(),
      value: {},
      mapping: { type: "object", additionalProperties: false, properties: {
        x: STR(80),
        y: STR(80),
        series: STR(80),
        group: STR(80),
        color: STR(80),
      } },
    }),
  },
  "charts.update_text": {
    description: "Update chart title, subtitle, axis labels, or citation text and optional format.",
    examples: ["Make this chart title 24px", "Add this source citation"],
    inputSchema: obj({
      projectId: STR(80),
      chartId: STR(80),
      role: STR(40),
      text: STR(400),
      format: { type: "object", additionalProperties: false, properties: {
        fontSize: NUM(),
        fontWeight: STR(20),
        fontStyle: STR(20),
        fontFamily: STR(20),
        underline: BOOL(),
        color: STR(20),
        align: STR(20),
      } },
    }),
  },
  "charts.change_type": {
    description: "Change chart type while preserving compatible design options.",
    examples: ["Change this chart to a line chart"],
    inputSchema: obj({
      projectId: STR(80),
      chartId: STR(80),
      type: STR(40),
      style: STR(40),
    }),
  },
  "charts.resize": {
    description: "Resize a chart block and optional inner chart height.",
    examples: ["Make this chart 1080 by 1350"],
    inputSchema: obj({
      projectId: STR(80),
      chartId: STR(80),
      width: NUM(),
      height: NUM(),
      chartHeight: NUM(),
    }),
  },
  "charts.move": {
    description: "Move a chart block on the canvas.",
    examples: ["Move this chart to the right"],
    inputSchema: obj({ projectId: STR(80), chartId: STR(80), x: NUM(), y: NUM() }),
  },
  "text.create": {
    description: "Create a text block on an authorized project.",
    examples: ["Add a title block"],
    inputSchema: obj({
      projectId: STR(80),
      tabId: STR(80),
      title: STR(200),
      body: STR(4000),
      text: STR(4000),
      textVariant: STR(40),
    }),
  },
  "text.update": {
    description: "Update text block title, body, or safe link.",
    examples: ["Change this caption"],
    inputSchema: obj({
      projectId: STR(80),
      blockId: STR(80),
      title: STR(200),
      body: STR(4000),
      text: STR(4000),
      href: STR(240),
    }),
  },
  "text.style": {
    description: "Update text block typography using the persisted text theme schema.",
    examples: ["Make this heading bold"],
    inputSchema: obj({
      projectId: STR(80),
      blockId: STR(80),
      textTheme: { type: "object", additionalProperties: false, properties: {
        fontSize: NUM(),
        fontWeight: STR(20),
        color: STR(20),
        align: STR(20),
      } },
    }),
  },
  "blocks.move": {
    description: "Move a block, optionally to another tab.",
    examples: ["Move this block"],
    inputSchema: obj({
      projectId: STR(80),
      tabId: STR(80),
      toTabId: STR(80),
      blockId: STR(80),
      x: NUM(),
      y: NUM(),
    }),
  },
  "blocks.copy": {
    description: "Copy a block onto the same or another tab.",
    examples: ["Copy this chart"],
    inputSchema: obj({ projectId: STR(80), blockId: STR(80), toTabId: STR(80) }),
  },
  "blocks.resize": {
    description: "Resize a block.",
    examples: ["Make this block wider"],
    inputSchema: obj({
      projectId: STR(80),
      blockId: STR(80),
      w: NUM(),
      h: NUM(),
      width: NUM(),
      height: NUM(),
    }),
  },
  "blocks.delete": {
    description: "Delete a block. Requires explicit confirmation.",
    examples: ["Delete this block"],
    inputSchema: obj({ projectId: STR(80), blockId: STR(80), tabId: STR(80) }),
  },
  "layout.set_margins": {
    description: "Set tab margins using the existing layout schema.",
    examples: ["Increase dashboard margins"],
    inputSchema: obj({
      projectId: STR(80),
      tabId: STR(80),
      margins: obj({ top: NUM(), right: NUM(), bottom: NUM(), left: NUM() }),
    }),
  },
  "terminal.open": {
    description: "Open a real terminal surface on the active authorized client.",
    examples: ["Open War Room"],
    inputSchema: obj({ surface: STR(40), clientId: STR(120), projectId: STR(80) }),
  },
  "terminal.read_state": {
    description: "Read the current terminal view state for the active client.",
    examples: ["What is selected on this terminal?"],
    inputSchema: obj({ surface: STR(40), clientId: STR(120) }),
  },
  "terminal.apply_controls": {
    description: "Apply a typed terminal control to the active client. Nested args stay structured data.",
    examples: ["Switch War Room to 2D", "Select this market"],
    inputSchema: obj({
      surface: STR(40),
      clientId: STR(120),
      projectId: STR(80),
      control: STR(80),
      controlId: STR(80),
      value: {},
      query: STR(240),
      marketId: STR(120),
      conditionId: STR(80),
      ticker: STR(80),
      walletId: STR(120),
      layerId: STR(80),
      layer: STR(80),
    }),
  },
  "map.set_view": {
    description: "Set War Room map center, zoom, or place.",
    examples: ["Zoom into New York"],
    inputSchema: obj({
      surface: STR(40),
      clientId: STR(120),
      place: STR(80),
      zoom: NUM(),
      lon: NUM(),
      lat: NUM(),
      lng: NUM(),
    }),
  },
  "map.set_projection": {
    description: "Set War Room projection when the product supports it.",
    examples: ["Switch to 2D"],
    inputSchema: obj({
      surface: STR(40),
      clientId: STR(120),
      projection: STR(20),
      value: STR(20),
    }),
  },
  "map.set_filters": {
    description: "Set War Room venue, category, and tradable filters.",
    examples: ["Show weather markets that are tradable"],
    inputSchema: obj({
      surface: STR(40),
      clientId: STR(120),
      categoryId: STR(80),
      category: STR(80),
      venue: STR(40),
      feed: STR(40),
    }),
  },
  "map.toggle_supported_layer": {
    description: "Toggle a supported War Room layer. Unimplemented weather or OSINT layers stay unavailable.",
    examples: ["Turn on the trade feed"],
    inputSchema: obj({
      surface: STR(40),
      clientId: STR(120),
      layerId: STR(80),
      layer: STR(80),
      enabled: BOOL(),
    }),
  },
  "alerts.create": {
    description: "Create an alert through existing product alert controls when durable watches are available.",
    examples: ["Alert me on large trades"],
    inputSchema: obj({
      surface: STR(40),
      clientId: STR(120),
      control: STR(80),
      marketId: STR(120),
      threshold: NUM(),
    }),
  },
  "alerts.list": {
    description: "List alerts visible to the current actor.",
    examples: ["List my alerts"],
    inputSchema: obj({ surface: STR(40) }),
  },
  "alerts.update": {
    description: "Update an existing alert.",
    examples: ["Change this alert threshold"],
    inputSchema: obj({ surface: STR(40), control: STR(80), threshold: NUM() }),
  },
  "alerts.pause": {
    description: "Pause an alert.",
    examples: ["Pause this alert"],
    inputSchema: obj({ surface: STR(40), control: STR(80) }),
  },
  "alerts.resume": {
    description: "Resume an alert.",
    examples: ["Resume this alert"],
    inputSchema: obj({ surface: STR(40), control: STR(80) }),
  },
  "alerts.delete": {
    description: "Delete an alert. Requires explicit confirmation.",
    examples: ["Delete this alert"],
    inputSchema: obj({ surface: STR(40), control: STR(80) }),
  },
  "watch.create": {
    description: "Create a durable watch when the watch executor is available.",
    examples: ["Watch this market for large trades"],
    inputSchema: obj({
      surface: STR(40),
      marketId: STR(120),
      ticker: STR(80),
      condition_id: STR(80),
      threshold: NUM(),
    }),
  },
  "watch.list": {
    description: "List durable watches for the current actor.",
    examples: ["List my watches"],
    inputSchema: obj({}),
  },
  "watch.pause": {
    description: "Pause a durable watch.",
    examples: ["Pause this watch"],
    inputSchema: obj({ watchId: STR(80) }),
  },
  "watch.resume": {
    description: "Resume a durable watch.",
    examples: ["Resume this watch"],
    inputSchema: obj({ watchId: STR(80) }),
  },
  "watch.delete": {
    description: "Delete a durable watch. Requires explicit confirmation.",
    examples: ["Delete this watch"],
    inputSchema: obj({ watchId: STR(80) }),
  },
  "publish.preview": {
    description: "Preview canonical publication settings without publishing.",
    examples: ["Preview publishing this project"],
    inputSchema: obj({ projectId: STR(80), handle: STR(80) }),
  },
  "publish.publish": {
    description: "Publish a project through the canonical publish path. Requires confirmation.",
    examples: ["Publish this dashboard"],
    inputSchema: obj({ projectId: STR(80), handle: STR(80) }),
  },
  "publish.unpublish": {
    description: "Unpublish a project. Requires confirmation.",
    examples: ["Unpublish this dashboard"],
    inputSchema: obj({ projectId: STR(80) }),
  },
  "publish.configure_domain": {
    description: "Custom domain configuration. Currently unavailable until hosting is implemented.",
    examples: ["Configure a custom domain"],
    inputSchema: obj({ projectId: STR(80), hostname: STR(120) }),
  },
  "exports.preview": {
    description: "Preview an export of an owned dataset or workspace.",
    examples: ["Preview this CSV export"],
    inputSchema: obj({
      projectId: STR(80),
      datasetId: STR(80),
      format: STR(20),
    }),
  },
  "exports.create": {
    description: "Create an export artifact for an owned dataset.",
    examples: ["Export this data as CSV"],
    inputSchema: obj({ datasetId: STR(80), format: STR(20), projectId: STR(80) }),
  },
  "exports.download": {
    description: "Download a previously created export owned by the actor.",
    examples: ["Download the last export"],
    inputSchema: obj({ exportId: STR(80), datasetId: STR(80), projectId: STR(80) }),
  },
  "chart_dashboard.text_create": {
    description: "Create free text on a ChartDashboard layout.",
    examples: ["Add a caption to this chart dashboard"],
    inputSchema: obj({
      dashboardId: STR(80),
      title: STR(200),
      body: STR(4000),
      text: STR(4000),
      textVariant: STR(40),
    }),
  },
  "chart_dashboard.text_update": {
    description: "Update ChartDashboard free text.",
    examples: ["Edit this caption"],
    inputSchema: obj({
      dashboardId: STR(80),
      rowId: STR(80),
      blockId: STR(80),
      body: STR(4000),
      text: STR(4000),
    }),
  },
  "pulse.read_preferences": {
    description: "Read the signed-in user's Jarvis Pulse preferences and default landing.",
    examples: ["What are my Pulse preferences?"],
    inputSchema: obj({}),
  },
  "pulse.write_preferences": {
    description: "Write validated Jarvis Pulse preferences for the signed-in user. Applies to the next briefing generation.",
    examples: ["Only NYC weather on Polymarket", "Take me straight to my projects"],
    inputSchema: obj({
      utterance: STR(400),
      enabled: BOOL(),
      defaultLanding: STR(20),
      exchanges: STR_LIST(8),
      categories: STR_LIST(20),
      excludedTopics: STR_LIST(20),
      insightTypes: STR_LIST(12),
      locations: STR_LIST(12),
    }),
  },
  "chart_dashboard.text_style": {
    description: "Style ChartDashboard free text.",
    examples: ["Make this caption larger"],
    inputSchema: obj({
      dashboardId: STR(80),
      rowId: STR(80),
      blockId: STR(80),
    }),
  },
};

export function capabilityContract(id) {
  return SCHEMAS[id] || {
    description: `Execute ${id} through the shared Jarvis executor using validated product arguments.`,
    examples: [`Run ${id}`],
    inputSchema: obj({ ...IDS }),
  };
}

export function listCapabilityContracts() {
  return { ...SCHEMAS };
}

export function isStrictProviderSchema(schema) {
  if (!schema || schema.type !== "object") return false;
  if (schema.additionalProperties === true) return false;
  return schema.additionalProperties === false;
}

export function toProviderParameters(schema) {
  const source = schema && typeof schema === "object" ? schema : obj({});
  const properties = {};
  const originalRequired = new Set(source.required || []);
  for (const [key, value] of Object.entries(source.properties || {})) {
    properties[key] = strictProperty(value, originalRequired.has(key));
  }
  return {
    type: "object",
    additionalProperties: false,
    properties,
    required: Object.keys(properties),
  };
}

function strictProperty(schema, required) {
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) {
    return required ? { type: "string" } : { type: ["string", "null"] };
  }
  const next = { ...schema };
  if (next.type === "object") {
    const nested = toProviderParameters({
      type: "object",
      additionalProperties: false,
      properties: next.properties || {},
      required: next.required || [],
    });
    next.properties = nested.properties;
    next.required = nested.required;
    next.additionalProperties = false;
  }
  if (next.type === "array" && next.items) {
    next.items = strictProperty(next.items, true);
  }
  if (!required) {
    const types = Array.isArray(next.type) ? next.type : next.type ? [next.type] : ["string"];
    if (!types.includes("null")) next.type = [...types, "null"];
  }
  return next;
}

export function stripNullArgs(value) {
  if (Array.isArray(value)) return value.map(stripNullArgs);
  if (!value || typeof value !== "object") return value;
  const out = {};
  for (const [key, child] of Object.entries(value)) {
    if (child === null) continue;
    out[key] = stripNullArgs(child);
  }
  return out;
}

export { TARGET };
