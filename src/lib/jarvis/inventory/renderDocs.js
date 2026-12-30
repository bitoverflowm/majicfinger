function mdEscape(value) {
  return String(value ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
}

export function renderCapabilityMarkdown(inventory) {
  const lines = [];
  lines.push("# Jarvis capability inventory");
  lines.push("");
  lines.push("Generated from product schemas and the Jarvis capability registry. Do not edit by hand.");
  lines.push("");
  lines.push(`Generator: \`${inventory.generatedFrom}\``);
  lines.push("");
  lines.push(inventory.honesty);
  lines.push("");
  lines.push("Regenerate with `npm run jarvis:inventory`. CI runs `npm run jarvis:parity-gate`, which regenerates this file and fails if it is stale or if parity checks fail.");
  lines.push("");
  lines.push("## Counts");
  lines.push("");
  lines.push("| Metric | Count |");
  lines.push("|---|---|");
  for (const [key, value] of Object.entries(inventory.counts)) {
    lines.push(`| ${key} | ${value} |`);
  }
  lines.push("");
  lines.push("## Authoritative sources");
  lines.push("");
  for (const source of inventory.sources) {
    lines.push(`- \`${source}\``);
  }
  lines.push("");
  lines.push("## Product controls");
  lines.push("");
  lines.push("| ID | Family | Product | Jarvis | Binding | Source |");
  lines.push("|---|---|---|---|---|---|");
  for (const item of inventory.items.filter((row) => row.kind !== "registered_capability" && row.kind !== "planned_family_operation")) {
    const binding = item.binding?.capabilityId || "none";
    const product =
      item.productStatus === "unavailable" || item.productStatus === "permission_gated"
        ? `${item.productStatus}: ${item.unavailableReason || "explicit"}`
        : item.productStatus;
    lines.push(
      `| \`${mdEscape(item.id)}\` | ${mdEscape(item.family)} | ${mdEscape(product)} | ${mdEscape(item.jarvisStatus)} | ${mdEscape(binding)} | \`${mdEscape(item.source)}\` |`,
    );
  }
  lines.push("");
  lines.push("## Registered Jarvis capabilities");
  lines.push("");
  lines.push("| ID | Availability | Executor | Scopes | Metering | Bindings |");
  lines.push("|---|---|---|---|---|---|");
  for (const item of inventory.items.filter((row) => row.kind === "registered_capability")) {
    lines.push(
      `| \`${mdEscape(item.id)}\` | ${mdEscape(item.availability)} | ${mdEscape(item.executor || "none")} | ${mdEscape((item.scopes || []).join(", "))} | ${mdEscape(item.metering ? `${item.metering.usageCategory}/${item.metering.quote}` : "missing")} | ${(item.productBindings || []).length} |`,
    );
  }
  lines.push("");
  lines.push("## Planned family operations");
  lines.push("");
  lines.push("These IDs come from `src/lib/jarvis/contract/families.js`. They are not implemented.");
  lines.push("");
  for (const item of inventory.items.filter((row) => row.kind === "planned_family_operation")) {
    lines.push(`- \`${item.id}\` — ${item.jarvisStatus}`);
  }
  lines.push("");
  lines.push("## Unavailable and permission-gated product features");
  lines.push("");
  const gated = inventory.items.filter(
    (row) => row.productStatus === "unavailable" || row.productStatus === "permission_gated",
  );
  if (!gated.length) {
    lines.push("None recorded from current catalogs.");
  } else {
    for (const item of gated) {
      lines.push(`- \`${item.id}\` — ${item.productStatus}: ${item.unavailableReason}`);
    }
  }
  lines.push("");
  return `${lines.join("\n")}\n`;
}

export function renderCapabilityJson(inventory) {
  return `${JSON.stringify(inventory, null, 2)}\n`;
}
