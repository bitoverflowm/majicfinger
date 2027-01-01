"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import ProjectsView from "@/components/projects/projectsView";
import { MembershipGate } from "@/app/dashboard/membershipGate";
import { SpectrumLoadingState } from "@/components/ui/spectrum-loading-state";
import { userSwrFetcher } from "@/lib/hooks";
import { userHasDashboardAccess } from "@/lib/membershipAccess";

export default function ProjectsPage() {
  const router = useRouter();
  const { data: user, isLoading } = useSWR("/api/user", userSwrFetcher);

  useEffect(() => {
    if (!isLoading && !user) router.replace("/login");
  }, [isLoading, router, user]);

  if (isLoading || !user) {
    return (
      <div className="flex min-h-svh w-full items-center justify-center bg-background text-muted-foreground">
        <SpectrumLoadingState label="Loading" />
      </div>
    );
  }

  // Same gate as `/dashboard`: signed-in without legacy/active membership sees landing PricingSection via BillingView.
  if (!userHasDashboardAccess(user)) {
    return <MembershipGate user={user} />;
  }

  return <ProjectsView user={user} />;
}
