import type { Metadata } from "next";
import { Suspense } from "react";
import { HealthNote } from "@/components/admin/overview/HealthNote";
import { requireAdmin } from "@/lib/auth/guards";
import { brokenFilesMarker } from "@/lib/content/admin/housekeeping";
import { getStatsOverview } from "@/lib/content/admin/stats";
import { describeError } from "@/lib/http/describe-error";
import { LiveOverview } from "./LiveOverview";

export const metadata: Metadata = { title: "Overview" };
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function OverviewPage() {
  await requireAdmin();
  let stats = null;
  let broken = null;
  try {
    // Read first: a file removed while the figures are counted then reloads them.
    broken = await brokenFilesMarker();
    stats = await getStatsOverview();
  } catch (error) {
    console.error("[overview]", describeError(error));
  }
  return (
    <LiveOverview
      stats={stats}
      broken={broken}
      notice={
        <Suspense fallback={null}>
          <HealthNote />
        </Suspense>
      }
    />
  );
}
