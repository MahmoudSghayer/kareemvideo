import type { Metadata } from "next";
import { Suspense } from "react";
import { HealthNote } from "@/components/admin/overview/HealthNote";
import { OverviewScreen } from "@/components/admin/overview/OverviewScreen";
import { requireAdmin } from "@/lib/auth/guards";
import { runHousekeeping } from "@/lib/content/admin/housekeeping";
import { getStatsOverview } from "@/lib/content/admin/stats";
import { describeError } from "@/lib/http/describe-error";

export const metadata: Metadata = { title: "Overview" };
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function OverviewPage() {
  await requireAdmin();
  try {
    await runHousekeeping();
  } catch (error) {
    console.error("[housekeeping]", describeError(error));
  }
  let stats = null;
  try {
    stats = await getStatsOverview();
  } catch (error) {
    console.error("[overview]", describeError(error));
  }
  return (
    <OverviewScreen
      stats={stats}
      notice={
        <Suspense fallback={null}>
          <HealthNote />
        </Suspense>
      }
    />
  );
}
