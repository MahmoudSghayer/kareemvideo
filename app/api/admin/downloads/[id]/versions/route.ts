import { createVersion } from "@/lib/content/admin/downloads";
import { parseId } from "@/lib/content/admin/common";
import { revalidateContent } from "@/lib/content/revalidate";
import { versionCreateSchema } from "@/lib/content/schemas";
import { adminRoute, parseJson } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = adminRoute<{ id: string }>(async (req, { params }) => {
  const id = parseId(params.id, "download");
  const body = await parseJson(req, versionCreateSchema);
  const download = await createVersion(id, body);
  revalidateContent();
  return { download };
});
