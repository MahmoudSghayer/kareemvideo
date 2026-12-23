import { deleteVersion, updateVersion } from "@/lib/content/admin/downloads";
import { parseId } from "@/lib/content/admin/common";
import { revalidateContent } from "@/lib/content/revalidate";
import { versionUpdateSchema } from "@/lib/content/schemas";
import { adminRoute, parseJson } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const PATCH = adminRoute<{ id: string }>(async (req, { params }) => {
  const id = parseId(params.id, "version");
  const download = await updateVersion(id, await parseJson(req, versionUpdateSchema));
  revalidateContent();
  return { download };
});

export const DELETE = adminRoute<{ id: string }>(async (_req, { params }) => {
  const download = await deleteVersion(parseId(params.id, "version"));
  revalidateContent();
  return { download };
});
