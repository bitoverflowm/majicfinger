"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { toast } from "sonner";

import { ErrorBoundary } from "@/components/ui/error-boundary";
import { useMyStateV2 } from "@/context/stateContextV2";
import { retryImport } from "@/lib/retryImport";
import { LandingDemoMembersOnlyPortal } from "@/components/dashboardComposer/landingDemoMembersOnly";

const DashboardShareDialog = dynamic(() =>
  retryImport(() => import("@/components/dashboardComposer/DashboardShareDialog")).then((m) => m.DashboardShareDialog),
);

function ShareFailed() {
  useEffect(() => {
    toast.error("Sharing couldn't open. Reload the page and try again.");
  }, []);
  return null;
}

const DashboardShareDialogContext = createContext(null);

export function useDashboardShareDialog() {
  return useContext(DashboardShareDialogContext);
}

/**
 * Owns the dashboard publish/share dialog so the dock Export control and legacy
 * entry points share one mount (no duplicate Share in the header pill).
 */
export function DashboardShareDialogHost({ children }) {
  const landingDemo = !!useMyStateV2()?.landingDemo;
  const [shareOpen, setShareOpen] = useState(false);
  const [shareMounted, setShareMounted] = useState(false);
  const [shareTries, setShareTries] = useState(0);
  const [membersOnly, setMembersOnly] = useState("");

  const openDashboardShare = useCallback(() => {
    if (landingDemo) {
      setMembersOnly("Sharing dashboards");
      return;
    }
    setShareMounted(true);
    setShareTries((count) => count + 1);
    setShareOpen(true);
  }, [landingDemo]);

  const onPreviewLocked = landingDemo ? () => setMembersOnly("Dashboard preview") : undefined;

  return (
    <DashboardShareDialogContext.Provider value={{ openDashboardShare }}>
      {children}
      {shareMounted ? (
        <ErrorBoundary name="DashboardShareDialog" resetKey={shareTries} fallback={ShareFailed}>
          <DashboardShareDialog open={shareOpen} onOpenChange={setShareOpen} onPreviewLocked={onPreviewLocked} />
        </ErrorBoundary>
      ) : null}
      <LandingDemoMembersOnlyPortal open={!!membersOnly} feature={membersOnly} onClose={() => setMembersOnly("")} />
    </DashboardShareDialogContext.Provider>
  );
}