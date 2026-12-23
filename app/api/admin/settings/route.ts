import { getSiteSettingsWithVersions } from "@/lib/content/settings";
import { adminRoute } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = adminRoute(async () => getSiteSettingsWithVersions());
