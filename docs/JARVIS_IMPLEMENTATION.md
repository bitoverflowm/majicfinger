# Jarvis implementation log

This document tracks the Jarvis full-platform integration branch. Nothing in this checkpoint is a public launch. Production flag `JARVIS_FULL_PLATFORM_ENABLED` stays off.

## Progress checklist

- [x] Fetch origin and record SHAs
- [x] Create `cursor/jarvis-full-platform` from latest `origin/main`
- [x] Merge latest `origin/cursor/project-combined`
- [x] Re-merge newer `origin/cursor/project-combined` charting commits after the checkpoint
- [x] Preserve chart implementation and historical/download implementation
- [x] Reconcile merge conflicts without discarding either side's intended work
- [x] Baseline install, lint, build, and relevant tests
- [x] Architecture checkpoint: registry contract, actor/data/workspace refs, command/event schemas, metering contract, fixtures, version
- [x] Start capability audit inventory
- [x] Shared service registry wired to real executors
- [x] Durable runs, jobs, watches, and worker
- [x] Workspace/chart/sheet/text command executors
- [x] Terminal controllers for War Room, Holders, Markets, Compare, Social Signals
- [x] Voice + text Jarvis UI
- [x] Metering reserve/settle on the shared credit ledger
- [ ] QA gates 1–11 from the project brief
- [ ] Owner preview setup (`docs/JARVIS_SETUP.md`)

Capability coverage is in `docs/JARVIS_CAPABILITIES.md` and `docs/JARVIS_CAPABILITIES.json`. Owner setup is in `docs/JARVIS_SETUP.md`. The parity gate binds current product controls to wired executors. Local section 13 stories that can run here are recorded in `docs/JARVIS_QA.md`. No capability is marked done.

## Branch graph

```
origin/main                 2586ce36c8ff6cf605bc21e51ad14773dc0cee34
  PR #84 historical/download dc14521048e1a3e7b824fa335d5f414634629ca7
  PR #83 pause X replies     4d78027d0e780d070573dbd52aec32adf284a07f
origin/cursor/project-combined 05fefb98e83f2c7bcefe213b3302e55ea64d0ad1
  chart text/label work at first merge
origin/cursor/project-combined f1de32c8cfb299b07dea4f9b4d1bde2fe9402e93
  later chart text, color, pie-label, and dashboard loading work
origin/cursor/project-combined 51b1bb4e8e7dc9388e0559dc91d5b13446687955
  chart text wrap and numbered citation sources
origin/cursor/project-combined 24c9d37d5b948dbbffb2baa624d1a2b928db3be6
  chart titles and subtitles kept past the old 200-character cutoff
origin/cursor/project-combined 7b85bcd81acac34ff9208aa697390dab25de43db
  citation marks ignored when matching a later chart-text highlight
origin/cursor/project-combined 70c75ff32026a73d3473c9773ea7de0d7b398342
  chart citations, Shift+Enter line breaks, and sheet data-pull from chart integrate
merge-base                  b6e8a0b144230f12db6f746ecbe5cd1103cec100
  main unique since base: 8 commits
  combined unique since base at first merge: 46 commits

cursor/jarvis-full-platform
  created from origin/main 2586ce36
  merge commit              ca7b1a35c77ae5b624a75ea6734bcb0b16562b76
  parents                   2586ce36 + 05fefb98
  checkpoint commit         9601e1750746c483a7cf00fccb7f2bc6e3c68b4b
  accepted checkpoint head  c9cfbe27c40f4d698184dc98b86bcc49301eebb8
  chart re-merge            771a564cb1527f85a09a884315a50dcf35c2aba7
  parents                   c9cfbe27 + f1de32c8
  chart re-merge            2df6b66232b6c7c8e8b25a20a42bea4a33432bb8
  parents                   771a564c + 51b1bb4e
  chart re-merge            de5a1a3c785ebd9dc43ca1240643371f7b0c9504
  parents                   2df6b662 + 24c9d37d
  chart re-merge            feefc767e52dd93e23fb3c9a3196b9f6aa6181e6
  parents                   de5a1a3c + 7b85bcd8
  chart re-merge            f502d9eee42f8f65f13517d7907c311c0817d772
  parents                   feefc767 + 70c75ff3
```

