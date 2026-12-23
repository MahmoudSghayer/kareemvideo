import { adminRoute } from "@/lib/http/admin-route";
import { abortUpload, parseAssetId } from "@/lib/storage/uploads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = adminRoute<{ assetId: string }>(async (_req, { params }) => {
  await abortUpload(parseAssetId(params.assetId));
  return {};
});
