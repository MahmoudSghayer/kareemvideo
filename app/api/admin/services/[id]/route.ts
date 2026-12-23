import { deleteService, updateService } from "@/lib/content/admin/services";
import { parseId } from "@/lib/content/admin/common";
import { revalidateContent } from "@/lib/content/revalidate";
import { serviceUpdateSchema } from "@/lib/content/schemas";
import { adminRoute, parseJson } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const PATCH = adminRoute<{ id: string }>(async (req, { params }) => {
  const id = parseId(params.id, "service");
  const service = await updateService(id, await parseJson(req, serviceUpdateSchema));
  revalidateContent();
  return { service };
});

export const DELETE = adminRoute<{ id: string }>(async (_req, { params }) => {
  await deleteService(parseId(params.id, "service"));
  revalidateContent();
  return {};
});
