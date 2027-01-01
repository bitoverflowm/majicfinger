"use client"

import Script from 'next/script'

import { createContext, Suspense, useContext, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import useSWR, { SWRConfig } from "swr"

import { StateProvider } from '@/context/stateContext'
import { StateProviderV2 } from '@/context/stateContextV2';

import DashBody, { preloadDashboardViews } from './dashBody';
import LiveStreamManager from './components/liveStreamManager';
import RestLiveFeedManager from './components/restLiveFeedManager';
import { RunYourselfLoaderGate } from './RunYourselfLoaderGate';
import { HubQueryLoaderGate } from './HubQueryLoaderGate';

import { SpectrumLoadingState } from "@/components/ui/spectrum-loading-state"
import { WORKSPACE_PROJECT_PARAM, WorkspaceProjectProvider } from "@/components/projects/workspaceProjectContext"

import { userSwrFetcher } from "@/lib/hooks"
import {
    currentFreshDashboard,
    retainFreshDashboard,
    startFreshDashboardChecks,
    useFreshDashboard,
} from "@/lib/freshDashboard"
import { rememberTerminalRequest } from "@/lib/terminalRequest"
import { AuthenticatedJourneyInit } from "@/components/analytics/AuthenticatedJourneyInit"
import {
  peekShellCuratedConnectBoot,
  readShellSurfaceParam,
  SHELL_SURFACES,
} from "@/lib/projectsShellLaunch"
import { ShellKalshiCompareBoot } from "@/components/projects/shellKalshiCompareBoot"
import { PulseLandingGate } from "@/components/jarvis/PulseLandingGate"

if (typeof window !== "undefined") {
    if (currentFreshDashboard()) preloadDashboardViews({ fresh: true })
    else preloadDashboardViews()
}

function DashboardLoading() {
    return (
        <div className="flex min-h-svh w-full flex-col items-center justify-center gap-3 bg-background px-6 text-muted-foreground">
            <SpectrumLoadingState label="Loading" />
        </div>
    )
}

function shellInitialSettings(surface) {
    if (surface === SHELL_SURFACES.integrations) {
        return { viewing: "integrations" }
    }
    // Prefer URL surface; fall back to remount-safe session boot (Present / Historical).
    const curatedSurface =
        surface === SHELL_SURFACES.historical || surface === SHELL_SURFACES.present
            ? surface
            : typeof window !== "undefined"
              ? peekShellCuratedConnectBoot()
              : null
    if (curatedSurface === SHELL_SURFACES.historical || curatedSurface === SHELL_SURFACES.present) {
        return { viewing: "welcome", landingDemoSurface: curatedSurface }
    }
    if (surface === SHELL_SURFACES.markets || surface === SHELL_SURFACES.holders) {
        return { viewing: "welcome", landingDemoSurface: surface }
    }
    // Compare boot is driven by session flag + ShellKalshiCompareBoot; surface is informational.
    if (surface === SHELL_SURFACES.kalshiVsPolymarket) {
        return { viewing: "welcome" }
    }
    return { viewing: "welcome" }
}

function DashboardInner() {
    const router = useRouter()
    const searchParams = useSearchParams()
    const urlProject = searchParams.get(WORKSPACE_PROJECT_PARAM) || ""
    const shellSurface = readShellSurfaceParam(searchParams)
    const storedFresh = useFreshDashboard(urlProject)
    const candidate = !shellSurface ? storedFresh : null
    const { data: sessionUser, isLoading: sessionLoading } = useSWR(
        "/api/user",
        userSwrFetcher,
        candidate ? { revalidateOnMount: false, fallbackData: candidate.user } : undefined,
    )
    const fresh =
        candidate &&
        (!sessionUser || String(sessionUser.userId) === String(candidate.user.userId))
            ? candidate
            : null
    const deferUser = !!fresh && !fresh.started
    const user = sessionUser === undefined ? fresh?.user : sessionUser
    const isLoading = sessionLoading && !user
    const freshId = fresh?.id || ""

    useEffect(() => {
        if (!freshId) return undefined
        return retainFreshDashboard(freshId, "page")
    }, [freshId])

    // Fallback when the canvas cannot report readiness, for example after an error.
    useEffect(() => {
        if (!freshId || !deferUser) return undefined
        const timer = window.setTimeout(() => startFreshDashboardChecks(freshId), 3000)
        return () => window.clearTimeout(timer)
    }, [freshId, deferUser])

    useEffect(() => {
        if (isLoading) return
        if (!user) {
            rememberTerminalRequest()
            router.replace("/login")
        }
    }, [isLoading, user, router])

    if (isLoading || !user) {
        return <DashboardLoading />
    }

    return (
        <div className="h-full min-h-0">
            <Script src="https://ajax.googleapis.com/ajax/libs/jquery/3.7.1/jquery.min.js" strategy="afterInteractive"/>
            <PulseLandingGate>
            <WorkspaceProjectProvider
                userId={user.userId}
                urlProject={searchParams.get(WORKSPACE_PROJECT_PARAM) || ""}
                loading={<DashboardLoading />}
            >
                <StateProvider>
                    <StateProviderV2 initialSettings={shellInitialSettings(shellSurface)}>
                        <AuthenticatedJourneyInit user={user} />
                        <LiveStreamManager />
                        <RestLiveFeedManager />
                        <ShellKalshiCompareBoot />
                        <main className="flex h-full min-h-0 flex-col">
                            <RunYourselfLoaderGate userId={user.userId} />
                            <HubQueryLoaderGate />
                            <DashBody user={user} />
                        </main>
                    </StateProviderV2>
                </StateProvider>
            </WorkspaceProjectProvider>
            </PulseLandingGate>
        </div>
    )
}

const FreshUserContext = createContext(null)

const freshUserMiddleware = (next) => (key, fetcher, options) => {
    const freshUser = useContext(FreshUserContext)
    return key === "/api/user" && freshUser
        ? next(key, fetcher, { ...options, revalidateOnMount: false, fallbackData: options?.fallbackData ?? freshUser })
        : next(key, fetcher, options)
}
const DASHBOARD_SWR_CONFIG = { use: [freshUserMiddleware] }

/** Every user lookup on a newly created dashboard shares the one background membership check. */
function DashboardUserConfig() {
    const searchParams = useSearchParams()
    const fresh = useFreshDashboard(searchParams.get(WORKSPACE_PROJECT_PARAM) || "")
    const freshUser = !readShellSurfaceParam(searchParams) ? fresh?.user || null : null
    return (
        <FreshUserContext.Provider value={freshUser}>
            <SWRConfig value={DASHBOARD_SWR_CONFIG}>
                <DashboardInner />
            </SWRConfig>
        </FreshUserContext.Provider>
    )
}

const Dashbaord = () => {
    return (
        <Suspense fallback={<DashboardLoading />}>
            <DashboardUserConfig />
        </Suspense>
    )
}

export default Dashbaord
