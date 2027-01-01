#!/usr/bin/env node
import { writeFileSync } from "node:fs";
import { renderFounderHandbookMarkdown } from "../src/lib/jarvis/contract/operations.js";
import { renderResearchKnowledgeMarkdown } from "../src/lib/jarvis/contract/researchKnowledge.js";
import { repoPath } from "../src/lib/jarvis/parity/repo.js";

const markdown = `${renderFounderHandbookMarkdown()}${renderResearchKnowledgeMarkdown()}`;
writeFileSync(repoPath("docs/JARVIS_OPERATION_HANDBOOK.md"), markdown);
process.stdout.write("Wrote docs/JARVIS_OPERATION_HANDBOOK.md\n");
