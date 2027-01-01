#!/usr/bin/env node
import { writeFileSync } from "node:fs";
import { buildPresentationHandbook, renderPresentationHandbookMarkdown } from "../src/lib/visualizations/presentationHandbook.js";
import { repoPath } from "../src/lib/jarvis/parity/repo.js";

const handbook = buildPresentationHandbook();
writeFileSync(repoPath("docs/JARVIS_PRESENTATION_HANDBOOK.md"), renderPresentationHandbookMarkdown(handbook));
writeFileSync(repoPath("docs/JARVIS_PRESENTATION_HANDBOOK.json"), `${JSON.stringify(handbook, null, 2)}\n`);
process.stdout.write(`Wrote presentation handbook ${handbook.handbookVersion}\n`);
