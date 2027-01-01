/**
 * Versioned research knowledge. Capability contracts stay in operations.js.
 * Playbooks teach Jarvis how to compose those capabilities. They are methods,
 * not mandatory UI sequences and not a second registry of native tools.
 */

import { JARVIS_CONTRACT_VERSION } from "./version.js";
import { listOperationContracts } from "./operations.js";

export const JARVIS_RESEARCH_KNOWLEDGE_VERSION = "1.1.1";

export const RESEARCH_PRESENTATION_RULES = Object.freeze({
  highlight: "#0d99ff",
  nativeOnly: true,
  sheetUi: "glide-data-grid",
  defaultOutputs: ["populated sheet", "suitable native visualization", "concise explanation", "follow-up suggestions"],
  chartSelection: "Use the existing native presentation registry. Do not invent a second chart mapping.",
  annotations: "Mark headline timestamps and noteworthy transactions on the bound native chart. Highlights use sky blue #0d99ff.",
  evidence: "Every numerical claim cites a tool result, dataset, unit, UTC window, and coverage.",
  placement: "Research completion, persistence, and canvas visibility are distinct. Do not report canvas success until placement is confirmed.",
});

export const RESEARCH_PLAYBOOKS = Object.freeze([
  {
    id: "news-to-market-impact",
    version: "1.0.1",
    purpose: "Investigate whether markets moved around Lychee News headlines, using existing headline-to-market matching, price history, and trades. Temporal association is not causation.",
    exampleQuestions: [
      "What happened around the latest Fed headline?",
      "Did any matched market move after this morning's news?",
      "Show trades and price history around the headline you just mentioned.",
      "Investigate the news on this dashboard since I last looked.",
    ],
    requiredEvidence: [
      "Headline text, source, and publication timestamp",
      "Matched market identity on Polymarket and/or Kalshi when a match exists",
      "Price or trade observations around the publication time, with units",
    ],
    optionalEnrichment: [
      "Large executions on the matched market in the same window",
      "Holder snapshots when Polymarket holders are available",
      "Native chart annotations for the headline time and noteworthy prints",
    ],
    capabilities: [
      "catalog.describe",
      "data.query",
      "research.resolve_entity",
      "research.search_markets",
      "data.materialize",
      "data.integration_query",
      "data.filter",
      "data.aggregate",
      "data.derive",
      "sheets.create",
      "charts.create",
      "charts.update_config",
      "text.create",
    ],
    prerequisites: [
      "Live headlines: data.query sourceId lychee.newsPulse",
      "Keyword headlines: data.query sourceId news.archive with query",
      "A resolved market identity before a historical trade pull",
    ],
    methods: [
      {
        id: "headline-window",
        definition: "Take headlines inside the requested window. Use the existing news-to-market match. Pull trades from a pad before publication through the window end. Measure price change with the news feed's documented since-article or trailing window when that field is present. If the feed has no labeled change, measure the matched trade tape from the last print at or before publication to the last print after publication, and label that measurement as a trade-tape change. Annotate the publication timestamp.",
      },
    ],
    qualityChecks: [
      "Do not treat demo headlines as live coverage.",
      "Label missing market identity instead of inventing a match.",
      "Report source timestamps. Do not claim the article caused the move.",
    ],
    limitations: [
      "News matching is lexical and bounded to the existing Lychee News path.",
      "A 24h volume snapshot is not interval volume around a headline.",
      "Holder history is optional and may be unavailable.",
    ],
    fallbacks: [
      "If no market matches, present the headlines and say market impact was not measured.",
      "If trades are unavailable, keep the labeled news price window and say the tape was not retrieved.",
    ],
    visuals: ["news sheet", "price or trade chart with annotations", "short finding text"],
    followUps: [
      "Inspect the trade tape around that headline.",
      "Compare the matched Kalshi and Polymarket contracts.",
      "Check whether the same market looks unusual versus its prior equivalent window.",
    ],
  },
  {
    id: "market-anomaly-investigation",
    version: "1.0.0",
    purpose: "Decide whether volume, price, or executions are unusual versus a comparable historical baseline. A large number alone is not an anomaly.",
    exampleQuestions: [
      "Is trading on this market unusual compared with the previous window of the same length?",
      "Which recent prints stand out versus the rest of the tape?",
      "Investigate the price move on the first market you highlighted.",
      "What looks abnormal since my last visit?",
    ],
    requiredEvidence: [
      "Measured value in the requested window",
      "Equivalent prior window of the same length",
      "Enough baseline samples to compare",
      "Units and coverage",
    ],
    optionalEnrichment: ["Order book or liquidity", "Holder history", "News in the same window"],
    capabilities: [
      "research.resolve_entity",
      "research.rank_markets",
      "data.materialize",
      "data.integration_query",
      "data.aggregate",
      "data.sort",
      "sheets.create",
      "charts.create",
      "text.create",
    ],
    prerequisites: ["Resolved market identity", "Requested window bounds"],
    methods: [
      {
        id: "equivalent-window",
        definition: "Aggregate trades in the requested window and in the immediately preceding window of equal length. Flag a deviation only when the baseline has enough samples. Compare large prints with the median of the same tape, not with a 24h snapshot.",
      },
    ],
    qualityChecks: [
      "Reject sampled trading totals compared with a 24h volume snapshot.",
      "A 24h snapshot may be shown only when labeled as a snapshot.",
      "Unsupported hour windows stay unsupported.",
    ],
    limitations: [
      "Trade inspection is bounded to selected markets, not an exchange-wide tape.",
      "Wallet identity and insider status are not inferred.",
    ],
    fallbacks: [
      "If the baseline is too thin, report the measured window and say the comparison is incomplete.",
      "If trades cannot be pulled, do not relabel a 24h snapshot as unusual interval activity.",
    ],
    visuals: ["native market summary", "price or trade chart", "underlying trade sheet", "finding text"],
    followUps: [
      "Show the largest prints on that tape.",
      "Check holders or liquidity if those sources are available.",
      "See whether a headline landed in the same window.",
    ],
  },
  {
    id: "cross-venue-investigation",
    version: "1.0.0",
    purpose: "Compare genuinely matched Kalshi and Polymarket contracts. Distinguish an indicative price gap from executable arbitrage.",
    exampleQuestions: [
      "Are Kalshi and Polymarket pricing the same event differently?",
      "Compare the matched contracts for this market.",
      "Is that gap executable after bids, asks, and fees?",
      "Show both venues for the highlighted development.",
    ],
    requiredEvidence: [
      "Existing Lychee match with exact or close tier",
      "Venue-specific prices and units",
      "Match identity on both venues",
    ],
    optionalEnrichment: ["Resolution-rule comparison", "Bids, asks, liquidity, and recent trades", "Fees and size"],
    capabilities: [
      "research.resolve_entity",
      "research.search_markets",
      "data.integration_query",
      "data.materialize",
      "sheets.create",
      "charts.create",
      "terminal.open",
      "text.create",
    ],
    prerequisites: ["Both venues in scope", "A match from the existing Kalshi-to-Polymarket matcher"],
    methods: [
      {
        id: "matched-pair",
        definition: "Match with the existing Lychee matcher. Record prices in venue units. Call the gap indicative unless bids, asks, fees, size, and resolution rules are all present.",
      },
    ],
    qualityChecks: [
      "Do not match unrelated titles.",
      "Do not convert Kalshi contract volume into Polymarket USD volume.",
      "Do not label a last-price gap as arbitrage.",
    ],
    limitations: [
      "Featured Kalshi markets are not an exchange-wide universe.",
      "Resolution-rule differences can make similar titles incomparable.",
    ],
    fallbacks: [
      "If no close match exists, say so and keep venue findings separate.",
      "If bids or asks are missing, keep the comparison indicative.",
    ],
    visuals: ["paired comparison sheet", "native market cards or price views", "finding text"],
    followUps: [
      "Pull both order books.",
      "Compare resolution rules on the matched pair.",
      "Inspect trades on each venue in the same window.",
    ],
  },
]);

