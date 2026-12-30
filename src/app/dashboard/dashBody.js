import { useEffect, useState, useCallback, useRef, useLayoutEffect } from "react";
import dynamic from "next/dynamic";

import { useMyStateV2  } from '@/context/stateContextV2'
import { useWorkspaceProject } from "@/components/projects/workspaceProjectContext";
import { requestSavedContent, useFreshDashboard } from "@/lib/freshDashboard";

import { CONNECT_WORKSPACE } from "@/lib/connectHomeWorkspace";

import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button"
import { toast } from "sonner"

import { Separator } from "@/components/ui/separator";
import { loadWorkspaceStartTabs } from "@/lib/workspaceStartTabs";
import { clearGuestDemoDashboardStorage } from "@/lib/workspaceProjectScope";
import { forgetOwnerSheetRecords } from "@/components/dashboardComposer/sheetRecordCache";

import { WorkspaceComposerDockProvider } from "@/components/dashboardComposer/workspaceComposerDock";
import { WorkspaceCanvas } from "@/components/dashboardComposer/workspaceCanvas";
import { WorkspaceTabsLayer } from "@/components/dashboardComposer/blankDashboardEmpty";
import { hideLandingExploreTabChrome } from "@/components/dashboardComposer/workspaceStartTabBar";
import { IntegrationConnectLandingDemo } from "@/components/dashboardComposer/integrationConnectDialog";
import { LandingExploreConnectBack } from "@/components/dashboardComposer/landingExploreConnectBack";
import FigmaNavChrome from "./components/figmaNavChrome";
import { cn } from "@/lib/utils";
import { PROJECT_THUMBNAIL_BLOCKED, PROJECT_THUMBNAIL_ROOT } from "@/lib/projectThumbnail";
import { ProjectThumbnailKeeper } from "@/components/projects/projectThumbnailKeeper";
import { TerminalPlacementHost } from "@/components/terminals/terminalPlacement";
import { useRegisterTerminalHost } from "@/lib/jarvis/terminals/useRegisterTerminalHost";

import { debounce } from "@/lib/debounce";
import { isReservedUserHandle, reservedUserHandleMessage } from "@/lib/reservedUserHandles";
import { userHasDashboardAccess } from "@/lib/membershipAccess";
import {
  userRunYourselfInteractiveUnlocked,
} from "@/lib/runYourself/hasPaidAccess";
import { consumeRunYourselfInteractiveSession } from "@/lib/runYourself/consumeInteractiveSession";
import { OPEN_BILLING_EVENT } from "@/lib/scrollToPricing";
import { isLandingExploreSurface } from "@/lib/landingDemoExplore";

// The homepage demo renders DashBody but none of these views up front. They carry AG Grid, xlsx,
// BlockNote, moment-timezone and the candlestick charts, so they must stay out of DashBody's chunk.
const Nav = dynamic(() => import("./components/nav"));
const DataSheetWithIntegration = dynamic(() => import("@/components/dataView/dataSheetWithIntegration"));
const IntegrationsView = dynamic(() => import("@/components/integrationsView"));
const ConnectHomeShell = dynamic(() => import("@/components/connectData/ConnectHomeShell"));
const AiView = dynamic(() => import("@/components/aiView"));
const ScraperView = dynamic(() => import("@/components/scraperView"));
const ComingSoon = dynamic(() => import("./components/comingSoon"));
const EasyLychee = dynamic(() => import("@/components/easyLychee"));
const ProfilePictureUploader = dynamic(() =>
  import("@/components/profile/ProfilePictureUploader").then((m) => m.ProfilePictureUploader),
);
const BillingView = dynamic(() => import("@/components/billing/BillingView"));
const MembershipGate = dynamic(() => import("./membershipGate").then((m) => m.MembershipGate));