## Merge manifest

| Ref | SHA | Action |
|---|---|---|
| `origin/main` | `2586ce36c8ff6cf605bc21e51ad14773dc0cee34` | Branch start |
| `origin/cursor/project-combined` | `05fefb98e83f2c7bcefe213b3302e55ea64d0ad1` | Merged at checkpoint |
| `origin/cursor/project-combined` | `f1de32c8cfb299b07dea4f9b4d1bde2fe9402e93` | Re-merged after checkpoint; 7 newer charting commits |
| `origin/cursor/project-combined` | `51b1bb4e8e7dc9388e0559dc91d5b13446687955` | Re-merged again; chart text wrap and numbered sources |
| `origin/cursor/project-combined` | `24c9d37d5b948dbbffb2baa624d1a2b928db3be6` | Re-merged again; longer chart titles and subtitles |
| `origin/cursor/project-combined` | `7b85bcd81acac34ff9208aa697390dab25de43db` | Re-merged again; citation marks ignored in highlight matching |
| `origin/cursor/project-combined` | `70c75ff32026a73d3473c9773ea7de0d7b398342` | Re-merged again; citations, Shift+Enter, and chart integrate data pull. Latest charting head at this retest |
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

Second merge of `origin/cursor/project-combined` `f1de32c8` into checkpoint head `c9cfbe27` used the ort strategy and produced no conflicts. A third merge brought `51b1bb4e` in with no conflicts. A fourth merge brought `24c9d37d` in with no conflicts. A fifth merge brought `7b85bcd8` in with no conflicts. A sixth merge brought `70c75ff3` in with no conflicts. The cohort chart type fix was kept through that merge. Chart files from those heads were taken as-is. Historical download files stayed on the integration branch: `src/lib/mcp/historicalPull.js` remains present, and `prepare_full_pull` still calls `runHistoricalPull`.

No other current charting remote was newer than `origin/cursor/project-combined` `70c75ff3`. Parallel Jarvis workstream branches were not merged: `cursor/jarvis-core`, `cursor/jarvis-data`, `cursor/jarvis-qa`, `cursor/jarvis-workspace`, `cursor/jarvis-parity-gate`, `cursor/jarvis-terminals`, and `cursor/jarvis-voice-ui`.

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

## Integrated candidate build and baseline fixes

Accepted checkpoint head: `c9cfbe27c40f4d698184dc98b86bcc49301eebb8`.

Build fix, before the later chart re-merge:

- `src/components/dashboardComposer/chartDesign/spectrum/cohort-chart.tsx` now reads the hovered retention cell once and passes that `number` to `formatPct`. Null cells still skip the tooltip and footer text.
- `package.json` `build` runs Next with `node --max-old-space-size=6144`. Default Node heap still OOMs on this app.
- Production `next build` sets `NODE_ENV=production`, so `MONGODB_URI` must be set. Static generation of guide pages that embed public charts calls Mongo.

Command used for the successful production build on this VM:

```bash
MONGODB_URI="$MONGODB_URI_DEV" npm run build
```

The injected `MONGODB_URI_DEV` points at `127.0.0.1:27018`. That port was not serving Mongo, so the verification build used a local empty Mongo on the same port. No database URI is committed.

| Command | Result | Notes |
|---|---|---|
| `npm run build` with heap 6144, after the cohort type fix | PASS | Exit 0. Compiled, typechecked, and generated 96/96 static pages |
| `npm install --legacy-peer-deps` | PASS | Re-run after the ESLint packages were added |
| `npm run lint` | PASS | Config is `.eslintrc.json` (`next/core-web-vitals`) with `eslint@8.57.1` and `eslint-config-next@14.2.35`. `next lint` no longer prompts. Exit 0, with existing warnings left visible |
| `npm run test:workspace` | PASS | Iran titles now resolve to `Tehran` on the War Room globe path |
| `npm run test:sheet-formula` | PASS | |
| `npm run test:sheet-formula-shadow` | PASS | |
| `npm run test:sheet-formula-display` | PASS | |
| `npm run test:sheet-formula-names` | PASS | |
| `npm run test:sheet-formula-live` | PASS | |
| `npm run test:sheet-formula-normalize` | PASS | |
| `npm run test:mcp-sheet-formulas` | PASS | |
| `npm run test:mcp-unit` | PASS | |
| `npm run test:jarvis-contract` | PASS | |
| `npm run jarvis:eval` | PENDING | 0/13. `LYCHEE_MCP_TOKEN` is unset and no local MCP server is running. Command: `npm run jarvis:eval` |

