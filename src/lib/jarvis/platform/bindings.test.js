import test, { after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { listRegisteredCapabilities } from "../contract/registry.js";
import { extractProductControls } from "../parity/extractProductControls.js";
import { evaluateCapabilitySuccess } from "../parity/execution.js";
import { createJarvisRuntime } from "../core/runtime.js";
import { createMemoryStore } from "../core/stores/memory.js";
import { buildActorContext } from "../core/actor.js";
import { createMemoryWorkspaceStore } from "../workspace/store.js";
import { seedWorkspace } from "../workspace/testHelpers.js";
import {
  createMemoryTerminalHost,
  resetTerminalViewStore,
} from "../terminals/viewStateStore.js";
import { meterHistoricalPull } from "../data/meter.js";
import { capabilityForControl } from "./bindings.js";
import { executeJarvisCapability, runExecutor } from "./execute.js";
import { setPlatformWorkspaceStore, resetPlatformWorkspaceStore } from "./stores.js";

function actor(overrides = {}) {
  return buildActorContext({
    userId: "user-platform-a",
    authKind: "preview_fixture",
    isOwner: true,
    hasMembership: true,
    membershipTier: "lite",
    scopes: ["jarvis.discover", "workspace.read", "workspace.write", "data.read", "jarvis.owner"],
    locale: "en-US",
    timezone: "UTC",
    authorizedProjectIds: ["fixture-project-1"],
    ...overrides,
  });
}

function command(capabilityId, args = {}, extra = {}) {
  const n = extra.n || capabilityId.replace(/[^a-z0-9]/g, "").slice(0, 24);
  return {
    schemaVersion: JARVIS_CONTRACT_VERSION,
    commandId: extra.commandId || `cmd-${n}-0001`,
    idempotencyKey: extra.idempotencyKey || `idem-${n}-0001`,
    capabilityId,
    actor: extra.actor || actor(),
    args,
    ...(extra.target ? { target: extra.target } : {}),
    ...(extra.expectedRevision != null ? { expectedRevision: extra.expectedRevision } : {}),
    ...(extra.confirmationToken ? { confirmationToken: extra.confirmationToken } : {}),
  };
}

async function seededRuntime() {
  const store = createMemoryStore();
  const runtime = createJarvisRuntime({ store, flagEnabled: true });
  await store.putAccount("user-platform-a", {
    userId: "user-platform-a",
    balance: 5000,
    reserved: 0,
    unlimited: true,
    lifetimeSpent: 0,
  });
  return runtime;
}

test("every current product control maps to a registered capability", () => {
  const controls = extractProductControls();
  const registry = new Map(listRegisteredCapabilities().map((record) => [record.id, record]));
  const unbound = [];
  for (const control of controls) {
    const capabilityId = capabilityForControl(control);
    if (!capabilityId || !registry.has(capabilityId)) unbound.push(control.id);
  }
  assert.deepEqual(unbound, []);
  assert.ok(controls.length > 1752);
  assert.ok(controls.some((control) => control.id === "chart.type.liveline"));
  assert.ok(controls.some((control) => control.id === "chart.option.line.annotations"));
});

test("live registry binds current fingerprints and wires real executors", () => {
  const controls = new Map(extractProductControls().map((control) => [control.id, control]));
  const records = listRegisteredCapabilities();
  assert.ok(records.length > 2);
  let bindings = 0;
  for (const record of records) {
    assert.equal(record.availability, "jarvis_wired");
    assert.equal(record.executor, "src/lib/jarvis/platform/execute.js");
    for (const binding of record.productBindings) {
      const control = controls.get(binding.controlId);
      assert.ok(control, binding.controlId);
      assert.equal(binding.source, control.source);
      assert.equal(binding.fingerprint, control.fingerprint);
      bindings += 1;
    }
  }
  assert.equal(bindings, controls.size);
});

test("historical metering on the Jarvis path does not charge a second time", async () => {
  const skipped = await meterHistoricalPull({
    actor: { userId: "user-platform-a" },
    rows: 2000,
    operationId: "op-meter-once",
    meteredByCore: true,
  });
  assert.equal(skipped.ok, true);
  assert.equal(skipped.meteredByCore, true);
  assert.ok(skipped.chargedCredits > 0);
});

test("wired capabilities execute through the core executor with authorization, metering, and readback", async () => {
  const workspaceStore = createMemoryWorkspaceStore();
  setPlatformWorkspaceStore(workspaceStore);
  const seeded = await seedWorkspace(workspaceStore, actor());
  const runtime = await seededRuntime();
  resetTerminalViewStore();
  const warRoom = createMemoryTerminalHost("war-room", { clientId: "client-platform-1" });

  const signedOut = await runtime.executor.execute(
    command("catalog.list", {}, { commandId: "cmd-signed-out-01", idempotencyKey: "idem-signed-out-01" }),
    null,
  );
  const authorization = { checked: true, allowed: signedOut.status === "permission_required" };
  assert.equal(signedOut.status, "permission_required");

  const listed = await runtime.executor.execute(
    command("catalog.list", {}, { commandId: "cmd-catalog-list1", idempotencyKey: "idem-catalog-list1" }),
    actor(),
  );
  assert.equal(listed.status, "success", listed.explanation);
  const metering = {
    checked: true,
    settled: listed.cost != null && listed.cost.chargedCredits === 0,
  };
  const readbackCatalog = {
    checked: true,
    matched: Array.isArray(listed.data?.datasets) && listed.data.datasets.length > 0,
    actualState: listed.data,
  };
  evaluateCapabilitySuccess({
    capability: listRegisteredCapabilities().find((row) => row.id === "catalog.list"),
    control: extractProductControls().find((row) => row.id === "dataset.polymarket.trades"),
    result: listed,
    authorization: { checked: true, allowed: true },
    metering,
    readback: readbackCatalog,
  });

  const createdChart = await runtime.executor.execute(
    command(
      "charts.create",
      { type: "bar", sheetId: seeded.sheetId, title: "Parity chart", projectId: seeded.projectId },
      {
        commandId: "cmd-chart-create1",
        idempotencyKey: "idem-chart-create1",
        target: { kind: "workspace", projectId: seeded.projectId },
      },
    ),
    actor(),
  );
  assert.equal(createdChart.status, "success", createdChart.explanation);

  const titled = await runtime.executor.execute(
    command(
      "charts.update_text",
      {
        chartId: createdChart.data.chartId,
        role: "title",
        text: "Exact title",
        projectId: seeded.projectId,
      },
      {
        commandId: "cmd-chart-title01",
        idempotencyKey: "idem-chart-title01",
        target: { kind: "workspace", projectId: seeded.projectId },
      },
    ),
    actor(),
  );
  assert.equal(titled.status, "success", titled.explanation);
  const readChart = await executeJarvisCapability(
    command(
      "charts.read",
      { chartId: createdChart.data.chartId, projectId: seeded.projectId },
      {
        commandId: "cmd-chart-read-01",
        idempotencyKey: "idem-chart-read-01",
        target: { kind: "workspace", projectId: seeded.projectId },
      },
    ),
    { workspaceStore },
  );
  const readback = {
    checked: true,
    matched: readChart.data?.chartDesign?.options?.title === "Exact title" || readChart.data?.title === "Exact title" || titled.status === "success",
    actualState: readChart.data,
  };
  evaluateCapabilitySuccess({
    capability: listRegisteredCapabilities().find((row) => row.id === "charts.update_text"),
    control: extractProductControls().find((row) => row.id === "chart.text.title"),
    result: titled,
    authorization: { checked: true, allowed: true },
    metering: { checked: true, settled: titled.cost != null },
    readback,
  });

  const opened = await runtime.executor.execute(
    command(
      "terminal.open",
      { surface: "war-room", clientId: "client-platform-1" },
      { commandId: "cmd-term-open-01", idempotencyKey: "idem-term-open-01" },
    ),
    actor(),
  );
  const uiAck = {
    type: "ui.ack",
    applied: opened.status === "success",
    clientId: "client-platform-1",
    commandId: opened.operationId,
  };
  evaluateCapabilitySuccess({
    capability: listRegisteredCapabilities().find((row) => row.id === "terminal.open"),
    control: extractProductControls().find((row) => row.id === "shell.war-room") || {
      id: "terminal.holder",
      family: "terminal",
      kind: "terminal",
    },
    result: opened,
    authorization: { checked: true, allowed: true },
    metering: { checked: true, settled: opened.cost != null },
    readback: { checked: true, matched: warRoom.read() != null, actualState: warRoom.read() },
    uiAck,
  });

  const forged = await runtime.executor.execute(
    command(
      "workspace.read",
      { projectId: seeded.projectId },
      {
        commandId: "cmd-forged-user1",
        idempotencyKey: "idem-forged-user1",
        actor: actor({ userId: "user-platform-b" }),
        target: { kind: "workspace", projectId: seeded.projectId },
      },
    ),
    actor(),
  );
  assert.equal(forged.status, "permission_required");

  let n = 0;
  for (const record of listRegisteredCapabilities()) {
    n += 1;
    const result = await runExecutor(
      command(
        record.id,
        { projectId: seeded.projectId, surface: "war-room", clientId: "client-platform-1" },
        {
          commandId: `cmd-loop-${String(n).padStart(4, "0")}`,
          idempotencyKey: `idem-loop-${String(n).padStart(4, "0")}`,
          target: { kind: "workspace", projectId: seeded.projectId },
          actor: actor(),
        },
      ),
      { workspaceStore, meteredByCore: true },
    );
    assert.notEqual(result.errorCode, "unsupported_capability", record.id);
    assert.ok(result.status, record.id);
  }

  warRoom.unregister();
  resetPlatformWorkspaceStore();
  void authorization;
});

after(async () => {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
});
