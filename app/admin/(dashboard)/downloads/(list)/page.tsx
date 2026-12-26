import type { Metadata } from "next";
import { DownloadsManager } from "@/components/admin/downloads/DownloadsManager";
import { requireAdmin } from "@/lib/auth/guards";
import { listCategories } from "@/lib/content/admin/categories";
import { listDownloads } from "@/lib/content/admin/downloads";

export const metadata: Metadata = { title: "Downloads" };
export const dynamic = "force-dynamic";

export default async function DownloadsPage(props: { searchParams: Promise<{ status?: string }> }) {
  const searchParams = await props.searchParams;
  await requireAdmin();
  const [downloads, categories] = await Promise.all([listDownloads({}), listCategories("download")]);
  return <DownloadsManager initial={downloads} categories={categories} initialStatus={searchParams.status === "no_files" ? "no_files" : "all"} />;
}
