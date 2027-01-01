import test from "node:test";
import assert from "node:assert/strict";
import { createMemoryWorkspaceStore } from "./store.js";
import { authorizeCapability } from "../core/authorize.js";
import { fixtureActor, run } from "./testHelpers.js";

test("owner entitlement does not open another user's workspace", async () => {
  const store = createMemoryWorkspaceStore();
  const owner = fixtureActor({ userId: "owner-user", isOwner: true, authorizedProjectIds: [] });
  const other = fixtureActor({ userId: "other-user", isOwner: false, authorizedProjectIds: ["proj-other"] });
  const created = await run(store, "workspace.create", { name: "Private", projectId: "proj-other" }, { actor: other, projectId: "proj-other" });
  assert.equal(created.status, "success", created.explanation);
  const denied = await run(store, "workspace.read", { projectId: "proj-other" }, { actor: owner, projectId: "proj-other" });
  assert.equal(denied.status, "permission_required");
  const auth = authorizeCapability({
    actor: owner,
    capability: { scopes: ["workspace.read"] },
    command: { target: { projectId: "proj-other" } },
    flagEnabled: true,
  });
  assert.equal(auth.ok, false);
  assert.equal(auth.errorCode, "PROJECT_DENIED");
});
