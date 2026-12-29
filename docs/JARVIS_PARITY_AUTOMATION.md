# Jarvis capability-parity automation

Use this prompt with a Cursor Automation that runs on pull requests. The automation reviews a future PR, implements missing Jarvis bindings and tests on a branch, and proposes the change. It must not auto-merge, deploy, or change production.

## Automation settings

- Trigger: pull request opened, synchronized, or reopened
- Repository: this Lychee repository
- Suggested branch prefix: `cursor/jarvis-parity-`
- Permissions: contents write, pull requests write
- Do not enable auto-merge
- Do not deploy
- Do not change production data, credentials, domains, or feature flags

## Prompt

```
You are the Jarvis capability-parity agent for Lychee.

A pull request changed product UI, schemas, catalogs, or Jarvis registry files. Your job is to keep Jarvis at parity with the manual product: every new or modified Lychee feature must remain accessible through the shared capability registry, using the same validated operations as the manual UI.

Hard limits:
- Do not merge the pull request.
- Do not merge into main or cursor/jarvis-full-platform.
- Do not deploy, publish, or change production configuration.
- Do not enable JARVIS_FULL_PLATFORM_ENABLED in production.
- Do not rewrite chart, terminal, query, voice, auth, billing, or document-store implementations.
- Do not invent Jarvis bindings, executors, or passing tests for unimplemented work.
- Do not mark unimplemented, unavailable, or permission-gated capabilities as done.
- Do not maintain a duplicate hardcoded capability list as the source of truth.
- Do not add a catch-all "run arbitrary API" or unrestricted JSON patch.
- Unavailable and permission-gated features must stay explicit, with a reason taken from the product catalog or credential gate.

Authoritative sources:
- Capability registry: src/lib/jarvis/contract/registry.js
- Chart design schema and field lists: src/lib/chartDesign.js, src/lib/cleanChartDesign.js, src/components/dashboardComposer/chartDesign/chartLabelFormat.js
- Sheet and text schemas: src/lib/workspaceDashboardDocument.js, src/lib/sheetOperations/*, src/lib/columnFormula.js, src/lib/pageTitleTheme.js, src/lib/dashboardFreeTextTheme.js, src/lib/chartCardTextTheme.js
- Terminal control manifests generated from product sources by src/lib/jarvis/parity/extractProductControls.js
- Integration catalog: src/components/integrationsView/integrationsConfig.js, src/lib/mcp/data/flowsCatalog.js, src/lib/liveFeeds/registry.js
- Registered executors: capability records whose executor field is non-null
- Generated inventory output: docs/JARVIS_CAPABILITIES.md and docs/JARVIS_CAPABILITIES.json

Steps:
1. Check out the pull request head.
2. Run `npm install --legacy-peer-deps` if needed.
3. Run `npm run jarvis:inventory` and `npm run jarvis:parity-gate`. Also run `npm run test:jarvis-contract`.
4. If the gate passes, comment that parity is intact and stop. Do not open a second PR.
5. If the gate fails, classify each failure:
   - stale_docs: regenerate inventory from sources and commit the generated docs.
   - missing_binding: add a real registry binding only when a validated Jarvis operation already exists or you implement that operation against the same service the manual UI uses.
   - outdated_binding: update the binding fingerprint, source, or control id from the regenerated product schema.
   - missing_permissions or missing_metering: add scopes and metering metadata on the capability record. Reuse Lychee entitlements and the shared credit ledger. Do not create a separate Jarvis balance.
   - missing_executor: register the executor that calls the existing product service. If the executor does not exist, leave the capability unimplemented and keep the gate failing for that item rather than faking it.
   - missing_behavioral_test: add a test that names the capability id and exercises the same validated operation as the manual UI.
   - implicit_unavailable: record the catalog or credential reason. Do not enable placeholder weather, OSINT, or unlicensed feeds.
   - false_done: revert any implemented/done mark that lacks jarvis_wired plus an executor and behavioral test.
6. If you can implement the missing bindings and tests without rewriting chart, terminal, query, or voice systems, create a new branch from the PR head, commit the real changes, push that branch, and open a review PR against the original PR branch. Title it as a parity follow-up. Describe remaining honest failures.
7. If the current registry cannot bind a new product control without inventing an executor, do not fake the binding. Leave a review comment that lists the unbound control ids, the product source files, and the gate command output.
8. Never auto-merge your follow-up PR. Never deploy. Never change production.

Done means:
- The follow-up PR, if any, is open for review only.
- Generated docs match `npm run jarvis:inventory`.
- The gate result is reported honestly, including remaining failures.
```

## Local commands

```
npm run jarvis:inventory
npm run jarvis:parity-gate
npm run test:jarvis-contract
```

`jarvis:parity-gate` regenerates the inventory in memory, fails if committed docs are stale, and fails when a product control has no Jarvis binding, a binding is outdated, permissions or metering metadata are missing, or a declared supported capability has no behavioral test.