export function listResearchPlaybooks() {
  return RESEARCH_PLAYBOOKS.map((playbook) => ({ ...playbook }));
}

export function getResearchPlaybook(id) {
  return RESEARCH_PLAYBOOKS.find((playbook) => playbook.id === id) || null;
}

export function researchKnowledgeSnapshot() {
  return {
    knowledgeVersion: JARVIS_RESEARCH_KNOWLEDGE_VERSION,
    contractVersion: JARVIS_CONTRACT_VERSION,
    contracts: listOperationContracts(),
    playbooks: listResearchPlaybooks(),
    presentation: RESEARCH_PRESENTATION_RULES,
  };
}

export function researchKnowledgePromptText() {
  const playbooks = RESEARCH_PLAYBOOKS.map((playbook) => {
    return [
      `${playbook.id} v${playbook.version}: ${playbook.purpose}`,
      `Examples: ${playbook.exampleQuestions.join(" | ")}`,
      `Use capabilities: ${playbook.capabilities.join(", ")}.`,
      `Checks: ${playbook.qualityChecks.join(" ")}`,
      `Limits: ${playbook.limitations.join(" ")}`,
    ].join(" ");
  }).join(" ");
  return [
    `Lychee research knowledge ${JARVIS_RESEARCH_KNOWLEDGE_VERSION}.`,
    "Playbooks are reusable methods. Select or compose them. If none fits, plan from the validated capability contracts.",
    "Do not invent data, coverage, calculations, or canvas placement.",
    "News source ids: lychee.newsPulse is the live matched headline feed. news.archive is keyword headline search and needs a query. research.search_events is not a news source.",
    RESEARCH_PRESENTATION_RULES.chartSelection,
    RESEARCH_PRESENTATION_RULES.annotations,
    RESEARCH_PRESENTATION_RULES.evidence,
    RESEARCH_PRESENTATION_RULES.placement,
    playbooks,
  ].join(" ");
}

