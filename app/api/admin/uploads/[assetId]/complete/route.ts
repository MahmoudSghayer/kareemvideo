import { z } from "zod";
import { adminRoute, parseJson } from "@/lib/http/admin-route";
import { uploadMetaSchema } from "@/lib/storage/schemas";
import { completeUpload, parseAssetId } from "@/lib/storage/uploads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const body = z.object({ meta: uploadMetaSchema.optional() });

export const POST = adminRoute<{ assetId: string }>(async (req, { params }) => {
  const id = parseAssetId(params.assetId);
  const { meta } = await parseJson(req, body);
  return completeUpload(id, meta);
});
