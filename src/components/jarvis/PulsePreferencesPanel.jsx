"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

export function PulsePreferencesPanel() {
  const [summary, setSummary] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const res = await fetch("/api/jarvis/pulse/preferences", { credentials: "include" });
    if (!res.ok) return;
    const json = await res.json();
    setSummary(json.summary || "");
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function save(preferences) {
    setBusy(true);
    try {
      const res = await fetch("/api/jarvis/pulse/preferences", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preferences }),
      });
      if (res.ok) {
        const json = await res.json();
        setSummary(json.summary || "");
      }
    } finally {
      setBusy(false);
    }
  }

  if (!summary) return null;
  return (
    <div className="mb-4 rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground">
      <div className="font-medium">Jarvis Pulse</div>
      <p className="mt-1 text-muted-foreground">{summary}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={busy} onClick={() => save({ enabled: true, defaultLanding: "pulse" })}>
          Enable Pulse landing
        </Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => save({ enabled: false, defaultLanding: "projects" })}>
          Open Projects by default
        </Button>
      </div>
    </div>
  );
}
