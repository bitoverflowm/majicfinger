/**
 * Deterministic facts for a gallery asset. Jarvis may only cite these numbers.
 */

import { describeSheet, sheetRecords } from "./datasetDescriptor.js";
import { formatVolume } from "./volumeTreemap.js";
import { formatUsd, formatShares } from "./visualTable.js";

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

export function galleryDeterministicFacts({ entry, sheet, market, markets, holderSides, provenance, kind }) {
  const dataset = sheet ? describeSheet(sheet) : null;
  const records = sheet ? sheetRecords(sheet) : [];
  const facts = {
    assetId: entry.id,
    registryKey: entry.registryKey,
    view: entry.view,
    path: entry.path,
    kind,
    provenance: provenance || null,
    datasetType: dataset?.datasetType || "",
    units: dataset?.units || null,
    rowCount: records.length,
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
    const close = records.map((row) => row.price_close_dollars ?? row.price ?? row.p ?? row.yes_price_dollars ?? row.last_price_dollars);
    const size = records.map((row) => row.volume_fp ?? row.size ?? row.count_fp ?? row.amount ?? row.volume24hr ?? row.volume ?? row.value);
    facts.price = stats(close);
    facts.size = stats(size);
    facts.sample = records.slice(0, 16);
    const recordNumbers = records.flatMap((row) => Object.values(row || {}).map(finite).filter((n) => n != null));
    facts.displayNumbers = [...close, ...size, ...recordNumbers, facts.price.sum, facts.price.mean, facts.size.sum, facts.size.mean].flatMap(roundish);
  }

  if (holderSides) {
    facts.holders = holderSides.map((side) => ({
      outcome: side.outcome,
      shown: side.rows.length,
      shares: side.shares,
      rows: side.rows.map((row) => ({ name: row.name, amount: row.amount })),
      top: side.rows[0] ? { name: side.rows[0].name, amount: side.rows[0].amount } : null,
      topLabel: side.rows[0] ? formatShares(side.rows[0].amount) : "",
    }));
    facts.displayNumbers = [...(facts.displayNumbers || []), ...holderSides.flatMap((side) => [side.shares, ...side.rows.map((row) => row.amount)]).flatMap(roundish)];
  }

  if (facts.market?.volumeUnit === "usd" && facts.market.volume != null) {
    facts.market.volumeLabel = formatUsd(facts.market.volume);
  }

  return facts;
}
