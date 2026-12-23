import { deleteDownload, getDownload, updateDownload } from "@/lib/content/admin/downloads";
import { parseId } from "@/lib/content/admin/common";
import { revalidateContent } from "@/lib/content/revalidate";
import { downloadUpdateSchema } from "@/lib/content/schemas";
import { adminRoute, parseJson } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const GET = adminRoute<{ id: string }>(async (_req, { params }) => ({
  download: await getDownload(parseId(params.id, "download")),
}));

export const PATCH = adminRoute<{ id: string }>(async (req, { params }) => {
  const id = parseId(params.id, "download");
  const download = await updateDownload(id, await parseJson(req, downloadUpdateSchema));
  revalidateContent();
  return { download };
});

export const DELETE = adminRoute<{ id: string }>(async (_req, { params }) => {
  await deleteDownload(parseId(params.id, "download"));
  revalidateContent();
  return {};
});
