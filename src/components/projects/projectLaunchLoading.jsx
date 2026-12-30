"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { flushSync } from "react-dom";
import { usePathname } from "next/navigation";
import { Check } from "lucide-react";
import { SpectrumLoadingState } from "@/components/ui/spectrum-loading-state";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const DEFAULT_STEPS = [
  "Preparing your dashboard",
  "Loading data tools",
  "Loading charting",
  "Opening your dashboard",
];

let current = null;
let sequence = 0;
const listeners = new Set();

function publish(next) {
  current = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getSnapshot = () => current;
const getServerSnapshot = () => null;

function update(token, fields) {
  if (current?.token !== token) return;
  publish({ ...current, ...fields });
}

function afterPaint() {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      resolve();
    };
    // Hidden tabs may pause animation frames; never leave creation waiting on them.
    const timer = window.setTimeout(finish, 100);
    window.requestAnimationFrame(() => window.setTimeout(finish, 0));
  });
}

function targetOf(href) {
  const url = new URL(href, window.location.origin);
  return { path: url.pathname, projectId: url.searchParams.get("workspace") || "" };
}

async function execute(token) {
  const launch = current;
  if (!launch || launch.token !== token) return;
  try {
    await afterPaint();
    if (current?.token !== token) return;

    let href = current.href;
    if (!href) {
      update(token, { phase: "creating" });
      const result = await current.prepare();
      if (current?.token !== token) return;
      if (!result?.ok || !result.href) {
        const error = new Error(result?.message || "Could not create the project.");
        error.status = result?.status;
        throw error;
      }
      href = result.href;
      update(token, { href, target: targetOf(href) });
    }
    update(token, { phase: "navigating" });
    current.navigate(href, { retry: launch.retrying });
  } catch (error) {
    if (current?.token !== token) return;
    const message =
      error instanceof TypeError && /fetch|network|load failed/i.test(error.message)
        ? "Could not connect to the server. Check your connection and try again."
        : error?.message || "Could not create the project.";
    update(token, { phase: "error", error: message, status: error?.status, retrying: false });
    current.onFailure?.({ message, status: error?.status });
  }
}

/**
 * Show the loading screen before starting any creation or navigation work.
 * One launch at a time, shared by every creation entry point.
 */
export function startProjectLaunch({ id = "dashboard", steps = DEFAULT_STEPS, palette = "lychee", prepare, navigate, onFailure }) {
  if (current) return false;
  const token = ++sequence;
  const next = {
    token,
    id,
    steps,
    palette,
    prepare,
    navigate,
    onFailure,
    phase: "creating",
    href: "",
    target: null,
    error: "",
    source: window.location.pathname + window.location.search,
    returnPath: window.location.pathname + window.location.search,
    previousFocus: document.activeElement,
    readyParts: {},
  };
  flushSync(() => publish(next));
  void execute(token);
  return true;
}

export function clearProjectLaunch() {
  if (current) publish(null);
}

function matches(projectId, path) {
  if (!current || current.phase !== "navigating" || !current.target) return false;
  if (path && current.target.path !== path) return false;
  if (current.target.projectId) return String(projectId || "") === current.target.projectId;
  return window.location.pathname === current.target.path;
}

/** Report that one part of the destination has rendered. */
export function markProjectLaunchReady({ projectId = "", path = "", part = "main", required = ["main"] } = {}) {
  if (!matches(projectId, path)) return;
  const readyParts = { ...current.readyParts, [part]: true };
  if (required.every((name) => readyParts[name])) {
    clearProjectLaunch();
  } else {
    publish({ ...current, readyParts });
  }
}

export function failProjectLaunch({ projectId = "", message = "Could not load the dashboard." } = {}) {
  if (!matches(projectId, "/dashboard")) return;
  update(current.token, { phase: "error", error: message });
}

export function useProjectLaunchReady({ ready, projectId = "", path = "", part = "main", requiredKey = "main" }) {
  const launch = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const token = launch?.token;
  const phase = launch?.phase;

  useEffect(() => {
    if (!ready || !token || phase !== "navigating") return undefined;
    let second = 0;
    let timer = 0;
    const finish = () => {
      if (current?.token !== token) return;
      markProjectLaunchReady({ projectId, path, part, required: requiredKey.split(",") });
    };
    const first = window.requestAnimationFrame(() => {
      second = window.requestAnimationFrame(finish);
    });
    // Background tabs pause animation frames.
    timer = window.setTimeout(finish, 500);
    return () => {
      window.cancelAnimationFrame(first);
      window.cancelAnimationFrame(second);
      window.clearTimeout(timer);
    };
  }, [ready, projectId, path, part, requiredKey, token, phase]);
}

