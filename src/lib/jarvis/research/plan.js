import { listCapabilityContracts } from "../core/capabilitySchemas.js";
import { getResearchPlaybook } from "../contract/researchKnowledge.js";

const CONTRACTS = () => listCapabilityContracts();

export function validateResearchPlan(plan, { registryIds } = {}) {
  const errors = [];
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) {
    return { ok: false, errors: ["Plan must be an object."] };
  }
  const steps = Array.isArray(plan.steps) ? plan.steps : [];
  if (!steps.length) errors.push("Plan needs at least one step.");
  if (steps.length > 24) errors.push("Plan exceeds the bounded step budget.");
  const known = new Set(registryIds || Object.keys(CONTRACTS()));
  const ids = new Set();
  for (const [index, step] of steps.entries()) {
    const id = String(step?.id || `step-${index + 1}`);
    if (ids.has(id)) errors.push(`Duplicate step id ${id}.`);
    ids.add(id);
    const capabilityId = String(step?.capabilityId || "");
    if (!known.has(capabilityId)) errors.push(`Step ${id} uses unknown capability ${capabilityId || "(missing)"}.`);
    if (step?.args != null && (typeof step.args !== "object" || Array.isArray(step.args))) {
      errors.push(`Step ${id} args must be a typed object.`);
    }
    const dependsOn = Array.isArray(step?.dependsOn) ? step.dependsOn : [];
    for (const dep of dependsOn) {
      if (!steps.some((row, rowIndex) => String(row?.id || `step-${rowIndex + 1}`) === String(dep))) {
        errors.push(`Step ${id} depends on missing step ${dep}.`);
      }
    }
  }
  if (plan.playbookId && !getResearchPlaybook(plan.playbookId)) {
    errors.push(`Unknown playbook ${plan.playbookId}.`);
  }
  return { ok: errors.length === 0, errors, stepCount: steps.length };
}

export function validatePlannerToolPlan(calls = []) {
  const steps = (Array.isArray(calls) ? calls : []).map((call, index) => ({
    id: String(call?.id || `step-${index + 1}`),
    capabilityId: String(call?.capabilityId || ""),
    args: call?.args,
    dependsOn: Array.isArray(call?.dependsOn) ? call.dependsOn : [],
  }));
  if (!steps.length) return { ok: true, errors: [], stepCount: 0 };
  return validateResearchPlan({ steps });
}

export function independentReadBatches(steps = [], { maxParallel = 3 } = {}) {
  const remaining = [...steps];
  const done = new Set();
  const batches = [];
  while (remaining.length) {
    const ready = remaining.filter((step) => (step.dependsOn || []).every((id) => done.has(id)));
    if (!ready.length) break;
    const reads = ready.filter((step) => step.sideEffect === "read" || step.sideEffect === "none");
    const batch = (reads.length ? reads : ready.slice(0, 1)).slice(0, maxParallel);
    batches.push(batch);
    for (const step of batch) {
      done.add(step.id);
      const index = remaining.indexOf(step);
      if (index >= 0) remaining.splice(index, 1);
    }
  }
  return batches;
}
