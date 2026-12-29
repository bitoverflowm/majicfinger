# Jarvis implementation log

This document tracks the Jarvis full-platform integration branch. Nothing in this checkpoint is a public launch. Production flag `JARVIS_FULL_PLATFORM_ENABLED` stays off.

## Progress checklist

- [x] Fetch origin and record SHAs
- [x] Create `cursor/jarvis-full-platform` from latest `origin/main`
- [x] Merge latest `origin/cursor/project-combined`
- [x] Preserve chart implementation and historical/download implementation
- [x] Reconcile merge conflicts without discarding either side's intended work
- [x] Baseline install, lint, build, and relevant tests
- [x] Architecture checkpoint: registry contract, actor/data/workspace refs, command/event schemas, metering contract, fixtures, version
- [x] Start capability audit inventory
- [ ] Shared service registry wired to real executors
- [ ] Durable runs, jobs, watches, and worker
- [ ] Workspace/chart/sheet/text command executors
- [x] Terminal controllers for War Room, Holders, Markets, Compare, Social Signals
- [ ] Voice + text Jarvis UI
- [ ] Metering reserve/settle on the shared credit ledger
- [ ] QA gates 1–11 from the project brief
- [ ] Owner preview setup (`docs/JARVIS_SETUP.md`)

Capability coverage is in `docs/JARVIS_CAPABILITIES.md` and `docs/JARVIS_CAPABILITIES.json`. Terminal controller rows are enumerated; other families stay not implemented until their workstreams land.

## Branch graph

```
origin/main                 2586ce36c8ff6cf605bc21e51ad14773dc0cee34
  PR #84 historical/download dc14521048e1a3e7b824fa335d5f414634629ca7
  PR #83 pause X replies     4d78027d0e780d070573dbd52aec32adf284a07f
origin/cursor/project-combined 05fefb98e83f2c7bcefe213b3302e55ea64d0ad1
  latest chart text/label work
merge-base                  b6e8a0b144230f12db6f746ecbe5cd1103cec100
  main unique since base: 8 commits
  combined unique since base: 46 commits

cursor/jarvis-full-platform
  created from origin/main 2586ce36
  merge commit              ca7b1a35c77ae5b624a75ea6734bcb0b16562b76
  parents                   2586ce36 + 05fefb98
  checkpoint commit         9601e1750746c483a7cf00fccb7f2bc6e3c68b4b
```

## Merge manifest

| Ref | SHA | Action |
|---|---|---|
| `origin/main` | `2586ce36c8ff6cf605bc21e51ad14773dc0cee34` | Branch start |
| `origin/cursor/project-combined` | `05fefb98e83f2c7bcefe213b3302e55ea64d0ad1` | Merged |
| `origin/cursor/mcp-historical-data-44ed` | `dc14521048e1a3e7b824fa335d5f414634629ca7` | Already in main via PR #84; not merged again |
| `origin/cursor/pause-lychee-x-replies-e792` | `4d78027d0e780d070573dbd52aec32adf284a07f` | Already in main via PR #83; X replies stay paused |

No other remote was merged. Open PRs #52–#60 are the Formualizer stack; those heads are already ancestors of `origin/cursor/project-combined`.

### Intentionally not merged

These remotes have commits whose SHAs are not on main or combined, but equivalent patches already landed, or the work is stale/unrelated:

| Ref | Unique SHA | Why skipped |
|---|---|---|
| `cursor/design-mode-modal-dismiss-4175` | `8aca1023` | Equivalent patch on combined as `b40372ca`. PR #72 closed unmerged. |
| `cursor/match-picker-details-ba9a` | `2ca0afb7` | Equivalent patch on combined as `daa1d98f`. PR #65 closed unmerged. |
| `cursor/calc-cell-value-flash-9099` | `28b2d1ac` | Equivalent patch on combined as `dc76952c`. |
| `cursor/telegram-journey-*` | Oct 2026 | Unrelated visitor-journey alerts; not current founder platform work. |

No missing unpushed founder ref was reported by the remote. If the founder machine has later unpushed chart work, that ref is not on origin.

## Conflict resolutions

Only one file conflicted: `src/app/layout.js`.

- `origin/main` removed `BlackFridayBanner` in PR #70 and deleted the promo files.
- `origin/cursor/project-combined` still imported `BlackFridayBanner` from the merge-base and added `ProjectLaunchOverlay`.
- Resolution: keep `ProjectLaunchOverlay`; do not restore the Black Friday banner or promo files.

All other overlapping paths auto-merged. After merge the tree contains:

- Chart design stack from combined, including `ChartEditableText`, `ChartLabelFormatPopover`, `ChartTextFormatControls`, `chartLabelFormat.js`
- Historical execution from main: `src/lib/mcp/historicalPull.js`, `src/lib/mcp/data/historical*.js`, `pull_historical_data`
- `prepare_full_pull` calls `runHistoricalPull` (main behavior), not the combined placeholder estimate path

## Baseline environment

- Node `v24.24.0` (package.json engines: `24.x`)
- Package manager: npm, lockfileVersion 3
- Repo install command from `vercel.json`: `npm install --legacy-peer-deps`
- `npm ci` failed before that:
  - npm 11.21.3: lockfile out of sync with optional peer packages such as `konva`
  - npm 10.9.9: ERESOLVE `openai@4.104.0` peerOptional `zod@^3.23.8` vs installed `zod@4.6.7`
