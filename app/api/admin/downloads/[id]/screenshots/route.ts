import { setScreenshots } from "@/lib/content/admin/downloads";
import { parseId } from "@/lib/content/admin/common";
import { revalidateContent } from "@/lib/content/revalidate";
import { screenshotsSchema } from "@/lib/content/schemas";
import { adminRoute, parseJson } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const PUT = adminRoute<{ id: string }>(async (req, { params }) => {
  const id = parseId(params.id, "download");
  const body = await parseJson(req, screenshotsSchema);
  const download = await setScreenshots(id, body.assetIds);
  revalidateContent();
  return { download };
});