function ProjectLaunchScreen({ launch }) {
  const routerPath = usePathname();
  const [step, setStep] = useState(0);
  const [slow, setSlow] = useState(false);
  const overlayRef = useRef(null);
  const failed = launch.phase === "error";

  useEffect(() => {
    const interval = window.setInterval(() => {
      // Keep the first message while the project itself is being created.
      if (current?.phase === "creating") return;
      setStep((prev) => Math.min(launch.steps.length - 1, Math.max(1, prev) + 1));
    }, 1000);
    const slowTimer = window.setTimeout(() => setSlow(true), 20000);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(slowTimer);
    };
  }, [launch.token, launch.steps.length]);

  // The first destination status appears as soon as navigation begins.
  const activeStep = launch.phase === "creating" ? 0 : Math.max(1, step);

  useEffect(() => {
    const overlay = overlayRef.current;
    if (!overlay) return undefined;
    const changed = new Map();
    const isolate = () => {
      for (const child of Array.from(document.body.children)) {
        if (child === overlay || child.contains(overlay)) continue;
        if (child.tagName === "SCRIPT" || child.tagName === "STYLE" || child.hasAttribute("data-sonner-toaster")) continue;
        if (child.querySelector?.("[data-sonner-toaster]")) continue;
        if (!changed.has(child)) {
          changed.set(child, child.hasAttribute("inert"));
          child.setAttribute("inert", "");
        }
      }
    };
    isolate();
    const observer = new MutationObserver(isolate);
    observer.observe(document.body, { childList: true });
    overlay.focus({ preventScroll: true });
    return () => {
      observer.disconnect();
      changed.forEach((wasInert, child) => {
        if (!wasInert) child.removeAttribute("inert");
      });
    };
  }, []);

  useEffect(() => {
    const onPopState = () => clearProjectLaunch();
    const onPageShow = (event) => {
      if (event.persisted) clearProjectLaunch();
    };
    window.addEventListener("popstate", onPopState);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);

  useEffect(() => {
    if (!current?.target) return;
    if (routerPath === "/login") {
      clearProjectLaunch();
      return;
    }
    // The destination redirected elsewhere, for example to Projects when a project was deleted.
    const sourcePath = new URL(current.source, window.location.origin).pathname;
    if (routerPath && routerPath !== current.target.path && routerPath !== sourcePath) {
      clearProjectLaunch();
    }
  }, [routerPath, launch.href]);

  const goBack = () => {
    const launchNow = current;
    if (!launchNow) return;
    const here = window.location.pathname + window.location.search;
    clearProjectLaunch();
    if (here !== launchNow.returnPath) {
      window.location.assign(launchNow.returnPath);
    } else {
      window.requestAnimationFrame(() => {
        if (launchNow.previousFocus instanceof HTMLElement && launchNow.previousFocus.isConnected) {
          launchNow.previousFocus.focus({ preventScroll: true });
        }
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }
  };

  const retry = () => {
    if (!current || current.phase === "creating") return;
    if (current.retrying && current.phase !== "error") return;
    const token = current.token;
    flushSync(() => update(token, { phase: current.href ? "navigating" : "creating", error: "", retrying: true, readyParts: {} }));
    void execute(token);
  };

  // A creation request that is still running must keep its lock, or a second click could create a duplicate.
  const canLeave = failed || (slow && launch.phase === "navigating");

  return createPortal(
    <div
      ref={overlayRef}
      data-project-launch={launch.id}
      data-project-launch-state={launch.phase}
      role="dialog"
      aria-modal="true"
      aria-label={failed ? "Could not open project" : "Preparing project"}
      aria-busy={!failed}
      tabIndex={-1}
      className="pointer-events-auto fixed inset-0 z-[1000] flex items-center justify-center bg-background px-6 text-foreground outline-none"
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Tab") {
          const buttons = Array.from(overlayRef.current?.querySelectorAll("button:not([disabled])") || []);
          if (!buttons.length) {
            event.preventDefault();
            return;
          }
          const index = buttons.indexOf(document.activeElement);
          event.preventDefault();
          const next = event.shiftKey ? (index <= 0 ? buttons.length - 1 : index - 1) : (index + 1) % buttons.length;
          buttons[next].focus();
        }
      }}
    >
      <div className="flex w-full max-w-xs flex-col items-start gap-5">
        {failed ? (
          <div role="alert" className="flex flex-col gap-2">
            <p className="text-[15px] font-medium">Could not open your project</p>
            <p className="text-[13px] text-muted-foreground">{launch.error}</p>
          </div>
        ) : (
          <>
            <SpectrumLoadingState label={launch.steps[activeStep]} palette={launch.palette} />
            <ol className="flex w-full flex-col gap-2 border-l border-border/70 pl-4 text-[12px]" aria-label="Loading progress">
              {launch.steps.map((label, index) => (
                <li
                  key={label}
                  aria-current={index === activeStep ? "step" : undefined}
                  className={cn(
                    "flex items-center gap-2",
                    index === activeStep ? "font-medium text-foreground" : "text-muted-foreground",
                    index > activeStep && "opacity-60",
                  )}
                >
                  <span className="flex size-3.5 shrink-0 items-center justify-center" aria-hidden>
                    {index < activeStep ? <Check className="size-3.5" /> : <span className={cn("size-1.5 rounded-full", index === activeStep ? "bg-foreground" : "bg-muted-foreground/50")} />}
                  </span>
                  {label}
                </li>
              ))}
            </ol>
            {slow ? <p className="text-[12px] text-muted-foreground">This is taking longer than usual. Your project is still loading.</p> : null}
          </>
        )}
        {canLeave ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={goBack}>
              {new URL(launch.returnPath, window.location.origin).pathname === "/dashboard/projects" ? "Back to Projects" : "Go back"}
            </Button>
            {launch.status !== 402 ? (
              <Button size="sm" onClick={retry}>
                Try again
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

export function ProjectLaunchOverlay() {
  const launch = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || !launch) return null;
  return <ProjectLaunchScreen key={launch.token} launch={launch} />;
}