- `npm install --legacy-peer-deps` succeeded and added 1978 packages. It wrote `hasInstallScript: true` into `package-lock.json`; that incidental lockfile change was discarded.

## Baseline results

Recorded on merge commit `ca7b1a35` before checkpoint files were added.

| Command | Result | Notes |
|---|---|---|
| `npm ci` | FAIL (pre-existing) | See install notes above |
| `npm install --legacy-peer-deps` | PASS | Matches `vercel.json` |
| `npm run lint` | FAIL (pre-existing) | No ESLint config; `next lint` prompts to configure ESLint and exits 1 when non-interactive |
| `npm run test:workspace` | FAIL (pre-existing) | `src/lib/warRoom/geography.test.js`: Iran title maps to region `Iran`, test expects `Tehran`. Present on both parents. Runner stopped at that assertion (exit 7) |
| `npm run test:sheet-formula` | PASS | |
| `npm run test:sheet-formula-shadow` | PASS | |
| `npm run test:sheet-formula-display` | PASS | |
| `npm run test:sheet-formula-names` | PASS | |
| `npm run test:sheet-formula-live` | PASS | |
| `npm run test:sheet-formula-normalize` | PASS | |
| `npm run test:mcp-sheet-formulas` | PASS | |
| `npm run test:mcp-unit` | PASS | Includes historical unit tests |
| `npm run jarvis:eval` | FAIL (environment) | 0/13. `LYCHEE_MCP_TOKEN` unset and no local MCP server |
| `npm run build` | FAIL (environment) | Default Node heap OOM after ~13 min (`FATAL ERROR: ... heap out of memory`, exit 134) |
| `NODE_OPTIONS=--max-old-space-size=6144 npm run build` | FAIL (pre-existing, combined) | Compiled, then type error in `src/components/dashboardComposer/chartDesign/spectrum/cohort-chart.tsx:108`: `number \| null` passed to `formatPct(number)` |

These failures were not introduced by the checkpoint. Chart type-checking was not rewritten in this phase.

## Architecture checkpoint 1.0.0

Stable contract for later parallel workstreams. Shared auth, billing, query, and chart systems were not rewritten.

| Contract | Path |
|---|---|
| Version and feature flag default | `src/lib/jarvis/contract/version.js` |
| Status / availability / event enums | `src/lib/jarvis/contract/statuses.js` |
| Actor, workspace, dataset, market, terminal refs | `src/lib/jarvis/contract/refs.js` |
| Actor context | `src/lib/jarvis/contract/actor.js` |
| Canonical command | `src/lib/jarvis/contract/command.js` |
| Canonical event | `src/lib/jarvis/contract/event.js` |
| Capability result | `src/lib/jarvis/contract/result.js` |
| Metering reservation | `src/lib/jarvis/contract/metering.js` |
| Capability families | `src/lib/jarvis/contract/families.js` |
| Checkpoint registry | `src/lib/jarvis/contract/registry.js` |
| Fixtures | `src/lib/jarvis/contract/fixtures/` |
| Contract tests | `src/lib/jarvis/contract/contract.test.js` |
| Inventory builder | `src/lib/jarvis/inventory/buildInventory.js` |

Rules frozen by this checkpoint:

- `userId` is server-authored. Extra client/model identity fields fail schema validation.
- Capability IDs are `family.operation`.
- Result status is one of `success`, `partial`, `no_data`, `unavailable`, `permission_required`, `needs_clarification`, `needs_confirmation`, `budget_exhausted`, `error`.
- A capability marked `jarvis_wired` must have an executor.
- Metering reuses `McpCreditAccount` / `McpCreditLedger`. No separate Jarvis balance.
- `JARVIS_FULL_PLATFORM_ENABLED` defaults false.

Checkpoint registry currently exposes only `tool.discover` and `catalog.list`, both `contract_only` with `executor: null`.

## Checkpoint test results

| Command | Result |
|---|---|
| `node --import ./scripts/register-alias.mjs --test src/lib/jarvis/contract/contract.test.js src/lib/jarvis/inventory/inventory.test.js` | PASS 7/7 |
| `node --import ./scripts/register-alias.mjs ./scripts/jarvis-capability-inventory.mjs` | PASS, 238 inventory items at checkpoint; workstream 4 regenerates the inventory |

Workstream 4 terminal controllers live in `src/lib/jarvis/terminals/`. Run `npm run test:jarvis-terminals`. Rain radar returns `Rain radar isn't connected yet`. Pending view commands apply when the matching surface host connects.

## Next workstreams

Branch from this checkpoint. Do not independently rewrite shared types, registries, auth, billing, query, or chart systems.

1. Core orchestration, registry executors, durable workers, metering
2. Dataset/research adapters on existing historical and catalog services
3. Workspace, chart, sheet, text, export, publish operations
4. Terminal controllers — `src/lib/jarvis/terminals/` (`npm run test:jarvis-terminals`)
5. Voice + text UI against these events/commands
6. QA/security using the capability inventory
