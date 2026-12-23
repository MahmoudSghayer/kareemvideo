import type { Metadata } from "next";
import { NewDownloadForm } from "@/components/admin/downloads/NewDownloadForm";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { requireAdmin } from "@/lib/auth/guards";
import { listCategories } from "@/lib/content/admin/categories";

export const metadata: Metadata = { title: "New download" };
export const dynamic = "force-dynamic";

export default async function NewDownloadPage() {
  await requireAdmin();
  return (
    <>
      <PageHeader number="03" eyebrow="Downloads · New item" title="New download" back={{ href: "/admin/downloads", label: "All downloads" }} />
      <NewDownloadForm categories={await listCategories("download")} />
    </>
  );
}
