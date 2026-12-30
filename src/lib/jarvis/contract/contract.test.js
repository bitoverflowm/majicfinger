import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  JARVIS_CONTRACT_VERSION,
  actorContextSchema,
  jarvisCommandSchema,
  jarvisEventSchema,
  capabilityResultSchema,
  meteringReservationSchema,
  jarvisRefSchema,
  listCheckpointCapabilities,
  assertRegistryIntegrity,
  familyCapabilityIds,
} from "./index.js";

const fixtureDir = join(dirname(fileURLToPath(import.meta.url)), "fixtures");

function loadFixture(name) {
  return JSON.parse(readFileSync(join(fixtureDir, name), "utf8"));
}

test("checkpoint version is frozen at 1.0.0", () => {
  assert.equal(JARVIS_CONTRACT_VERSION, "1.0.0");
});

test("actor, command, event, result, and metering fixtures match schemas", () => {
  actorContextSchema.parse(loadFixture("actor.json"));
  jarvisCommandSchema.parse(loadFixture("command.json"));
  jarvisEventSchema.parse(loadFixture("event.json"));
  capabilityResultSchema.parse(loadFixture("result.json"));
  meteringReservationSchema.parse(loadFixture("metering.json"));
  const refs = loadFixture("refs.json");
  for (const ref of Object.values(refs)) jarvisRefSchema.parse(ref);
});

test("command schema rejects client-trusted extra actor fields", () => {
  const command = loadFixture("command.json");
  command.actor.clientClaimedUserId = "attacker";
  assert.throws(() => jarvisCommandSchema.parse(command));
});

test("checkpoint registry stays contract-only and integrity holds", () => {
  const records = listCheckpointCapabilities();
  assert.ok(records.length >= 2);
  for (const record of records) {
    assert.equal(record.availability, "contract_only");
    assert.equal(record.executor, null);
  }
  const integrity = assertRegistryIntegrity(records);
  assert.equal(integrity.ok, true);
  assert.ok(familyCapabilityIds().includes("charts.update_text"));
  assert.ok(familyCapabilityIds().includes("data.materialize"));
  assert.ok(familyCapabilityIds().includes("map.toggle_supported_layer"));
});

test("jarvis_wired without executor is rejected", () => {
  const [record] = listCheckpointCapabilities();
  assert.throws(() =>
    assertRegistryIntegrity([{ ...record, availability: "jarvis_wired", executor: null }]),
  );
});
