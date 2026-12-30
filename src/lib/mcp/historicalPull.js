import dbConnect from "@/lib/dbConnect";
import McpHistoricalCursor from "@/models/McpHistoricalCursor";
import { randomToken } from "@/lib/mcp/crypto";
import { fetchHistoricalData, publicMarket } from "@/lib/mcp/data/historical";
import { iso } from "@/lib/mcp/data/historicalCommon";
import { addSheetWithChart, createResearchProject, openProject } from "@/lib/mcp/workspace";

export async function runHistoricalPull(actor, args = {}) {
  if (!actor?.userId) throw new Error("Signed-in Lychee user required for historical data.");

  let saved = null;
  if (args.cursor) {
    await dbConnect();
    const doc = await McpHistoricalCursor.findOne({
      token: String(args.cursor),
      user_id: String(actor.userId),
    }).lean();
    if (!doc || new Date(doc.expires_at).getTime() < Date.now()) {
      throw new Error("Historical continuation cursor is invalid or expired. Start a new historical pull.");
    }
    saved = structuredClone(doc.state);
  } else if (args.project_id) {
    const project = await openProject(actor.userId, args.project_id);
    if (!project) throw new Error("Project not found");
  }

  let pulled;
  try {
    pulled = await fetchHistoricalData(args, saved);
  } catch (err) {
    if (!saved || !err.state) throw err;
    // Keep the continuation available when every remaining source fails temporarily.
    const token = await saveCursor(actor.userId, err.state);
    return {
      status: "error",
      message: err.message,
      complete: false,
      next_cursor: token,
      next: { tool: "pull_historical_data", arguments: { cursor: token } },
    };
  }

  const { state, datasets, warnings, alternatives } = pulled;
  if (!saved) {
    state.save = args.save_to_project !== false;
    state.project_id = args.project_id || "";
    state.project_name = args.project_name || "";
    state.include_rows = Boolean(args.include_rows);
  }

  const sheets = [];
  let dashboardUrl = "";
  const hasRows = datasets.some((d) => d.rows.length);
  if (state.save && hasRows) {
    try {
      if (!state.project_id) {
        const title = datasets[0]?.market?.title || state.query;
        const project = await createResearchProject(actor.userId, {
          name: state.project_name || `Historical · ${title}`,
          question: `Historical data for ${state.query}`,
        });
        state.project_id = project.project_id;
        dashboardUrl = project.dashboard_url;
      }
      for (const d of datasets) {
        if (!d.rows.length) continue;
        const m = d.market;
        const trades = d.kind === "trades";
        const venueName = m.venue === "kalshi" ? "Kalshi" : "Polymarket";
        const sheet = await addSheetWithChart(actor.userId, state.project_id, {
          title: `${venueName} · ${m.title} · historical ${d.kind}${state.batch > 1 ? ` · ${state.batch}` : ""}`,
          rows: d.rows,
          preferredColumns: trades
            ? [
                "timestamp",
                "venue",
                "market_title",
                "side",
                "outcome",
                "price",
                "size",
                ...(m.venue === "kalshi" ? ["ticker", "yes_price", "no_price", "trade_id"] : ["proxy_wallet", "condition_id"]),
              ]
            : ["t", "p", "timestamp", "price", "venue", "market_title", "outcome"],
          chartView: trades ? "trade-price" : "price",
          integrationId: m.venue === "kalshi" ? "kalshiHistorical" : "polymarket",
          table:
            m.venue === "kalshi"
              ? trades ? "historical_trades" : "historical_prices"
              : trades ? "getTradesByMarket" : "getBatchPricesHistory",
          preserveAllRows: true,
          appendToSheetId: d.job.sheet_id || "",
        });
        d.job.sheet_id = sheet.sheet_id;
        dashboardUrl = sheet.dashboard_url;
        sheets.push(sheet);
      }
    } catch (err) {
      warnings.push(`Could not save all historical data to the Lychee project: ${err.message}`);
    }
  }

  const remaining = state.jobs.some((j) => !j.done);
  const nextCursor = remaining ? await saveCursor(actor.userId, state) : null;
  const savedSheetIds = new Set(sheets.map((s) => s.sheet_id));

  const results = datasets.map((d) => {
    const persisted = Boolean(d.job.sheet_id && savedSheetIds.has(d.job.sheet_id));
    const full = !state.save || state.include_rows || (d.rows.length > 0 && !persisted);
    return {
      market: publicMarket(d.market),
      data_type: d.kind,
      sources: d.sources,
      status: d.status,
      ...(d.error ? { error: d.error } : {}),
      row_count: d.rows.length,
      total_rows_pulled: d.job.totalRows,
      summary: d.summary,
      cumulative_summary: d.cumulative_summary,
      ...(persisted ? { sheet_id: d.job.sheet_id } : {}),
      ...(full ? { rows: d.rows } : {}),
      preview: d.rows.slice(0, 25),
    };
  });

  const failed = datasets.some((d) => d.error);
  const incomplete = datasets.some((d) => d.status === "incomplete") || state.jobs.some((j) => j.incomplete);
  const complete = !remaining && !incomplete;
  const sources = [...new Set(datasets.flatMap((d) => d.sources))];

  return {
    status: complete ? (state.jobs.some((j) => j.totalRows > 0) ? "complete" : "no_data") : failed ? "error" : "partial",
    complete,
    query: state.query,
    window: {
      start_utc: state.range.start != null ? iso(state.range.start) : null,
      end_utc: state.range.end != null ? iso(state.range.end) : null,
    },
    source: sources.join(", ") || null,
    results,
    ...(alternatives.length ? { alternative_markets: alternatives } : {}),
    ...(warnings.length ? { warnings } : {}),
    next_cursor: nextCursor,
    ...(state.project_id && (sheets.length || saved)
      ? {
          composed: {
            project_id: state.project_id,
            dashboard_url: dashboardUrl || null,
            sheets,
          },
          sheets,
          chart_images: sheets.flatMap((s) => s.chart_images || []),
        }
      : {}),
    next: nextCursor
      ? {
          tool: "pull_historical_data",
          arguments: { cursor: nextCursor },
          note: "More data remains. Call pull_historical_data with this cursor to continue into the same project. If the user asked for all historical data, keep continuing; for very large markets, tell the user how much has been pulled.",
        }
      : "Historical pull finished. Use get_range to read saved sheet rows, or publish_project to share.",
  };
}

async function saveCursor(userId, state) {
  await dbConnect();
  const token = `hist_${randomToken(18)}`;
  await McpHistoricalCursor.create({
    token,
    user_id: String(userId),
    state: JSON.parse(JSON.stringify(state)),
    expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
  });
  return token;
}
