"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { WORKSPACE_PROJECT_PARAM, dashboardUrlForProject } from "@/components/projects/workspaceProjectContext";
import { useJarvis } from "@/components/jarvis/JarvisContext";
import { jarvisClientId, markJarvisAction } from "@/lib/jarvis/ui/clientContext";
import { Button } from "@/components/ui/button";

function hasExplicitDestination(searchParams) {
  return Boolean(
    searchParams.get(WORKSPACE_PROJECT_PARAM) ||
      searchParams.get("terminal") ||
      searchParams.get("surface") ||
      searchParams.get("share") ||
      searchParams.get("demo") ||
      searchParams.get("runYourselfFork"),
  );
}

export function PulseLandingGate({ children }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const jarvis = useJarvis();
  const [ready, setReady] = useState(hasExplicitDestination(searchParams));
  const [session, setSession] = useState(null);
  const [status, setStatus] = useState(null);
  const [savedProject, setSavedProject] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const query = searchParams.toString();
        const res = await fetch(`/api/jarvis/pulse/landing${query ? `?${query}` : ""}`, { credentials: "include" });
        if (!res.ok) {
          if (!cancelled) setReady(true);
          return;
        }
        const landing = await res.json();
        if (cancelled) return;
        if (landing.destination === "projects") {
          router.replace("/dashboard/projects");
          return;
        }
        if (landing.mode === "deep_link" || landing.destination === "dashboard") {
          setReady(true);
          return;
        }
        if (landing.destination === "pulse" && landing.projectId) {
          if (typeof jarvis?.openPanel === "function") jarvis.openPanel();
          else if (typeof jarvis?.open === "function") jarvis.open();
          else window.dispatchEvent(new Event("lychee-jarvis-open"));
          setSession(landing);
          if (searchParams.get(WORKSPACE_PROJECT_PARAM) !== landing.projectId) {
            router.replace(dashboardUrlForProject(landing.projectId));
          } else {
            setReady(true);
          }
          return;
        }
        setReady(true);
      } catch {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [jarvis, router, searchParams]);

  useEffect(() => {
    if (!session?.projectId) return undefined;
    if (searchParams.get(WORKSPACE_PROJECT_PARAM) !== session.projectId) return undefined;
    setReady(true);
    let cancelled = false;
    const started = Date.now();
    (async () => {
      const clientId = jarvisClientId();
      markJarvisAction(120000);
      const canvasDeadline = Date.now() + 60000;
      while (
        !cancelled &&
        Date.now() < canvasDeadline &&
        document.documentElement.dataset.workspaceCanvasReady !== "1"
      ) {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      void fetch("/api/jarvis/pulse/briefing", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: session.projectId,
          generation: session.generation,
          markInteractive: !session.resume,
          clientId,
        }),
      }).then(async (res) => {
        if (!cancelled && res.ok) setStatus(await res.json());
      });
      while (!cancelled && Date.now() - started < 600000) {
        const res = await fetch("/api/jarvis/pulse/status", { credentials: "include" });
        if (res.ok) {
          const json = await res.json();
          if (!cancelled) setStatus(json.briefing || json);
          const state = json.briefing?.status || json.status;
          if (state === "complete" || state === "empty" || state === "partial" || state === "failed") {
            if (state !== "failed") {
              void fetch("/api/jarvis/pulse/status", {
                method: "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ viewed: true }),
              });
              window.dispatchEvent(new Event("lychee:pulse-presented"));
            }
            markJarvisAction(30000);
            for (let attempt = 0; attempt < 8 && !cancelled; attempt += 1) {
              window.dispatchEvent(new Event("lychee:pulse-presented"));
              await new Promise((resolve) => setTimeout(resolve, 1500));
            }
            break;
          }
        }
        markJarvisAction(20000);
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [searchParams, session]);

  async function saveAsProject() {
    const res = await fetch("/api/jarvis/pulse/save-as-project", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectId: session?.projectId, name: "Pulse research" }),
    });
    if (!res.ok) return;
    const json = await res.json();
    if (json.projectId) setSavedProject(json.projectId);
  }

  if (!ready) {
    return (
      <div className="flex min-h-svh w-full flex-col items-center justify-center gap-3 bg-background px-6 text-foreground">
        <p className="text-lg font-medium">Hello. Jarvis is checking what has happened.</p>
        <p className="text-sm text-muted-foreground">Opening a native research canvas.</p>
      </div>
    );
  }

  const briefing = status?.briefing && typeof status.briefing === "object" ? status.briefing : status;
  const showBanner = Boolean(session?.projectId && searchParams.get(WORKSPACE_PROJECT_PARAM) === session.projectId);
  const briefingDone = briefing?.status === "complete" || briefing?.status === "partial" || briefing?.status === "empty";
  const briefingWindow = briefing?.window?.label || session?.window?.label || "";
  const bannerTitle = briefingDone
    ? (briefing?.greeting || "Briefing is on the canvas.")
    : (session?.greeting || "Checking what changed.");
  const bannerDetail = briefingDone
    ? (briefingWindow || "Briefing is on the canvas.")
    : (briefingWindow || "Checking supported markets.");
  return (
    <div className="flex h-svh w-full flex-col overflow-hidden" data-pulse-chrome={showBanner ? "1" : undefined}>
      <style>{`[data-pulse-chrome] .pulse-header-spacer{display:none}`}</style>
      {showBanner ? <div className="h-14 shrink-0" aria-hidden /> : null}
      {showBanner ? (
        <div className="border-b border-border bg-card px-4 py-2 text-sm text-foreground">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate font-medium">{bannerTitle}</div>
              <div className="truncate text-muted-foreground">
                {bannerDetail}
                {session.window?.bounded ? " Bounded lookback is labeled on the canvas." : ""}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => router.push("/dashboard/projects")}>
                Projects
              </Button>
              <Button size="sm" variant="outline" onClick={() => void saveAsProject()}>
                Save as project
              </Button>
              {savedProject ? (
                <Button size="sm" onClick={() => router.push(dashboardUrlForProject(savedProject))}>
                  Open saved project
                </Button>
              ) : null}
            </div>
          </div>
          {briefing?.status === "empty" ? (
            <p className="mx-auto mt-1 max-w-6xl text-muted-foreground">No relevant changes in this window.</p>
          ) : null}
          {status?.askPersonalize || briefing?.askPersonalize ? (
            <p className="mx-auto mt-1 max-w-6xl text-muted-foreground">
              Want to personalize this briefing? Tell Jarvis something like “Only NYC weather on Polymarket” or “Take me straight to my projects”.
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
    </div>
  );
}