After merging `origin/cursor/project-combined` `f1de32c8` and applying the baseline fixes, the same production build command was run again:

```bash
MONGODB_URI="$MONGODB_URI_DEV" npm run build
```

| Command | Result | Notes |
|---|---|---|
| `MONGODB_URI="$MONGODB_URI_DEV" npm run build` | PASS | Exit 0 after merging `7b85bcd8`. Heap 6144 is in the `build` script. Compiled, linted with the new ESLint config, typechecked, and generated 96/96 static pages |

Final retest after merging `origin/cursor/project-combined` `70c75ff3` and re-running install:

| Command | Result | Notes |
|---|---|---|
| `npm install --legacy-peer-deps` | PASS | Exit 0. Adds `eslint@8.57.1` and `eslint-config-next@14.2.35`. Incidental root `hasInstallScript` was left out of the lockfile |
| `MONGODB_URI="$MONGODB_URI_DEV" npm run build` | PASS | Exit 0. Compiled, linted, typechecked, and generated 96/96 static pages. Heap 6144 remains in the `build` script |
| `npm run lint` | PASS | Exit 0. 0 errors, 475 warnings left visible |
| `npm run test:workspace` | PASS | 30/30. Iran titles resolve to `Tehran` |
| `npm run test:sheet-formula` | PASS | |
| `npm run test:sheet-formula-shadow` | PASS | |
| `npm run test:sheet-formula-display` | PASS | |
| `npm run test:sheet-formula-names` | PASS | |
| `npm run test:sheet-formula-live` | PASS | |
| `npm run test:sheet-formula-normalize` | PASS | |
| `npm run test:mcp-unit` | PASS | |
| `npm run test:jarvis-contract` | PASS | 7/7 |
| `npm run jarvis:eval` | PENDING | `LYCHEE_MCP_TOKEN` is unset and no local MCP server is running. Command: `npm run jarvis:eval` |

Lint fixes kept the same user-visible copy. Apostrophes and quotes in JSX text were escaped, missing list keys were added, and undefined JSX names were imported. `useProductionDatabase` and `useTestKeys` were renamed because ESLint treats `use*` helpers as React hooks. The Kalshi place-dashboard effect now runs before the missing-source return.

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

## Workstream integration

Finished workstream PRs were merged onto `cursor/jarvis-full-platform`. Each PR still targeted that branch. None of these PRs, and not PR 85, were merged into `main`. Pushing the integration branch caused GitHub to mark PRs 86–92 merged into `cursor/jarvis-full-platform`, because those heads are now contained in the base branch. GitHub will not reopen a merged pull request. PR 85 stays open against `main`.

| Order | PR | Branch | Head merged | Merge commit | Conflicts |
|---|---|---|---|---|---|
| 1 | 88 | `cursor/jarvis-core` | `10f1310c6e75a5fd63cfa95d93f2d19c67d840e3` | `80437f99` | none |
| 2 | 89 | `cursor/jarvis-data` | `4d8ef76c04d7cc6dd0ec6f9a89f0e8d2fc01e381` | `45fb0798` | none |
| 3 | 87 | `cursor/jarvis-workspace` | `eefa19a5527a9a8bfcc0fb0a70a0ad148713d20f` | `4cfdb448` | `package.json` scripts |
| 4 | 90 | `cursor/jarvis-terminals` | `23eebf44eff90fdeb9ac93da98be4a0960f3d27a` | `fc358b02` | `package.json`, `src/lib/jarvis/inventory/inventory.test.js` |
| 5 | 92 | `cursor/jarvis-voice-ui` | `25df471b367c8ff6c05ff71b3336c3607b6c2016` | `20bd33a5` | `package.json`, `package-lock.json` |
| 6 | 86 | `cursor/jarvis-qa` | `b18bbb416924ff090c041fefc26ec71cb0deb2f2` | `3e8ea5ac` | `package.json` |
| 7 | 91 | `cursor/jarvis-parity-gate` | `0ffb24725714a1ef0e4b8d4bbdc2da846493df41` | `74ab6afe` | `package.json`, capability docs, inventory builder, inventory test |

