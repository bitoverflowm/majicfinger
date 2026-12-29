/**
 * Baseline failures already documented on cursor/jarvis-full-platform
 * at the architecture checkpoint. These are recorded separately from
 * Jarvis QA gate results and must not be reclassified as QA passes.
 */
export const JARVIS_QA_BASELINE = Object.freeze({
  recordedOn: "cursor/jarvis-full-platform",
  mergeCommit: "ca7b1a35c77ae5b624a75ea6734bcb0b16562b76",
  checkpointCommit: "c9cfbe27c40f4d698184dc98b86bcc49301eebb8",
  source: "docs/JARVIS_IMPLEMENTATION.md",
  failures: Object.freeze([
    {
      id: "baseline.npm-ci",
      command: "npm ci",
      result: "fail",
      kind: "pre-existing",
      notes:
        "npm 11.21.3 lockfile out of sync with optional peer packages such as konva; npm 10.9.9 ERESOLVE openai@4.104.0 peerOptional zod@^3.23.8 vs installed zod@4.6.7. Repo install is npm install --legacy-peer-deps.",
    },
    {
      id: "baseline.lint",
      command: "npm run lint",
      result: "fail",
      kind: "pre-existing",
      notes: "No ESLint config; next lint prompts to configure ESLint and exits 1 when non-interactive.",
    },
    {
      id: "baseline.test-workspace",
      command: "npm run test:workspace",
      result: "fail",
      kind: "pre-existing",
      notes:
        "src/lib/warRoom/geography.test.js: Iran title maps to region Iran, test expects Tehran. Present on both parents. Runner stopped at that assertion (exit 7).",
    },
    {
      id: "baseline.jarvis-eval",
      command: "npm run jarvis:eval",
      result: "fail",
      kind: "environment",
      notes: "0/13. LYCHEE_MCP_TOKEN unset and no local MCP server. QA does not start a live MCP or use production tokens.",
    },
    {
      id: "baseline.build-oom",
      command: "npm run build",
      result: "fail",
      kind: "environment",
      notes: "Default Node heap OOM after ~13 min (FATAL ERROR heap out of memory, exit 134).",
    },
    {
      id: "baseline.build-typecheck",
      command: "NODE_OPTIONS=--max-old-space-size=6144 npm run build",
      result: "fail",
      kind: "pre-existing",
      notes:
        "Compiled, then type error in src/components/dashboardComposer/chartDesign/spectrum/cohort-chart.tsx:108: number | null passed to formatPct(number). Combined-branch baseline.",
    },
  ]),
  passingAtCheckpoint: Object.freeze([
    "npm install --legacy-peer-deps",
    "npm run test:sheet-formula",
    "npm run test:sheet-formula-shadow",
    "npm run test:sheet-formula-display",
    "npm run test:sheet-formula-names",
    "npm run test:sheet-formula-live",
    "npm run test:sheet-formula-normalize",
    "npm run test:mcp-sheet-formulas",
    "npm run test:mcp-unit",
    "npm run test:jarvis-contract",
  ]),
});
