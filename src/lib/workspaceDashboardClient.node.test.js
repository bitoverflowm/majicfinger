import assert from "node:assert/strict";

const SAVE_REQUEST_MAX_BYTES = 4_000_000;

const calls = [];
globalThis.fetch = async (url, init = {}) => {
  calls.push({ url: String(url), method: init.method || "GET", body: init.body, headers: init.headers });
  return {
    ok: false,
    status: 413,
    json: async () => ({ success: false, message: "Content Too Large" }),
  };
};

const { patchWorkspaceDashboard, createWorkspaceDashboard } = await import("./workspaceDashboardClient.js");

function utf8Bytes(value) {
  return Buffer.byteLength(JSON.stringify(value), "utf8");
}

function oversizedPayload() {
  // One large unicode field: char-length stays under 4e6 while UTF-8 exceeds it.
  const unit = "é"; // 2 UTF-8 bytes
  const need = Math.ceil(SAVE_REQUEST_MAX_BYTES / 2) + 8_000;
  return {
    meta: { name: "Disposable Fed comparison" },
    blocks: {
      welcome: [{ id: "pad", type: "text", text: unit.repeat(need) }],
    },
  };
}

{
  const huge = oversizedPayload();
  const bytes = utf8Bytes(huge);
  assert.ok(bytes >= SAVE_REQUEST_MAX_BYTES, `fixture utf8 ${bytes}`);
  assert.ok(JSON.stringify(huge).length < bytes, "char length understates UTF-8");
  calls.length = 0;
  const refused = await patchWorkspaceDashboard("dash1", huge);
  assert.equal(refused.ok, false);
  assert.equal(refused.status, 413);
  assert.equal(refused.tooLarge, true);
  assert.ok(refused.bytes >= SAVE_REQUEST_MAX_BYTES, `bytes ${refused.bytes}`);
  assert.equal(calls.length, 0, "must not fetch when local body is already too large");
}

{
  // Server 413 must surface status/tooLarge — never look like a soft failure that retries blindly.
  const small = { meta: { name: "Disposable Fed comparison" }, blocks: { welcome: [] } };
  calls.length = 0;
  const failed = await patchWorkspaceDashboard("dash1", small);
  assert.equal(calls.length, 1);
  assert.equal(failed.ok, false);
  assert.equal(failed.status, 413);
  assert.equal(failed.tooLarge, true);
  assert.match(String(failed.message || ""), /large|413|Content/i);
}

{
  const refused = await createWorkspaceDashboard(oversizedPayload());
  assert.equal(refused.ok, false);
  assert.equal(refused.tooLarge, true);
  assert.equal(refused.status, 413);
}

{
  calls.length = 0;
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || "GET", body: init.body, headers: init.headers });
    return {
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { _id: "dash1", document_revision: 4 } }),
    };
  };
  const saved = await patchWorkspaceDashboard("dash1", { meta: { name: "Kept" } }, { expectedRevision: 3 });
  assert.equal(saved.ok, true);
  assert.equal(calls.length, 1);
  const sent = JSON.parse(calls[0].body);
  assert.equal(sent.expected_revision, 3);
  assert.equal(saved.data.document_revision, 4);
}

{
  calls.length = 0;
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || "GET", body: init.body, headers: init.headers });
    return {
      ok: false,
      status: 409,
      json: async () => ({ success: false, message: "Workspace revision conflict", data: { document_revision: 5 } }),
    };
  };
  const stale = await patchWorkspaceDashboard("dash1", { meta: { name: "Stale" } }, { expectedRevision: 3 });
  assert.equal(stale.ok, false);
  assert.equal(stale.status, 409);
  assert.equal(stale.conflict, true);
  assert.equal(stale.documentRevision, 5);
}

console.log("workspaceDashboardClient tests passed");
