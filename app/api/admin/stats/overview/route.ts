import { runHousekeeping } from "@/lib/content/admin/housekeeping";
import { getStatsOverview } from "@/lib/content/admin/stats";
import { describeError } from "@/lib/http/describe-error";
import { adminRoute } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const GET = adminRoute(async () => {
  try {
    await runHousekeeping();
  } catch (error) {
    console.error("[housekeeping]", describeError(error));
  }
  return getStatsOverview();
});
