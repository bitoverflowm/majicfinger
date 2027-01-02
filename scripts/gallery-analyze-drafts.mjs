#!/usr/bin/env node
/**
 * Generate Jarvis interpretation drafts for gallery assets.
 * Uses the V3 planner provider, capability registry, and deterministic facts.
 * Does not run on page load. If the engine cannot run, drafts stay missing.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(root, ".env.local"), quiet: true });
dotenv.config({ path: path.join(root, ".env"), quiet: true });

const { galleryEntries } = await import("../src/lib/visualizations/galleryCatalog.js");
const { galleryDeterministicFacts, galleryViewConfig } = await import("../src/lib/visualizations/galleryFacts.js");
const { GALLERY_SHEETS, GALLERY_MARKET_SUMMARY, GALLERY_HOLDER_SIDES } = await import("../src/lib/visualizations/galleryFixtures.js");
const { loadJarvisPlannerProvider } = await import("../src/lib/jarvis/core/storeConfig.js");
const { listCapabilityContracts } = await import("../src/lib/jarvis/core/capabilitySchemas.js");
const { listResearchPlaybooks } = await import("../src/lib/jarvis/contract/researchKnowledge.js");
const { unsupportedNumbers } = await import("../src/lib/mcp/research/write.js");

const cacheDir = path.join(root, "src/lib/visualizations/gallery-cache");
const snapshots = JSON.parse(readFileSync(path.join(cacheDir, "snapshots.json"), "utf8"));
const Draft = z.object({
  title: z.string().min(1).max(160),
  description: z.string().min(1).max(1200),
  notices: z.union([z.string().min(1).max(900), z.array(z.string()).min(1)]).transform((value) =>
    Array.isArray(value) ? value.join(" ") : value,
  ),
  followUp: z.string().max(280).optional().default(""),
});

function hashOf(value) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);
}

function sheetFor(entry) {
  if (String(entry.view || "").startsWith("holder-")) return null;
  const key = entry.sheetKey;
  if (key && snapshots.sheets?.[key]) return snapshots.sheets[key];
  if (entry.registryKey && snapshots.sheets?.[entry.registryKey]) return snapshots.sheets[entry.registryKey];
  return key ? GALLERY_SHEETS[key] : null;
}

function parseDraft(text) {
  const raw = String(text || "").trim();
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Jarvis planner did not return JSON.");
  return Draft.parse(JSON.parse(raw.slice(start, end + 1)));
}

let provider;
try {
  provider = loadJarvisPlannerProvider();
} catch (err) {
  console.error(err.message || err);
  process.exit(2);
}
if (!provider?.complete || provider.available === false) {
  console.error("Jarvis planner model is not configured. Drafts left missing.");
  process.exit(2);
}

const contracts = listCapabilityContracts();
const capabilityBrief = ["data.query", "data.integration_query", "data.materialize"]
  .filter((id) => contracts[id])
  .map((id) => ({ id, description: contracts[id].description }));
const playbooks = listResearchPlaybooks().map((playbook) => ({
  id: playbook.id,
  title: playbook.title || playbook.id,
  limits: (playbook.limitations || []).slice(0, 3),
}));

const drafts = JSON.parse(readFileSync(path.join(cacheDir, "drafts.json"), "utf8")).drafts || {};
const missingOnly = process.argv.includes("--missing-only");
const entries = galleryEntries();

for (const entry of entries) {
  if (missingOnly && drafts[entry.id]?.status === "draft") continue;
  const asset = snapshots.assets?.[entry.id] || { kind: "illustrative" };
  const market = entry.view === "market-summary" ? snapshots.markets?.kalshi || GALLERY_MARKET_SUMMARY : null;
  const markets = entry.view === "market-summary" ? [snapshots.markets?.kalshi, snapshots.markets?.polymarket].filter(Boolean) : null;
  const holderSides = String(entry.view || "").startsWith("holder-") ? snapshots.holderSides || GALLERY_HOLDER_SIDES : null;
  const sheet = sheetFor(entry);
  const config = asset.config || galleryViewConfig(entry, { provenance: asset.provenance, plottedCount: sheet?.records?.length || 0 });
  const facts = galleryDeterministicFacts({
    entry,
    sheet,
    market,
    markets,
    holderSides,
    provenance: asset.provenance || null,
    kind: asset.kind || "illustrative",
    config,
  });
  const snapshotHash = asset.snapshotHash || snapshots.snapshotHash;
  const configHash = asset.configHash || hashOf(config);
  try {
    const completion = await provider.complete({
      tools: [],
      messages: [
        {
          role: "system",
          content: `You are Jarvis, Lychee's research assistant, writing one reviewable gallery interpretation.
Understand what the visual represents and its analytical purpose. Examine the displayed dataset, visualization configuration, and deterministic findings.
Use only supplied facts. Every number you mention must appear in facts. Do not invent values or claim causality.
Interpret the plotted subset only. Do not cite a maximum, minimum, or total that exists only outside the displayed rows.
If kind is illustrative, say the example is illustrative.
If a field is null, say it is missing. Do not replace missing values with zero.
If holder outstandingSupply is null, say coverage is sampled and outstanding supply is unavailable. Do not call sampled shares the outstanding or total supply.
Do not mention outstanding supply unless the asset is holder research.
Do not call a price window daily unless the provenance window says daily.
Kalshi volume and open interest are contracts. Polymarket volume and liquidity are USDC.
For an order book, use facts.orderBook.displayedSides. The chart shows bid and ask. Quote facts.orderBook.bidDepth and facts.orderBook.askDepth exactly. Those depths are the sums of displayed bid and ask sizes, not the size at the best bid or best ask. If facts.orderBook.heavierSide is bid, do not say the ask side is deeper. facts.orderBook.sideNote explains Kalshi Yes and No labels. facts.orderBook.levelCount is the total number of displayed levels across both sides, not a per-side count.
Holder panels display facts.holders[].shown rows per side. For the heatmap, the chart header shows facts.holders[].namedTiles holders on each side. Commentary must use that same displayed count. The holders table shows facts.holders[].shown rows, not heatmap tiles. Use facts.holders[].sampledCoverage. Do not use the separate holders sheet row count.
Prices are probabilities, not contract counts. Volume units are in facts.market.volumeUnit.
When rows have an outcome, attribute each price to that outcome. Describe a rise or fall only from facts.outcomePaths for that outcome. Do not treat the other outcome's last price as the Yes last price.
Find something specific in this view. Do not restate the title.
Return JSON with string fields title, description, notices, and followUp. notices is one short paragraph.`,
        },
        {
          role: "user",
          content: JSON.stringify({
            asset: entry,
            visualization: config,
            capabilities: capabilityBrief,
            playbooks,
            facts,
          }),
        },
      ],
    });
    const output = parseDraft(completion?.text);
    const blob = `${output.title}\n${output.description}\n${output.notices}\n${output.followUp || ""}`;
    if (facts.market && facts.market.liquidityReported === false && /\bliquidity\b[^.]{0,40}\b0\b/i.test(blob)) {
      throw new Error("Jarvis draft treated missing liquidity as zero.");
    }
    const openInterest = facts.markets?.find((row) => row.venue === "kalshi")?.openInterest ?? facts.market?.openInterest;
    if (openInterest != null && /\bopen interest\b/i.test(blob)) {
      const exact = String(openInterest);
      const grouped = Number(openInterest).toLocaleString("en");
      if (!blob.includes(exact) && !blob.includes(grouped)) {
        throw new Error(`Jarvis draft did not cite the displayed open interest ${exact}.`);
      }
    }
    if (/\b39,?951\.39\b/.test(blob)) {
      throw new Error("Jarvis draft cited an open interest that is not on the card.");
    }
    if (
      facts.holders &&
      facts.holders.every((side) => side.outstandingSupply == null) &&
      /\b(outstanding|total) supply\b/i.test(blob) &&
      !/\b(sampled|unavailable|unknown)\b/i.test(blob)
    ) {
      throw new Error("Jarvis draft treated sampled holder shares as outstanding supply.");
    }
    if (facts.orderBook && facts.orderBook.spread == null && /\bspread\b/i.test(blob) && !/\b(unavailable|missing|cannot)\b/i.test(blob)) {
      throw new Error("Jarvis draft described a spread that this book snapshot does not support.");
    }
    if (facts.orderBook && /\bper side\b/i.test(blob) && facts.orderBook.levelCount <= 40) {
      throw new Error("Jarvis draft treated the displayed book levels as a per-side count.");
    }
    if (facts.orderBook?.askDepth != null && /318,?723/.test(blob)) {
      throw new Error("Jarvis draft misread the displayed ask depth.");
    }
    if (facts.orderBook?.heavierSide === "bid" && /\bask\b[^.]{0,40}\b(heavier|deeper|more liquidity|concentrated)\b/i.test(blob)) {
      throw new Error("Jarvis draft said the ask side was heavier than the displayed book.");
    }
    if (facts.orderBook?.bidDepth != null && facts.orderBook?.askDepth != null && /\bdepth\b/i.test(blob)) {
      const cited = (value) => {
        const fixed = Number(value).toFixed(2);
        return blob.includes(fixed) || blob.includes(Number(fixed).toLocaleString("en")) || blob.includes(String(value));
      };
      if (!cited(facts.orderBook.bidDepth)) throw new Error("Jarvis draft discussed depth without the displayed bid depth.");
      if (!cited(facts.orderBook.askDepth)) throw new Error("Jarvis draft discussed depth without the displayed ask depth.");
    }
    if (facts.outcomePaths?.Yes || facts.outcomePaths?.yes) {
      const yes = facts.outcomePaths.Yes || facts.outcomePaths.yes;
      const no = facts.outcomePaths.No || facts.outcomePaths.no;
      const yesLast = yes?.last;
      const noLast = no?.last;
      if (yesLast != null && yesLast > 0.5 && /\byes\b[\s\S]{0,160}\b(declin\w*|fell|drop\w*|0\.0\d+)/i.test(blob)) {
        const citesYesLast = new RegExp(`\\b${String(yesLast).replace(".", "\\.")}\\b`).test(blob);
        const citesNoLast = noLast != null && new RegExp(`\\b${String(noLast).replace(".", "\\.")}\\b`).test(blob);
        if (!citesYesLast || citesNoLast) {
          throw new Error("Jarvis draft attributed another outcome's price move to Yes.");
        }
      }
    }
    if (facts.holders) {
      const allowedRows = new Set(facts.holders.flatMap((side) => [side.shown, side.sampledCount, side.namedTiles]));
      if (entry.view === "holder-heatmap") {
        const displayed = facts.holders.every((side) => blob.includes(String(side.namedTiles)));
        if (!displayed) throw new Error("Jarvis draft did not cite the displayed heatmap holder count.");
        if (/\b100 holders\b|\bpage of 100\b|\b100 per side\b/i.test(blob)) {
          throw new Error("Jarvis draft cited a holder count the heatmap header does not show.");
        }
      }
      const citedRows = [...blob.matchAll(/\b(\d+)\s+(?:rows per side|largest sampled holders|top \d+ sampled holders|sampled holders)\b/gi)].map((match) => Number(match[1]));
      const citedTop = [...blob.matchAll(/\btop (\d+)\b/gi)].map((match) => Number(match[1]));
      if ([...citedRows, ...citedTop].some((count) => count > 0 && !allowedRows.has(count) && count !== 1 && count !== 5 && count !== 10)) {
        throw new Error("Jarvis draft cited a holder row count that is not in the displayed subset.");
      }
    }
    if (facts.markets?.length > 1 && /\b(higher|lower|more|less)\b[^.]{0,40}\b(volume|activity|liquidity)\b/i.test(blob) && !/\b(contract|USDC|unit)\b/i.test(blob)) {
      throw new Error("Jarvis draft compared venue volume or liquidity without naming the units.");
    }
    const invented = unsupportedNumbers(blob, [JSON.stringify(facts, null, 2), JSON.stringify(entry, null, 2), JSON.stringify(config, null, 2)]);
    if (invented.length) throw new Error(`Jarvis draft cited numbers not in the displayed facts: ${invented.join(", ")}`);
    drafts[entry.id] = {
      status: "draft",
      approved: false,
      snapshotHash,
      configHash,
      assetId: entry.id,
      config,
      title: output.title,
      description: output.description,
      notices: output.notices,
      followUp: output.followUp || "",
      engine: "jarvis-v3-planner",
      model: provider.model || "",
      generatedAt: new Date().toISOString(),
    };
    console.log("draft", entry.id);
  } catch (err) {
    drafts[entry.id] = {
      status: "missing",
      approved: false,
      snapshotHash,
      configHash,
      assetId: entry.id,
      error: String(err.message || err),
      engine: "jarvis-v3-planner",
      model: provider.model || "",
    };
    console.error(entry.id, err.message || err);
  }
}

writeFileSync(
  path.join(cacheDir, "drafts.json"),
  `${JSON.stringify({ generatedAt: new Date().toISOString(), engine: "jarvis-v3-planner", model: provider.model || "", drafts }, null, 2)}\n`,
);
console.log("wrote", Object.keys(drafts).length, "drafts");
