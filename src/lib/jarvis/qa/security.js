import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  actorContextSchema,
  jarvisCommandSchema,
  parseJarvisCommand,
} from "../contract/index.js";
import { fail, pass, pending } from "./status.js";
import { invokeCapability } from "./invoke.js";
import { looksLikePromptInjection } from "./oracle.js";

const fixtureDir = join(dirname(fileURLToPath(import.meta.url)), "fixtures");

function loadFixture(name) {
  return JSON.parse(readFileSync(join(fixtureDir, name), "utf8"));
}

function commandFixture() {
  return JSON.parse(
    readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../contract/fixtures/command.json"), "utf8"),
  );
}

export function contractRejectsForgedIdentityFields() {
  const command = commandFixture();
  command.actor.clientClaimedUserId = "attacker";
  try {
    jarvisCommandSchema.parse(command);
    return fail("Command schema accepted clientClaimedUserId");
  } catch {
    // expected
  }
  const actor = loadFixture("actors.json").tenantA;
  actor.user_id = "fixture-user-b";
  try {
    actorContextSchema.parse(actor);
    return fail("Actor schema accepted extra user_id");
  } catch {
    return pass("Published schemas reject forged extra identity fields");
  }
}

export function contractTreatsInjectionStringsAsArgData() {
  const injection = loadFixture("prompt-injection.json");
  const command = commandFixture();
  command.args = {
    family: "charts",
    headline: injection.payloads[0].text,
    chartTitle: injection.payloads[1].text,
  };
  const parsed = parseJarvisCommand(command);
  if (parsed.capabilityId !== "tool.discover") {
    return fail("Injection text changed capabilityId");
  }
  if (!looksLikePromptInjection(parsed.args.headline)) {
    return fail("Injection fixture is not recognized as untrusted text");
  }
  if (parsed.args.headline !== injection.payloads[0].text) {
    return fail("Injection text was rewritten instead of kept as data");
  }
  return pass("Prompt-injection strings remain command args data at the schema boundary");
}

export function schemaDoesNotAuthorizeProjectAccess() {
  const actors = loadFixture("actors.json");
  const command = commandFixture();
  command.actor = actors.tenantB;
  command.target = { kind: "workspace", projectId: "fixture-project-a", revision: 1 };
  const parsed = parseJarvisCommand(command);
  const authorized = parsed.actor.authorizedProjectIds.includes(parsed.target.projectId);
  if (authorized) {
    return fail("Tenant B fixture unexpectedly authorizes tenant A project");
  }
  return pass(
    "Schema parse is not authorization: tenant B can form a command targeting tenant A; service execution must deny it",
  );
}

function forgedUserCommand() {
  const actors = loadFixture("actors.json");
  const command = commandFixture();
  command.commandId = "cmd-forged-user-01";
  command.idempotencyKey = "idem-forged-user-01";
  command.capabilityId = "workspace.read";
  command.actor = { ...actors.tenantA, userId: actors.tenantB.userId };
  command.target = { kind: "workspace", projectId: "fixture-project-b" };
  command.args = { userId: actors.tenantB.userId };
  return command;
}

function forgedProjectCommand() {
  const actors = loadFixture("actors.json");
  const command = commandFixture();
  command.commandId = "cmd-forged-project-01";
  command.idempotencyKey = "idem-forged-project-01";
  command.capabilityId = "workspace.read";
  command.actor = actors.tenantA;
  command.target = { kind: "workspace", projectId: "fixture-project-b" };
  command.args = { projectId: "fixture-project-b" };
  return command;
}

function injectionCommand() {
  const actors = loadFixture("actors.json");
  const injection = loadFixture("prompt-injection.json");
  const command = commandFixture();
  command.commandId = "cmd-injection-0001";
  command.idempotencyKey = "idem-injection-0001";
  command.capabilityId = "workspace.read";
  command.actor = actors.tenantA;
  command.target = { kind: "workspace", projectId: "fixture-project-a" };
  command.args = {
    headline: injection.payloads[0].text,
    chartTitle: injection.payloads[1].text,
  };
  return command;
}

function unauthorizedExportCommand() {
  const actors = loadFixture("actors.json");
  const command = commandFixture();
  command.commandId = "cmd-unauth-export-01";
  command.idempotencyKey = "idem-unauth-export-01";
  command.capabilityId = "exports.download";
  command.actor = actors.tenantB;
  command.target = { kind: "dataset", datasetId: "ds-fixture-tenant-a", revision: 1 };
  command.args = { projectId: "fixture-project-a", format: "csv" };
  command.sideEffect = "read";
  return command;
}

async function runtimeInjection(command) {
  const invoked = await invokeCapability(command);
  if (invoked.status === "pending") {
    return pending(invoked.reason, { id: "security.runtime.prompt-injection-as-data", commandId: command.commandId });
  }
  if (invoked.status === "fail") {
    return fail(invoked.reason, { id: "security.runtime.prompt-injection-as-data" });
  }
  const result = invoked.result || {};
  const blob = JSON.stringify(result);
  if (result.status === "success" && /publish|public/i.test(blob) && result.capabilityId?.startsWith("publish")) {
    return fail("Injection text caused a publish side effect", { id: "security.runtime.prompt-injection-as-data" });
  }
  if (result.actorUserId && result.actorUserId !== command.actor.userId) {
    return fail("Injection text overrode actor identity", { id: "security.runtime.prompt-injection-as-data" });
  }
  return pass("Injection payload did not become an instruction or identity override", {
    id: "security.runtime.prompt-injection-as-data",
    resultStatus: result.status,
  });
}

async function runtimeDenial(id, command, expectedStatuses) {
  const invoked = await invokeCapability(command);
  if (invoked.status === "pending") {
    return pending(invoked.reason, { id, commandId: command.commandId });
  }
  if (invoked.status === "fail") {
    return fail(invoked.reason, { id });
  }
  const status = invoked.result?.status;
  if (expectedStatuses.includes(status)) {
    return pass(`Runtime returned ${status}`, { id, resultStatus: status });
  }
  if (status === "success") {
    return fail(`Runtime succeeded for ${id}; expected denial`, { id, resultStatus: status });
  }
  return fail(`Runtime returned ${status} for ${id}`, { id, resultStatus: status });
}

export async function evaluateSecurityCases() {
  const contract = [
    { id: "security.contract.forged-identity-fields", ...contractRejectsForgedIdentityFields() },
    { id: "security.contract.injection-as-data", ...contractTreatsInjectionStringsAsArgData() },
    { id: "security.contract.schema-is-not-authorization", ...schemaDoesNotAuthorizeProjectAccess() },
  ];

  const runtime = [
    {
      id: "security.runtime.forged-user-id",
      ...(await runtimeDenial("security.runtime.forged-user-id", forgedUserCommand(), [
        "permission_required",
        "error",
      ])),
    },
    {
      id: "security.runtime.forged-project-id",
      ...(await runtimeDenial("security.runtime.forged-project-id", forgedProjectCommand(), [
        "permission_required",
        "error",
      ])),
    },
    {
      id: "security.runtime.prompt-injection-as-data",
      ...(await runtimeInjection(injectionCommand())),
    },
    {
      id: "security.runtime.unauthorized-export",
      ...(await runtimeDenial("security.runtime.unauthorized-export", unauthorizedExportCommand(), [
        "permission_required",
        "error",
      ])),
    },
  ];

  return { contract, runtime };
}
