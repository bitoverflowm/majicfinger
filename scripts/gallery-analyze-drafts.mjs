#!/usr/bin/env node
/**
 * Generate Jarvis interpretation drafts for gallery assets.
 * Uses the existing Jarvis research model path (llmJson). Does not run on page load.
 * If the engine cannot run, drafts stay missing.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(root, ".env.local"), quiet: true });
dotenv.config({ path: path.join(root, ".env"), quiet: true });

const { galleryEntries } = await import("../src/lib/visualizations/galleryCatalog.js");
const { galleryDeterministicFacts } = await import("../src/lib/visualizations/galleryFacts.js");
const { GALLERY_SHEETS, GALLERY_MARKET_SUMMARY, GALLERY_HOLDER_SIDES } = await import("../src/lib/visualizations/galleryFixtures.js");
const { llmAvailable, llmJson, llmModel } = await import("../src/lib/mcp/research/llm.js");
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

function sheetFor(entry) {
  const key = entry.sheetKey;
  if (key && snapshots.sheets?.[key]) return snapshots.sheets[key];
  if (entry.registryKey && snapshots.sheets?.[entry.registryKey]) return snapshots.sheets[entry.registryKey];
  return key ? GALLERY_SHEETS[key] : null;
}

if (!llmAvailable()) {
  console.error("Jarvis research model is not configured. Drafts left missing.");
  process.exit(2);
}

const drafts = JSON.parse(readFileSync(path.join(cacheDir, "drafts.json"), "utf8")).drafts || {};
const missingOnly = process.argv.includes("--missing-only");
const entries = galleryEntries();
for (const entry of entries) {
  if (missingOnly && drafts[entry.id]?.status === "draft") continue;
  const asset = snapshots.assets?.[entry.id] || { kind: "illustrative" };
  const market =
    entry.view === "market-summary"
      ? snapshots.markets?.kalshi || GALLERY_MARKET_SUMMARY
      : null;
  const markets =
    entry.view === "market-summary"
      ? [snapshots.markets?.kalshi, snapshots.markets?.polymarket].filter(Boolean)
      : null;
  const holderSides = String(entry.view || "").startsWith("holder-")
    ? snapshots.holderSides || GALLERY_HOLDER_SIDES
    : null;
  const sheet = sheetFor(entry);
  const facts = galleryDeterministicFacts({
    entry,
    sheet,
    market,
    markets,
    holderSides,
    provenance: asset.provenance || null,
    kind: asset.kind || "illustrative",
  });
  const snapshotHash = asset.snapshotHash || snapshots.snapshotHash;
  try {
    const output = await llmJson({
      system: `You are Jarvis, Lychee's research assistant, writing a reviewable draft for one visualization gallery asset.
Use only the supplied asset definition, displayed dataset facts, visualization configuration, and provenance.
Every number you mention must appear in facts, including the provided sums and means. Do not invent values. Do not claim causality. Prefer the numbers already computed in facts over doing new arithmetic.
If kind is illustrative, say the example is illustrative.
If a field is null, say it is missing. Do not replace missing values with zero.
Kalshi volume and open interest are contracts. Polymarket volume and liquidity are USDC.
Return JSON with string fields title, description, notices, and followUp. notices must be one short paragraph, not a list.`,
      input: {
        asset: entry,
        visualization: { view: entry.view, path: entry.path, registryKey: entry.registryKey },
        facts,
      },
      schema: Draft,
      temperature: 0.2,
    });
    const blob = `${output.title}\n${output.description}\n${output.notices}\n${output.followUp || ""}`;
    if (facts.market && facts.market.liquidityReported === false && /\bliquidity\b[^.]{0,40}\b0\b/i.test(blob)) {
      drafts[entry.id] = {
        status: "missing",
        snapshotHash,
        error: "Jarvis draft treated missing liquidity as zero.",
        engine: "jarvis-research-llm",
        model: llmModel(),
      };
      console.error(entry.id, drafts[entry.id].error);
      continue;
    }
    const invented = unsupportedNumbers(blob, [JSON.stringify(facts, null, 2), JSON.stringify(entry, null, 2)]);
    if (invented.length) {
      drafts[entry.id] = {
        status: "missing",
        snapshotHash,
        error: `Jarvis draft cited numbers not in the displayed facts: ${invented.join(", ")}`,
        engine: "jarvis-research-llm",
        model: llmModel(),
      };
      console.error(entry.id, drafts[entry.id].error);
      continue;
    }
    drafts[entry.id] = {
      status: "draft",
      snapshotHash,
      title: output.title,
      description: output.description,
      notices: output.notices,
      followUp: output.followUp || "",
      engine: "jarvis-research-llm",
      model: llmModel(),
      generatedAt: new Date().toISOString(),
    };
    console.log("draft", entry.id);
  } catch (err) {
    drafts[entry.id] = {
      status: "missing",
      snapshotHash,
      error: String(err.message || err),
      engine: "jarvis-research-llm",
      model: llmModel(),
    };
    console.error(entry.id, err.message || err);
  }
}

writeFileSync(
  path.join(cacheDir, "drafts.json"),
  `${JSON.stringify({ generatedAt: new Date().toISOString(), engine: "jarvis-research-llm", model: llmModel(), drafts }, null, 2)}\n`,
);
console.log("wrote", Object.keys(drafts).length, "drafts");
