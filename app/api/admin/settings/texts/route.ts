import { getSiteSettingsWithVersions } from "@/lib/content/settings";
import { getTextCatalog } from "@/lib/content/text-catalog";
import { adminRoute } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = adminRoute(async () => {
  const { settings, versions } = await getSiteSettingsWithVersions();
  return { groups: getTextCatalog(), overrides: settings.textOverrides, versions };
});
