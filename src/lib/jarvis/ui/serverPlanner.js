import { createFixturePlannerPort } from "./fixtureTransport.js";
import { isJarvisFixtureTransport } from "./flag.js";

const globalStore = globalThis;

function port() {
  if (!globalStore.__lycheeJarvisFixturePort) {
    globalStore.__lycheeJarvisFixturePort = createFixturePlannerPort();
  }
  return globalStore.__lycheeJarvisFixturePort;
}

/**
 * UI adapter onto the backend planner contract.
 * Until workstream 1 publishes a live planner, this replays contract fixtures.
 * It is not a second planner.
 */
export async function submitUiTurn(turn) {
  if (!isJarvisFixtureTransport()) {
    return {
      error: "Live planner is not attached to this UI adapter yet.",
      status: 503,
    };
  }
  return port().submitTurn(turn);
}

export async function resolveUiApproval(input) {
  if (!isJarvisFixtureTransport()) {
    return { error: "Live planner is not attached.", status: 503 };
  }
  return port().resolveApproval(input);
}

export async function cancelUiRun(runId) {
  if (!isJarvisFixtureTransport()) {
    return { error: "Live planner is not attached.", status: 503 };
  }
  return port().cancelRun(runId);
}
