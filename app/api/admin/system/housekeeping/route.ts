import { brokenFilesMarker, runHousekeeping } from "@/lib/content/admin/housekeeping";
import { adminRoute } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** A route handler, not a page render, so that it may refresh the public pages. */
export const POST = adminRoute(async () => ({
  ...(await runHousekeeping()),
  broken: await brokenFilesMarker(),
}));
