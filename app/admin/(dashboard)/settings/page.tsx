import type { Metadata } from "next";
import { SettingsScreen } from "@/components/admin/settings/SettingsScreen";
import { requireAdmin } from "@/lib/auth/guards";
import { getSiteSettings } from "@/lib/content/settings";
import { getTextCatalog } from "@/lib/content/text-catalog";

export const metadata: Metadata = { title: "Site settings" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  await requireAdmin();
  return <SettingsScreen settings={await getSiteSettings()} catalog={getTextCatalog()} />;
}
