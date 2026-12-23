import { deleteFile, updateFile } from "@/lib/content/admin/downloads";
import { parseId } from "@/lib/content/admin/common";
import { revalidateContent } from "@/lib/content/revalidate";
import { fileUpdateSchema } from "@/lib/content/schemas";
import { adminRoute, parseJson } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const PATCH = adminRoute<{ id: string }>(async (req, { params }) => {
  const id = parseId(params.id, "file");
  const download = await updateFile(id, await parseJson(req, fileUpdateSchema));
  revalidateContent();
  return { download };
});

export const DELETE = adminRoute<{ id: string }>(async (_req, { params }) => {
  const download = await deleteFile(parseId(params.id, "file"));
  revalidateContent();
  return { download };
});