export function renderResearchKnowledgeMarkdown() {
  const lines = [
    "# Jarvis research knowledge",
    "",
    `Knowledge version: ${JARVIS_RESEARCH_KNOWLEDGE_VERSION}.`,
    "",
    "Capability contracts live in `src/lib/jarvis/contract/operations.js` and the operational handbook.",
    "Playbooks live in `src/lib/jarvis/contract/researchKnowledge.js`.",
    "Edit those files, then regenerate with `npm run jarvis:operation-handbook`.",
    "",
    "## Presentation",
    "",
    `- Highlight: ${RESEARCH_PRESENTATION_RULES.highlight}`,
    `- ${RESEARCH_PRESENTATION_RULES.chartSelection}`,
    `- ${RESEARCH_PRESENTATION_RULES.annotations}`,
    `- ${RESEARCH_PRESENTATION_RULES.placement}`,
    "",
    "## Playbooks",
    "",
  ];
  for (const playbook of RESEARCH_PLAYBOOKS) {
    lines.push(`### ${playbook.id}`, "");
    lines.push(`Version: ${playbook.version}`, "");
    lines.push(playbook.purpose, "");
    lines.push("Example questions:", "");
    for (const question of playbook.exampleQuestions) lines.push(`- ${question}`);
    lines.push("", "Required evidence:", "");
    for (const item of playbook.requiredEvidence) lines.push(`- ${item}`);
    lines.push("", `Capabilities: ${playbook.capabilities.join(", ")}`, "");
    lines.push("Quality checks:", "");
    for (const item of playbook.qualityChecks) lines.push(`- ${item}`);
    lines.push("", "Limitations:", "");
    for (const item of playbook.limitations) lines.push(`- ${item}`);
    lines.push("", "Fallbacks:", "");
    for (const item of playbook.fallbacks) lines.push(`- ${item}`);
    lines.push("", `Visuals: ${playbook.visuals.join(", ")}`, "");
    lines.push("Follow-ups:", "");
    for (const item of playbook.followUps) lines.push(`- ${item}`);
    lines.push("");
  }
  return `${lines.join("\n")}\n`;
}
