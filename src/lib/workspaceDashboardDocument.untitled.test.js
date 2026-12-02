import assert from "node:assert/strict";
import { isUntitledDashboardName } from "./workspaceDashboardDocument.js";

assert.equal(isUntitledDashboardName(""), true);
assert.equal(isUntitledDashboardName("Untitled"), true);
assert.equal(isUntitledDashboardName("untitled"), true);
assert.equal(isUntitledDashboardName("Untitled 1"), true);
assert.equal(isUntitledDashboardName("Untitled 12"), true);
assert.equal(isUntitledDashboardName("Untitled dashboard"), true);
assert.equal(isUntitledDashboardName("  Untitled  "), true);
assert.equal(isUntitledDashboardName("Fed hike vs Market"), false);
assert.equal(isUntitledDashboardName("My project"), false);
assert.equal(isUntitledDashboardName("Untitled project"), false);

console.log("isUntitledDashboardName ok");
