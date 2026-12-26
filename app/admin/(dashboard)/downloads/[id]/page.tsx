import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DownloadEditor } from "@/components/admin/downloads/DownloadEditor";
import { requireAdmin } from "@/lib/auth/guards";
import { listCategories } from "@/lib/content/admin/categories";
import { getDownload } from "@/lib/content/admin/downloads";
import { HttpError } from "@/lib/http/errors";

export const metadata: Metadata = { title: "Edit download" };
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function load(id: string) {
  if (!UUID.test(id)) notFound();
  try {
    return await getDownload(id);
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) notFound();
    throw error;
  }
}

export default async function EditDownloadPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  await requireAdmin();
  const [download, categories] = await Promise.all([load(params.id), listCategories("download")]);
  return <DownloadEditor key={download.id} initial={download} categories={categories} />;
}
