import { applyChartOptionPatch } from "../workspace/chartPatch.js";
import { applyPersistedWorkspaceMutationState } from "@/components/dashboardComposer/persistedWorkspaceMutation";
import { applySurfaceControl } from "../terminals/apply.js";
import { defaultStateForSurface } from "../terminals/defaults.js";
import { getTerminalHost } from "../terminals/viewStateStore.js";

const canvasHosts = new Map();

export function registerWorkspaceClientHost(host) {
  if (!host?.clientId || typeof host.read !== "function" || typeof host.applyChart !== "function") {
    throw new Error("Workspace client host needs clientId, read, and applyChart");
  }
  if (typeof host.applyWorkspaceMutation !== "function") {
    host.applyWorkspaceMutation = () => ({ ok: false, error: "workspace_apply_unavailable" });
  }
  if (typeof host.readWorkspace !== "function") {
    host.readWorkspace = () => host.read();
  }
  canvasHosts.set(host.clientId, host);
  return () => {
    if (canvasHosts.get(host.clientId) === host) canvasHosts.delete(host.clientId);
  };
}

export function getWorkspaceClientHost(clientId) {
  return canvasHosts.get(clientId) || null;
}

export function resetWorkspaceClientHosts() {
  canvasHosts.clear();
}

function mergeChartDesign(current, incoming, dirty, changedOptions, mappingChanged) {
  if (!dirty || !current || !incoming) return incoming;
  const patched = new Set(Array.isArray(changedOptions) ? changedOptions : []);
  const options = { ...(current.options || {}) };
  for (const key of patched) {
    if (incoming.options && Object.prototype.hasOwnProperty.call(incoming.options, key)) {
      options[key] = incoming.options[key];
    } else {
      delete options[key];
    }
  }
  return {
    ...current,
    ...incoming,
    mapping: mappingChanged ? incoming.mapping || {} : current.mapping || incoming.mapping || {},
    options,
  };
}

export async function applyBrowserIntent(intent, { clientId } = {}) {
  if (!intent || intent.clientId !== clientId) {
    return { applied: false, error: "stale_client", readback: null };
  }

  if (intent.kind === "chart.patch") {
    const host = getWorkspaceClientHost(clientId);
    if (!host) return { applied: false, error: "chart_editor_unavailable", readback: null };
    const targetId = intent.target?.chartId || intent.payload?.chartId || "";
    const current =
      (targetId && typeof host.readTarget === "function" ? host.readTarget(targetId) : null) || host.read() || {};
    if (
      intent.expectedRevision != null &&
      current.revision != null &&
      Number(current.revision) > Number(intent.expectedRevision)
    ) {
      return { applied: false, error: "stale_revision", readback: current };
    }
    const nextDesign = mergeChartDesign(
      current.chartDesign,
      intent.payload?.chartDesign,
      current.dirty,
      intent.payload?.changedOptions,
      intent.payload?.mappingChanged,
    );
    const applied = host.applyChart({
      chartId: targetId || current.chartId,
      chartDesign: nextDesign,
      expectedRevision: intent.expectedRevision,
    });
    const readback =
      (targetId && typeof host.readTarget === "function" ? host.readTarget(targetId) : null) || host.read();
    if (!applied?.ok) {
      return { applied: false, error: applied?.error || "chart_apply_failed", readback };
    }
    return {
      applied: true,
      readback: {
        chartId: readback.chartId,
        chartDesign: readback.chartDesign,
        revision: readback.revision,
        dirty: readback.dirty,
      },
    };
  }

  if (intent.kind === "chart.read") {
    const host = getWorkspaceClientHost(clientId);
    if (!host) return { applied: false, error: "chart_editor_unavailable", readback: null };
    return { applied: true, readback: host.read() };
  }

  if (intent.kind === "terminal.apply" || intent.kind === "terminal.open" || intent.kind === "terminal.read") {
    const surface = intent.surface || intent.target?.surface;
    const host = getTerminalHost(surface, clientId);
    if (!host) return { applied: false, error: "view_unavailable", readback: null };
    if (intent.kind === "terminal.read") {
      return { applied: true, readback: host.read() };
    }
    const current = host.read() || defaultStateForSurface(surface);
    const control = intent.kind === "terminal.open" ? "open" : intent.payload?.control;
    const applied = applySurfaceControl(surface, current, control, intent.payload?.args || {});
    if (!applied.ok) {
      return { applied: false, error: applied.explanation, readback: host.read() };
    }
    host.write(applied.state);
    return { applied: true, readback: host.read() };
  }

  if (intent.kind === "workspace.mutation") {
    const host = getWorkspaceClientHost(clientId);
    if (!host) return { applied: false, error: "workspace_editor_unavailable", readback: null };
    let applied = null;
    try {
      applied = await host.applyWorkspaceMutation({
        mutation: intent.payload,
        expectedRevision: intent.expectedRevision,
      });
    } catch (error) {
      return { applied: false, error: error?.message || "workspace_apply_failed", readback: null };
    }
    let snapshot = null;
    try {
      snapshot = host.readWorkspace?.() || host.read();
    } catch {
      snapshot = null;
    }
    if (!applied?.ok) {
      return { applied: false, error: applied?.error || "workspace_apply_failed", readback: snapshot };
    }
    return {
      applied: true,
      readback: applied.readback || snapshot,
    };
  }

  if (intent.kind === "chart.option" && intent.payload?.field) {
    const host = getWorkspaceClientHost(clientId);
    if (!host) return { applied: false, error: "chart_editor_unavailable", readback: null };
    const current = host.read();
    try {
      const patched = applyChartOptionPatch(current.chartDesign, [{ field: intent.payload.field, value: intent.payload.value }]);
      host.applyChart({ chartId: current.chartId, chartDesign: patched.design });
      return { applied: true, readback: host.read() };
    } catch (error) {
      return { applied: false, error: error.message, readback: host.read() };
    }
  }

  return { applied: false, error: "unknown_intent", readback: null };
}
