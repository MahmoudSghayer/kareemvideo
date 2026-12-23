import type { Metadata } from "next";
import { FilesLibrary } from "@/components/admin/files/FilesLibrary";
import { PAGE } from "@/components/admin/files/model";
import { requireAdmin } from "@/lib/auth/guards";
import { listAssets } from "@/lib/content/admin/assets";
import { getStatsOverview } from "@/lib/content/admin/stats";

export const metadata: Metadata = { title: "Files" };
export const dynamic = "force-dynamic";

export default async function FilesPage() {
  await requireAdmin();
  const [first, stats] = await Promise.all([listAssets({ limit: PAGE }), getStatsOverview()]);
  return <FilesLibrary first={first} storage={{ ...stats.storage, files: stats.counts.files }} />;
}
