import { deleteAsset, getAsset } from "@/lib/content/admin/assets";
import { parseId } from "@/lib/content/admin/common";
import { adminRoute } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = adminRoute<{ id: string }>(async (_req, { params }) => ({
  asset: await getAsset(parseId(params.id, "file")),
}));

export const DELETE = adminRoute<{ id: string }>(async (_req, { params }) => {
  await deleteAsset(parseId(params.id, "file"));
  return {};
});