/** Starts downloading the signed-in views so the dashboard never waits on them after `/api/user`. */
export function preloadDashboardViews({ fresh = false } = {}) {
  void import("./components/nav");
  const preloadRest = () => {
    void import("@/components/connectData/ConnectHomeShell");
    void import("@/components/dataView/dataSheetWithIntegration");
    void import("./membershipGate");
  };
  if (fresh) {
    // Let the empty dashboard render before downloading views it does not show yet.
    window.setTimeout(preloadRest, 1500);
    return;
  }
  preloadRest();
}

/** Views that show the billing screen (plans, current tier, upgrade/downgrade). */
const BILLING_VIEWS = new Set(["manageAccount", "pricing"]);

function freeRunRequestedInUrl() {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("runYourselfSession") === "1";
}

const DashBody = ({ user }) => {
    const contextStateV2 = useMyStateV2()
    const isDemo = contextStateV2?.isDemo
    const workspaceProject = useWorkspaceProject()
    const freshDashboard = useFreshDashboard(workspaceProject?.id, user?.userId)
    const fresh = !isDemo && !!freshDashboard
    const freshId = fresh ? freshDashboard.id : ""
    const loadSavedDataSets = !fresh || freshDashboard.requested.dataSets
    const loadSavedCharts = !fresh || freshDashboard.requested.charts
    const loadSavedChartDashboards = !fresh || freshDashboard.requested.chartDashboards
    const loadSavedPresentations = !fresh || freshDashboard.requested.presentations
    const freshMembershipDone = !!freshDashboard?.membershipDone
    const setViewing = contextStateV2?.setViewing
    const requestConnectWorkspace = contextStateV2?.requestConnectWorkspace

    const viewing = contextStateV2?.viewing
    useRegisterTerminalHost("dashboard", {
        clientId: "browser",
        route: "/dashboard",
        read: () => {
            let tradeAlertsPaused = false
            try {
                tradeAlertsPaused = window.localStorage.getItem("lychee:dashboard:pauseSheetTradeAlerts") === "1"
            } catch {
                /* storage blocked */
            }
            return { viewing, landingDemoSurface: contextStateV2?.landingDemoSurface || "", tradeAlertsPaused }
        },
        write: (next) => {
            if (next.viewing) setViewing?.(next.viewing)
            if (typeof next.tradeAlertsPaused === "boolean" && typeof window !== "undefined") {
                try {
                    window.localStorage.setItem("lychee:dashboard:pauseSheetTradeAlerts", next.tradeAlertsPaused ? "1" : "0")
                } catch {
                    /* storage blocked */
                }
                window.dispatchEvent(new CustomEvent("lychee:sheet-trade-alerts-paused", { detail: next.tradeAlertsPaused }))
            }
        },
    })
    useRegisterTerminalHost("connect-data", {
        clientId: "browser",
        read: () => ({ viewing, connectOpen: viewing === "connectDataHome" }),
        write: (next) => {
            if (next.connectOpen) setViewing?.("connectDataHome")
            else if (typeof window !== "undefined") {
                window.dispatchEvent(new Event("lychee:landing-demo-connect-close"))
            }
        },
    })
    useRegisterTerminalHost("integrations", {
        clientId: "browser",
        read: () => ({ viewing }),
        write: (next) => {
            if (next.surface === "integrations" || next.viewing === "integrations") setViewing?.("integrations")
        },
    })
    const landingDemoSurface = contextStateV2?.landingDemoSurface || ""
    useRegisterTerminalHost("historical", {
        clientId: "browser",
        read: () => ({ curatedSurface: "historical", viewing, connectOpen: landingDemoSurface === "historical" }),
        write: (next) => {
            if (next.connectOpen === false) setViewing?.("welcome")
            else setViewing?.("welcome")
        },
    }, [landingDemoSurface, viewing], landingDemoSurface === "historical")
    useRegisterTerminalHost("present", {
        clientId: "browser",
        read: () => ({ curatedSurface: "present", viewing, connectOpen: landingDemoSurface === "present" }),
        write: (next) => {
            if (next.connectOpen === false) setViewing?.("welcome")
            else setViewing?.("welcome")
        },
    }, [landingDemoSurface, viewing], landingDemoSurface === "present")
    const navChromeExpanded = !!contextStateV2?.navChromeExpanded
    const rightPanelOpen = contextStateV2?.rightPanelOpen
    //const savedDataSets = contextStateV2?.savedDataSets
    const setSavedDataSets = contextStateV2?.setSavedDataSets
    const setSavedCharts = contextStateV2?.setSavedCharts
    const setSavedPresentations = contextStateV2?.setSavedPresentations
    const setSavedChartDashboards = contextStateV2?.setSavedChartDashboards
    
    const refetchData = contextStateV2?.refetchData
    const setRefetchData = contextStateV2?.setRefetchData
    const refetchChart = contextStateV2?.refetchChart
    const setRefetchChart = contextStateV2?.setRefetchChart
    const refetchPresentations = contextStateV2?.refetchPresentations
    const setRefetchPresentations = contextStateV2?.setRefetchPresentations
    const refetchChartDashboardsTick = contextStateV2?.refetchChartDashboardsTick
    const setUserHandle = contextStateV2?.setUserHandle
    const userHandle = contextStateV2?.userHandle
    const profilePic = contextStateV2?.profilePic
    const setProfilePic = contextStateV2?.setProfilePic
    const polymarketWsState = contextStateV2?.polymarketWsState
    const chainlinkWsState = contextStateV2?.chainlinkWsState
    const liveStreamState = contextStateV2?.liveStreamState
    const liveFeedState = contextStateV2?.liveFeedState
    const hasAnyLiveStream =
      Object.values(liveStreamState?.streamsBySheetId || {}).some((s) => s?.isRunning) ||
      Object.values(liveFeedState?.feedsById || {}).some((s) => s?.isRunning)
    const setIsLifeTimeMember = contextStateV2?.setIsLifeTimeMember
    const isLifeTimeMember = contextStateV2?.isLifeTimeMember

    const [startNew, setStartNew] = useState();
    const [newUserHandle, setNewUserHandle] = useState("");
    const [isButtonEnabled, setIsButtonEnabled] = useState(false);
    const [usernameExists, setUsernameExists] = useState(false);
    const [isCheckingHandle, setIsCheckingHandle] = useState(false);
    const [subscriptionTier, setSubscriptionTier] = useState(null);
    const [billingCycle, setBillingCycle] = useState(null);
    const [subscriptionStatus, setSubscriptionStatus] = useState(null);
    const [subscribedAt, setSubscribedAt] = useState(null);
    /** True only after a successful `/api/users/:id` GET — used so Connect hub does not flash handle setup while handle is unknown. */
    const [userProfileFetchOk, setUserProfileFetchOk] = useState(false);
    const hasDbBackedUserId =
      typeof user?.userId === "string" &&
      user.userId !== "dev-bypass-no-db" &&
      /^[a-f0-9]{24}$/i.test(user.userId);

    const hasPaidAccess = !!isDemo || userHasDashboardAccess(user);
    const isLocked = !hasPaidAccess;
    const runYourselfLocked = !!contextStateV2?.runYourselfLocked;
    const runYourselfSessionActive = !!contextStateV2?.runYourselfSessionActive;
    const loadedDataId = contextStateV2?.loadedDataId;
    const forkDataSetId = user?.run_yourself_fork_data_set_id
      ? String(user.run_yourself_fork_data_set_id)
      : null;
    const viewingForkProject =
      !!forkDataSetId &&
      !!loadedDataId &&
      String(loadedDataId) === forkDataSetId;
    const runYourselfInteractiveUnlocked =
      userRunYourselfInteractiveUnlocked(user) &&
      (runYourselfSessionActive || viewingForkProject);
    const dashboardAccessLocked = isLocked && !runYourselfInteractiveUnlocked;
    const workspaceWriteLocked =
      !isDemo && !!user && (dashboardAccessLocked || runYourselfLocked);
    // The run-yourself loader flips the session flag after mount; don't flash the gate first.
    const [freeRunStarting, setFreeRunStarting] = useState(
      () => userRunYourselfInteractiveUnlocked(user) && freeRunRequestedInUrl(),
    );
    useEffect(() => {
      if (!freeRunStarting) return undefined;
      if (runYourselfSessionActive) {
        setFreeRunStarting(false);
        return undefined;
      }
      const timer = window.setTimeout(() => setFreeRunStarting(false), 8000);
      return () => window.clearTimeout(timer);
    }, [freeRunStarting, runYourselfSessionActive]);
    const membershipLocked = !isDemo && !!user && dashboardAccessLocked && !freeRunStarting;
    const wasOnForkProjectRef = useRef(false);

    // Homepage `#demo` guests: wipe prior anonymous canvas before the workspace hydrates.
    useLayoutEffect(() => {
      if (!contextStateV2?.landingDemo) return undefined;
      clearGuestDemoDashboardStorage("local");
      void forgetOwnerSheetRecords("local");
      return undefined;
    }, [contextStateV2?.landingDemo]);

    useEffect(() => {
      if (isDemo || typeof window === "undefined") return;
      const url = new URL(window.location.href);
      const view = url.searchParams.get("view");
      const surface = url.searchParams.get("surface");
      if (view === "billing") {
        setViewing?.("manageAccount");
        url.searchParams.delete("view");
        window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
        return;
      }
      if (view === "integrations" || surface === "integrations") {
        setViewing?.("integrations");
        url.searchParams.delete("view");
        url.searchParams.delete("surface");
        window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
        return;
      }
      if (surface === "markets" || surface === "holders") {
        url.searchParams.delete("surface");
        window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
      }
    }, [isDemo, setViewing]);

    useEffect(() => {
      if (isDemo) return undefined;
      const open = () => setViewing?.("manageAccount");
      window.addEventListener(OPEN_BILLING_EVENT, open);
      return () => window.removeEventListener(OPEN_BILLING_EVENT, open);
    }, [isDemo, setViewing]);

    useEffect(() => {
      contextStateV2?.setWorkspaceWriteLocked?.(workspaceWriteLocked);
    }, [workspaceWriteLocked, contextStateV2]);

    useEffect(() => {
      if (!userRunYourselfInteractiveUnlocked(user)) {
        wasOnForkProjectRef.current = false;
        return;
      }

      if (viewingForkProject) {
        wasOnForkProjectRef.current = true;
        return;
      }

      if (wasOnForkProjectRef.current) {
        wasOnForkProjectRef.current = false;
        contextStateV2?.setRunYourselfSessionActive?.(false);
        void consumeRunYourselfInteractiveSession();
      }
    }, [viewingForkProject, user, contextStateV2]);

    const startTabsUserRef = useRef(null);
    useLayoutEffect(() => {
        const userId = user?.userId || "local";
        if (startTabsUserRef.current === userId) return;
        // A user refetch blanks the user for a moment; the signed-out tab list would replace theirs.
        if (userId === "local" && startTabsUserRef.current) return;
        const first = startTabsUserRef.current === null;
        startTabsUserRef.current = userId;
        // A landing demo that opened on its own tabs (a terminal page's "Try it now") keeps them.
        if (first && contextStateV2?.landingDemo && contextStateV2?.workspaceStartTabs?.length) return;
        const stored = loadWorkspaceStartTabs(user?.userId);
        contextStateV2?.setWorkspaceStartTabs?.(stored.tabs);
        contextStateV2?.setWelcomeTabRemoved?.(stored.welcomeRemoved);
        contextStateV2?.setActiveWorkspaceStartTabId?.(stored.activeId);
        if (!stored.tabs.length) {
            setViewing?.("connectDataHome");
        }
    }, [user?.userId, contextStateV2, setViewing]);

    useEffect(() => {
        if (viewing === "upload") {
            setViewing?.("connectDataHome");
            requestConnectWorkspace?.(CONNECT_WORKSPACE.UPLOAD);
        } else if (viewing === "newSheet") {
            setViewing?.("connectDataHome");
            requestConnectWorkspace?.(CONNECT_WORKSPACE.BLANK);
        }
    }, [viewing, setViewing, requestConnectWorkspace]);

    useEffect(() => {
        if (!freshId) return;
        const kinds = [];
        if (refetchData) kinds.push("dataSets");
        if (refetchChart) kinds.push("charts");
        if (refetchPresentations) kinds.push("presentations");
        if (refetchChartDashboardsTick) kinds.push("chartDashboards");
        if (viewing === "presentation") kinds.push("presentations");
        if (kinds.length) requestSavedContent(freshId, kinds);
    }, [freshId, refetchData, refetchChart, refetchPresentations, refetchChartDashboardsTick, viewing]);

    // Completing a fetch resets its refetch flag to 0. On a newly created dashboard that reset
    // does not need to download the same list again.
    const savedFetchState = useRef({});
    const skipSavedReset = (kind, value) => {
        const previous = savedFetchState.current[kind];
        savedFetchState.current[kind] = { value, user };
        return fresh && !!previous && value === 0 && previous.value !== 0 && previous.user === user;
    };

    useEffect(() => {
        if(user && !isDemo && hasDbBackedUserId && loadSavedDataSets){
            if (skipSavedReset("dataSets", refetchData)) return;
            fetch(`/api/dataSets?uid=${user.userId}`, {
                method: 'GET',
                credentials: 'include',
                headers: {
                    'Content-Type': 'application/json',
                },
            })
            .then((response) => response.json().then((data) => ({ ok: response.ok, data })))
            .then(({ ok, data }) => {
                if (ok && data?.success && Array.isArray(data.data)) {
                    setSavedDataSets(data.data);
                } else {
                    setSavedDataSets([]);
                }
                setRefetchData(0);
            })
            .catch(() => {
                setSavedDataSets([]);
                setRefetchData(0);
            });
        }
    }, [user, refetchData, isDemo, hasDbBackedUserId, loadSavedDataSets])

    useEffect(() => {
        if(user && !isDemo && hasDbBackedUserId && loadSavedCharts){
            if (skipSavedReset("charts", refetchChart)) return;
            fetch(`/api/charts?uid=${user.userId}`, {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                },
            })
            .then((response) => response.json().then((data) => ({ ok: response.ok, data })))
            .then(({ ok, data }) => {
                if (ok && data?.success && Array.isArray(data.data)) {
                    setSavedCharts(data.data);
                } else {
                    if (!ok || !data?.success) {
                        console.error("Failed to fetch saved charts:", data?.message || "request failed");
                    }
                    setSavedCharts([]);
                }
                setRefetchChart(0);
            })
            .catch((err) => {
                console.error("Failed to fetch saved charts:", err);
                setSavedCharts([]);
                setRefetchChart(0);
            });
        }
    }, [user, refetchChart, isDemo, hasDbBackedUserId, loadSavedCharts])

    useEffect(() => {
        if (user && !isDemo && hasDbBackedUserId && loadSavedChartDashboards) {
            fetch(`/api/chart-dashboards?uid=${user.userId}`, {
                method: 'GET',
                headers: { 'Content-Type': 'application/json' },
            })
            .then(response => response.json())
            .then(data => {
                if (data.success && Array.isArray(data.data)) {
                    setSavedChartDashboards(data.data);
                } else {
                    setSavedChartDashboards([]);
                }
            })
            .catch(() => setSavedChartDashboards([]));
        }
    }, [user, isDemo, hasDbBackedUserId, refetchChartDashboardsTick, setSavedChartDashboards, loadSavedChartDashboards])



    useEffect(() => {
        if(user && !isDemo && hasDbBackedUserId && loadSavedPresentations){
            if (skipSavedReset("presentations", refetchPresentations)) return;
            fetch(`/api/presentations?uid=${user.userId}`, {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                },
            })
            .then(response => response.json())
            .then(data => {
                if (data.success) {
                    setSavedPresentations(data.data);
                    console.log(data.data)
                } else {
                    console.error('Failed to fetch saved Charts:', data.message);
                }
                setRefetchPresentations(0)
            })
        }
    }, [user, refetchPresentations, isDemo, hasDbBackedUserId, loadSavedPresentations])

    useEffect(() => {
        if (!user || isDemo || !hasDbBackedUserId) {
            setUserProfileFetchOk(false);
            return;
        }
        const applyProfile = (profile) => {
            setUserHandle(profile.user_name);
            setProfilePic?.(profile.profile_pic);
            setIsLifeTimeMember(profile.lifetimeMember);
            setSubscriptionTier(profile.subscriptionTier || null);
            setBillingCycle(profile.billingCycle || null);
            setSubscriptionStatus(profile.subscriptionStatus || null);
            setSubscribedAt(profile.subscribedAt || null);
            setUserProfileFetchOk(true);
        };
        if (fresh && !freshMembershipDone) {
            if (freshDashboard.profile) applyProfile(freshDashboard.profile);
            return;
        }
        let cancelled = false;
        let request;
        if (fresh && freshDashboard.profilePromise && !freshDashboard.profileApplied) {
            request = freshDashboard.profilePromise;
        } else {
            setUserProfileFetchOk(false);
            request = fetch(`/api/users/${user.userId}`, {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                },
            }).then((response) => response.json());
        }
        const entry = fresh ? freshDashboard : null;
        request
            .then((data) => {
                if (cancelled) return;
                if (entry) entry.profileApplied = true;
                if (data.success) {
                    applyProfile(data.data);
                } else {
                    console.error('Failed to fetch user info:', data.message);
                    setUserProfileFetchOk(false);
                }
            })
            .catch((error) => {
                console.error('Error fetching user info:', error);
                if (!cancelled) setUserProfileFetchOk(false);
            });
        return () => {
            cancelled = true;
        };
        // The fresh entry is mutable; its id and completion flag describe the relevant changes.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user, isDemo, hasDbBackedUserId, freshId, freshMembershipDone]);

    const checkUsernameAvailability = useCallback(
        debounce((value) => {
            if (isReservedUserHandle(value)) {
                setUsernameExists(true);
                setIsButtonEnabled(false);
                return;
            }
            setIsCheckingHandle(true);
            fetch(`/api/users/checkUserhandle?userHandle=${value}`, {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                },
            })
            .then(response => response.json())
            .then(data => {
                setUsernameExists(data.exists);
                setIsButtonEnabled(!data.exists && value.length > 2);
                setIsCheckingHandle(false);
            })
            .catch(error => {
                console.error('Error checking username availability:', error);
                setIsCheckingHandle(false);
            });
        }, 500),
        []
    );

    const handleUserHandleChange = (e) => {
        const value = e.target.value;
        setNewUserHandle(value);
        if (value.length > 2) {
            checkUsernameAvailability(value);
        } else {
            setIsButtonEnabled(false);
        }
    };

    const handleUpdateUserHandle = () => {
        if (isReservedUserHandle(newUserHandle)) {
            toast.error(reservedUserHandleMessage(newUserHandle));
            return;
        }
        if (!hasDbBackedUserId) {
            return;
        }
        fetch(`/api/users/${user.userId}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                user_name: newUserHandle,
            }),
        })
        .then(response => response.json())
        .then(data => {
            if (data.success) {
                setUserHandle(data.data.user_name);
                toast('User handle updated!', {
                    description: `Your user handle has been updated to ${data.data.user_name}.`,
                    closeButton: true,
                    duration: 3000
                });
                setNewUserHandle(""); // Clear the input
                setIsButtonEnabled(false); // Disable the button
            } else {
                console.error('Failed to update user handle:', data.message);
            }
        })
        .catch(error => {
            console.error('Error updating user handle:', error);
        });
    };


    const content = (
      <WorkspaceComposerDockProvider>
        {!isDemo && (
          <>
            <Nav />
            <ProjectThumbnailKeeper />
            <TerminalPlacementHost />
            {!navChromeExpanded && (
              <div className="h-14 shrink-0" aria-hidden />
            )}
          </>
        )}
        {/* Homepage explore surfaces stay in `#demo` — no dashboard Sign Up/Save/Share chrome. */}
        {contextStateV2?.landingDemoActive &&
          !isLandingExploreSurface(contextStateV2?.landingDemoSurface) && (
          <>
            <FigmaNavChrome dashboardName="Demo Dashboard" />
            <div className="h-14 shrink-0" aria-hidden />
          </>
        )}
        {rightPanelOpen && <Separator className="shrink-0" />}
        {/*
          Billing / profile sit outside PROJECT_THUMBNAIL_ROOT. Card thumbnails capture that
          root; leaving Billing inside it snapshotted the pricing page onto projects (Holder
          Terminal) even for lifetime / paid members who only opened Billing.
        */}
        <div
          className={cn(
            "relative z-0 flex min-w-0 flex-col py-1",
            // Homepage `#demo` explore: grow with WorkspaceCanvas sheets instead of a clipped flex child.
            contextStateV2?.landingDemo && isLandingExploreSurface(contextStateV2?.landingDemoSurface)
              ? "min-h-[max(32rem,min(88svh,58rem))] h-auto w-full"
              : "min-h-0 flex-1",
            hideLandingExploreTabChrome(contextStateV2)
              ? "[--dashboard-tab-clearance:0px]"
              : "[--dashboard-tab-clearance:2.75rem]",
          )}
        >
                <div
                  {...{ [PROJECT_THUMBNAIL_ROOT]: "" }}
                  className={cn(
                    "relative min-w-0",
                    contextStateV2?.landingDemo && isLandingExploreSurface(contextStateV2?.landingDemoSurface)
                      ? "min-h-[max(32rem,min(88svh,58rem))] h-auto w-full"
                      : "min-h-0 flex-1",
                  )}
                >
                <WorkspaceCanvas />
                {(viewing === "welcome" || viewing === "connectDataHome") && (
                  <WorkspaceTabsLayer
                    viewing={viewing}
                    navChromeExpanded={navChromeExpanded}
                    connectHome={
                      contextStateV2?.landingDemo ? null : (
                      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                        <ConnectHomeShell
                          user={user}
                          userProfileFetchOk={userProfileFetchOk}
                          startNew={startNew}
                          setStartNew={setStartNew}
                        />
                      </div>
                      )
                    }
                  />
                )}
                { !isDemo && (viewing === 'dataStart' || viewing === 'charts' || viewing === 'dashboardComposer') && (
                  <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                    <DataSheetWithIntegration
                      user={user}
                      startNew={startNew}
                      setStartNew={setStartNew}
                      chartMode={viewing === 'charts'}
                      dashboardMode={viewing === 'dashboardComposer'}
                    />
                  </div>
                ) }
                { viewing === 'integrations' && <div className="py-10"><IntegrationsView/></div> }
                {!isDemo && viewing === 'ai' && <AiView/> }
                {!isDemo && viewing === 'generate' && <div className="py-20"><ComingSoon /></div> }
                {!isDemo && viewing === 'presentation' && <div className="py-20"><EasyLychee /></div> }
                {!isDemo && viewing === 'scrape' && <ScraperView />}
                </div>
                {!isDemo && BILLING_VIEWS.has(viewing) && (
                  <div
                    {...{ [PROJECT_THUMBNAIL_BLOCKED]: "" }}
                    className="absolute inset-0 z-30 overflow-y-auto bg-[#f5f5f5] dark:bg-[#1e1e1e]"
                  >
                    <BillingView user={user} onBack={() => setViewing?.("welcome")} />
                  </div>
                )}
                {!isDemo && viewing === 'profilePage' && (
                  <div
                    {...{ [PROJECT_THUMBNAIL_BLOCKED]: "" }}
                    className="absolute inset-0 z-30 overflow-y-auto bg-[#f5f5f5] p-56 text-black dark:bg-[#1e1e1e]"
                  >
                    <div className="">
                        <div className="mb-4 max-w-xl">
                          <ProfilePictureUploader
                            userId={hasDbBackedUserId ? user.userId : null}
                            handle={userHandle}
                            name={user?.email}
                            currentSrc={profilePic}
                            onUpdated={(nextUrl) => setProfilePic?.(nextUrl)}
                          />
                        </div>
                        <div className="mb-6 rounded-lg border border-border bg-background p-4 text-sm text-foreground">
                          <div className="font-semibold">Account plan</div>
                          <div className="mt-2 text-muted-foreground">
                            Tier:{" "}
                            <span className="font-medium text-foreground">
                              {isLifeTimeMember
                                ? "Lifetime"
                                : (subscriptionTier
                                    ? `${subscriptionTier}${billingCycle ? ` (${billingCycle})` : ""}`
                                    : "Free / Unassigned")}
                            </span>
                          </div>
                          <div className="text-muted-foreground">
                            Status:{" "}
                            <span className="font-medium text-foreground">
                              {isLifeTimeMember ? "active" : (subscriptionStatus || "none")}
                            </span>
                          </div>
                          <div className="text-muted-foreground">
                            Subscribed on:{" "}
                            <span className="font-medium text-foreground">
                              {subscribedAt ? new Date(subscribedAt).toLocaleDateString() : "N/A"}
                            </span>
                          </div>
                        </div>
                        <div className="grid flex-1 gap-2 max-w-64 py-4">
                            <Label htmlFor="user_handle">
                                Handle (@{userHandle})
                            </Label>
                            <Input
                                id="user_handle"
                                placeholder="Enter new user handle"
                                value={newUserHandle}
                                onChange={handleUserHandleChange}
                            />
                        </div>
                        {usernameExists && <div className="text-red-500 text-xs">Handle unavailable (reserved or already taken)</div>}
                        
                        <Button 
                            type="button" 
                            size="sm" 
                            className="px-3" 
                            onClick={handleUpdateUserHandle}
                            disabled={!isButtonEnabled}
                        >
                            <span className="">Submit</span>
                        </Button>
                        
                    </div>
                </div>
                )}
        </div>
        {contextStateV2?.landingDemo && (
          <>
            <LandingExploreConnectBack />
            <IntegrationConnectLandingDemo
              active={
                !!contextStateV2?.landingDemoActive &&
                !isLandingExploreSurface(contextStateV2?.landingDemoSurface)
              }
              initialIntegrationId={contextStateV2?.landingDemoIntegration}
              onSelectIntegration={(integrationId) => {
                // Explore tabs stay inline in `#demo`; framed guide demos still expand.
                if (isLandingExploreSurface(contextStateV2?.landingDemoSurface)) return;
                contextStateV2?.activateLandingDemo?.({ integrationId });
              }}
              onOpenRecipe={(recipeId) => {
                if (isLandingExploreSurface(contextStateV2?.landingDemoSurface)) return;
                contextStateV2?.activateLandingDemo?.({ recipeId });
              }}
            />
          </>
        )}
      </WorkspaceComposerDockProvider>
    );

    if (membershipLocked) {
      return <MembershipGate user={user} />;
    }

    return isDemo ? (
      <div
        className={cn(
          "flex min-w-0 flex-1 flex-col",
          contextStateV2?.landingDemo && isLandingExploreSurface(contextStateV2?.landingDemoSurface)
            ? "min-h-[max(32rem,min(88svh,58rem))] h-auto"
            : "h-full min-h-0",
        )}
      >
        {content}
      </div>
    ) : (
      <div className="relative flex min-h-svh min-w-0 flex-col bg-[#f5f5f5] dark:bg-[#1e1e1e]">
        <div
          className={cn(
            "flex min-h-0 min-w-0 flex-1 flex-col transition-[padding] duration-200 ease-out",
            navChromeExpanded && "lg:px-[276px]",
          )}
        >
          {content}
        </div>
      </div>
    );
}

export default DashBody;
