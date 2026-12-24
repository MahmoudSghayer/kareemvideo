import type { Metadata } from "next";
import { SettingsScreen } from "@/components/admin/settings/SettingsScreen";
import { requireAdmin } from "@/lib/auth/guards";
import { getSiteSettingsWithVersions } from "@/lib/content/settings";
import { getTextCatalog } from "@/lib/content/text-catalog";

export const metadata: Metadata = { title: "Site settings" };
export const dynamic = "force-dynamic";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await requireAdmin();
  const { settings, versions } = await getSiteSettingsWithVersions();
  return <SettingsScreen settings={settings} versions={versions} catalog={getTextCatalog()} initialTab={(await searchParams).tab} />;
}
