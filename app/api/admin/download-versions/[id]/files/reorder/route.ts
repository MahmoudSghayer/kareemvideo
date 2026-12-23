import { reorderFiles } from "@/lib/content/admin/downloads";
import { parseId } from "@/lib/content/admin/common";
import { revalidateContent } from "@/lib/content/revalidate";
import { reorderSchema } from "@/lib/content/schemas";
import { adminRoute, parseJson } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = adminRoute<{ id: string }>(async (req, { params }) => {
  const id = parseId(params.id, "version");
  const body = await parseJson(req, reorderSchema);
  const download = await reorderFiles(id, body.ids);
  revalidateContent();
  return { download };
});