Conflict resolutions kept the 6144 MB heap, ESLint config, chart loading, terminal hosts, and wake-word sync. Parity inventory and capability docs were taken from PR 91, then regenerated after bindings landed.

Latest chart code remains `origin/cursor/project-combined` `70c75ff32026a73d3473c9773ea7de0d7b398342`, including `isTailwindChartColor`. Historical download remains `src/lib/mcp/historicalPull.js` and `prepare_full_pull` → `runHistoricalPull`.

### Wiring

- Live registry: `createLiveRegistry()` in `src/lib/jarvis/core/registry.js`. Checkpoint `listCheckpointCapabilities()` stays contract-only.
- Product bindings: `src/lib/jarvis/platform/bindings.js`. Chart options, styles, mapping, and text map to the chart executors. `productBindings` max is 2000.
- Shared executor: `executeJarvisCapability` in `src/lib/jarvis/platform/execute.js`.
- UI text and voice both post to `/api/jarvis/ui/turns` and use the live planner unless `JARVIS_FIXTURE_TRANSPORT` is set.
- Signed-in UI and core actors load owned project ids on the server. Client project lists are not trusted.
- Core reserves and settles credits. The Jarvis historical path skips the MCP charge when `meteredByCore` is true. The existing MCP path still uses `chargeCredits`.
- `JARVIS_FULL_PLATFORM_ENABLED` stays off by default. UI preview uses `JARVIS_UI_PREVIEW=1`.

### Integration retest

| Command | Result |
|---|---|
| `MONGODB_URI="$MONGODB_URI_DEV" npm run build` | PASS, heap 6144, 96/96 pages |
| `npm run lint` | PASS, 0 errors, 478 warnings |
| `npm run test:workspace` | PASS, 30/30 |
| `npm run test:sheet-formula` | PASS |
| `npm run test:mcp-unit` | PASS |
| `npm run test:jarvis-contract` | PASS, 29/29 |
| `npm run test:jarvis-core` | PASS, 10/10 |
| `npm run test:jarvis-data` | PASS, 8/8 |
| `npm run test:jarvis-platform` | PASS, 4/4 |
| `npm run test:jarvis-workspace` | PASS, 36/36 |
| `npm run test:jarvis-terminals` | PASS, 13/13 |
| `npm run test:jarvis-ui` | PASS, 17/17 |
| `npm run test:jarvis-qa` | PASS, 13/13; coverage harness pass 31, fail 0, pending 86 |
| `npm run jarvis:parity-gate` | PASS, 1752 controls, 0 unbound, 0 failures |
| `npm run jarvis:eval` | PENDING — needs `LYCHEE_MCP_TOKEN` and a running MCP server |

The data fixture credit balance is reset in the data test setup so a repeated local run is not blocked by the monthly allotment.

### Honest gaps

- No live model key is configured here, so the planner uses the fixture provider script.
- Live microphone and Hey Jarvis wake word were not exercised in a browser.
- Section 13 gates 2, 3, 4, 5, 6, 9, and 10 passed on local fixtures. Gates 1, 7, 8, and 11 stay pending.
- Sheet CSV export now neutralizes formula cells. Numeric cells stay unprefixed.
- Alerts and watches can pause, resume, and list through terminal controls. Create, update, and delete return unavailable.
- Rain radar stays unavailable. Custom domain publish stays unavailable.
- MCP tools are bound to equivalent family capabilities. There is no separate full MCP dispatcher inside Jarvis.
- `npm run jarvis:eval` still needs `LYCHEE_MCP_TOKEN` and a running MCP server.
- The QA baseline file still records the earlier checkpoint failures separately from this retest.
