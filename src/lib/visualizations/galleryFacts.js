/**
 * Deterministic facts for a gallery asset. Jarvis may only cite these numbers.
 * Facts are computed from the plotted subset and the resolved default view.
 */

import { describeSheet, sheetRecords } from "./datasetDescriptor.js";
import { formatVolume } from "./volumeTreemap.js";
import { formatUsd, formatShares } from "./visualTable.js";
import { analyzeHolders } from "../mcp/data/stats.js";

export const GALLERY_PLOT_CAP = 80;

function finite(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function stats(values) {
  const nums = values.map(finite).filter((n) => n != null);
  if (!nums.length) return { count: 0, min: null, max: null, sum: null, first: null, last: null };
  const sum = nums.reduce((total, n) => total + n, 0);
  return {
    count: nums.length,
    min: Math.min(...nums),
    max: Math.max(...nums),
    sum,
    mean: sum / nums.length,
    first: nums[0],
    last: nums[nums.length - 1],
  };
}

function roundish(value) {
  const n = finite(value);
  if (n == null) return [];
  return [n, Math.round(n), Number(n.toFixed(2)), Number(n.toFixed(1))];
}

export function galleryPlottedRecords(entry, sheet) {
  const records = sheet ? sheetRecords(sheet) : [];
  const view = String(entry?.view || "");
  if (view === "candles" || view === "trade-line" || view === "trade-price" || view === "event-lines" || view === "order-book" || view === "depth") {
    return records;
  }
  return records.slice(0, GALLERY_PLOT_CAP);
}

export function galleryViewConfig(entry, { provenance, plottedCount, outcome = "both", timeRange } = {}) {
  return {
    assetId: entry.id,
    view: entry.view,
    outcome,
    timeRange: timeRange || provenance?.window || "default",
    units: provenance?.units || "",
    filters: "default",
    sort: "default",
    sampling: plottedCount > GALLERY_PLOT_CAP && !String(entry.view || "").startsWith("holder") ? "first 80 rows" : "stored rows",
    plottedCount: plottedCount ?? 0,
  };
}

function orderBookFacts(records) {
  const rows = Array.isArray(records) ? records : [];
  if (!rows.length) return null;
  const priceOf = (row) => finite(row.price ?? row.price_dollars);
  const sizeOf = (row) => finite(row.size ?? row.quantity_fp);
  const bids = rows.filter((row) => String(row.side || "").toLowerCase() === "bid" || String(row.side || "").toLowerCase() === "yes");
  const asks = rows.filter((row) => String(row.side || "").toLowerCase() === "ask" || String(row.side || "").toLowerCase() === "no");
  const bestBid = bids.map(priceOf).filter((n) => n != null).sort((a, b) => b - a)[0] ?? null;
  const bestAsk = asks.map(priceOf).filter((n) => n != null).sort((a, b) => a - b)[0] ?? null;
  const depth = (list) => list.reduce((sum, row) => sum + (sizeOf(row) || 0), 0);
  const bidDepth = depth(bids);
  const askDepth = depth(asks);
  const largest = rows
    .map((row) => ({ side: row.side, price: priceOf(row), size: sizeOf(row) }))
    .filter((row) => row.size != null)
    .sort((a, b) => b.size - a.size)[0] || null;
  const spread = bestBid != null && bestAsk != null && bestAsk >= bestBid ? Number((bestAsk - bestBid).toFixed(4)) : null;
  return {
    bestBid,
    bestAsk,
    spread,
    bidDepth,
    askDepth,
    depthAsymmetry: bidDepth + askDepth > 0 ? (bidDepth - askDepth) / (bidDepth + askDepth) : null,
    largestLevel: largest,
    levelCount: rows.length,
    note: spread == null ? "This book snapshot does not contain both a best bid and a best ask, so spread is unavailable." : "",
  };
}

export function galleryDeterministicFacts({ entry, sheet, market, markets, holderSides, provenance, kind, config }) {
  const dataset = sheet ? describeSheet(sheet) : null;
  const stored = sheet ? sheetRecords(sheet) : [];
  const records = galleryPlottedRecords(entry, sheet);
  const facts = {
    assetId: entry.id,
    registryKey: entry.registryKey,
    view: entry.view,
    path: entry.path,
    kind,
    provenance: provenance || null,
    visualization: config || galleryViewConfig(entry, { provenance, plottedCount: records.length }),
    datasetType: dataset?.datasetType || "",
    units: dataset?.units || null,
    storedRowCount: stored.length,
    rowCount: records.length,
    plottedSubset: records.length < stored.length ? `first ${records.length} of ${stored.length}` : `all ${records.length} displayed rows`,
  };

  const marketFacts = (row) =>
    row
      ? {
          venue: row.venue,
          title: row.title || row.question,
          marketId: row.ticker || row.conditionId,
          price: finite(row.price),
          bestBid: finite(row.bestBid),
          bestAsk: finite(row.bestAsk),
          volume: finite(row.volume),
          volume24h: finite(row.volume24h),
          liquidity: finite(row.liquidity),
          liquidityReported: finite(row.liquidity) != null,
          openInterest: finite(row.openInterest),
          volumeUnit: row.volumeUnit || (row.venue === "kalshi" ? "contracts" : "usd"),
          volumeLabel: formatVolume(finite(row.volume), {
            units: { volume: (row.volumeUnit || (row.venue === "kalshi" ? "contracts" : "usd")) === "contracts" ? "contracts" : "usd" },
          }),
        }
      : null;

  if (market) facts.market = marketFacts(market);
  if (markets) facts.markets = markets.map(marketFacts).filter(Boolean);
  const marketNumbers = [...(facts.market ? Object.values(facts.market) : []), ...(facts.markets || []).flatMap((row) => Object.values(row))]
    .map(finite)
    .filter((n) => n != null);
  if (marketNumbers.length) facts.displayNumbers = [...(facts.displayNumbers || []), ...marketNumbers.flatMap(roundish)];

  if (records.length) {
    const close = records.map((row) => row.price_close_dollars ?? row.price_previous_dollars ?? row.price ?? row.p ?? row.yes_price_dollars ?? row.last_price_dollars ?? row.bid);
    const size = records.map((row) => row.volume_fp ?? row.size ?? row.count_fp ?? row.amount ?? row.volume24hr ?? row.volume ?? row.value);
    facts.price = stats(close);
    facts.size = stats(size);
    facts.sample = records.slice(0, 16);
    const recordNumbers = records.flatMap((row) => Object.values(row || {}).map(finite).filter((n) => n != null));
    facts.displayNumbers = [...(facts.displayNumbers || []), ...close, ...size, ...recordNumbers, facts.price.sum, facts.price.mean, facts.size.sum, facts.size.mean].flatMap(roundish);
  }

  if (dataset?.datasetType === "orderbook" || entry.view === "order-book" || entry.view === "depth") {
    facts.orderBook = orderBookFacts(records);
    if (facts.orderBook) {
      facts.displayNumbers = [
        ...(facts.displayNumbers || []),
        facts.orderBook.bestBid,
        facts.orderBook.bestAsk,
        facts.orderBook.spread,
        facts.orderBook.bidDepth,
        facts.orderBook.askDepth,
        facts.orderBook.depthAsymmetry,
        facts.orderBook.largestLevel?.price,
        facts.orderBook.largestLevel?.size,
      ].flatMap(roundish);
    }
  }

  if (holderSides) {
    const analysisRows = holderSides.flatMap((side) =>
      (side.rows || []).map((row) => ({
        outcome: String(side.outcome || "").toUpperCase().startsWith("N") ? "NO" : "YES",
        outcome_index: String(side.outcome || "").toUpperCase().startsWith("N") ? 1 : 0,
        amount: row.amount,
        name: row.name,
        proxy_wallet: row.wallet,
      })),
    );
    facts.holderAnalysis = analyzeHolders(analysisRows);
    facts.holders = holderSides.map((side) => ({
      outcome: side.outcome,
      shown: side.rows.length,
      sampledCount: side.count,
      sampledShares: side.sampledShares ?? null,
      outstandingSupply: side.outstandingSupply ?? null,
      coverage: side.coverage || "sampled",
      avgEntry: side.avgEntry ?? null,
      rows: side.rows.map((row) => ({
        name: row.name,
        amount: row.amount,
        avgPrice: row.avgPrice ?? null,
        unrealized: row.unrealized ?? null,
        realized: row.realized ?? null,
      })),
      top: side.rows[0] ? { name: side.rows[0].name, amount: side.rows[0].amount, avgPrice: side.rows[0].avgPrice ?? null } : null,
      topLabel: side.rows[0] ? formatShares(side.rows[0].amount) : "",
    }));
    facts.displayNumbers = [
      ...(facts.displayNumbers || []),
      ...holderSides.flatMap((side) => [
        side.sampledShares,
        side.count,
        side.avgEntry,
        ...side.rows.flatMap((row) => [row.amount, row.avgPrice, row.unrealized, row.realized, row.total]),
      ]),
    ].flatMap(roundish);
  }

  if (facts.market?.volumeUnit === "usd" && facts.market.volume != null) {
    facts.market.volumeLabel = formatUsd(facts.market.volume);
  }

  return facts;
}
