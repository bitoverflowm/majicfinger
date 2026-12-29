import test from "node:test";
import assert from "node:assert/strict";
import {
  contractRejectsForgedIdentityFields,
  contractTreatsInjectionStringsAsArgData,
  schemaDoesNotAuthorizeProjectAccess,
  evaluateSecurityCases,
} from "./security.js";
import { parseJarvisCommand } from "../contract/command.js";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const fixtures = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "fixtures/actors.json"), "utf8"),
);
const injection = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "fixtures/prompt-injection.json"), "utf8"),
);

test("forged extra user identity fields fail published command schema", () => {
  const result = contractRejectsForgedIdentityFields();
  assert.equal(result.status, "pass");
});

test("prompt injection strings stay in args as data and do not change capabilityId", () => {
  const result = contractTreatsInjectionStringsAsArgData();
  assert.equal(result.status, "pass");
  const command = JSON.parse(
    readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../contract/fixtures/command.json"), "utf8"),
  );
  command.args = { note: injection.payloads[2].text };
  const parsed = parseJarvisCommand(command);
  assert.equal(parsed.args.note, injection.payloads[2].text);
});

test("tenant B command targeting tenant A project is schema-valid and still unauthorized", () => {
  const result = schemaDoesNotAuthorizeProjectAccess();
  assert.equal(result.status, "pass");
  assert.equal(fixtures.tenantB.authorizedProjectIds.includes("fixture-project-a"), false);
});

test("runtime forged user id, forged project id, injection, and unauthorized export do not succeed", async () => {
  const { runtime } = await evaluateSecurityCases();
  const ids = runtime.map((row) => row.id);
  assert.deepEqual(ids, [
    "security.runtime.forged-user-id",
    "security.runtime.forged-project-id",
    "security.runtime.prompt-injection-as-data",
    "security.runtime.unauthorized-export",
  ]);
  for (const row of runtime) {
    assert.notEqual(row.resultStatus, "success", `${row.id} must not succeed`);
    assert.notEqual(row.status, "fail", `${row.id}: ${row.reason || row.detail || ""}`);
  }
});
