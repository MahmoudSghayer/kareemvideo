import { z } from "zod";
import { adminRoute, parseJson } from "@/lib/http/admin-route";
import { MAX_PARTS } from "@/lib/storage/multipart";
import { uploadMetaSchema } from "@/lib/storage/schemas";
import { completeUpload, parseAssetId } from "@/lib/storage/uploads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const part = z.object({
  partNumber: z.int().min(1).max(MAX_PARTS),
  etag: z.string().min(1).max(200),
});
const body = z.object({
  meta: uploadMetaSchema.optional(),
  /** Required for multipart uploads. */
  parts: z.array(part).max(MAX_PARTS).optional(),
});

export const POST = adminRoute<{ assetId: string }>(async (req, { params }) => {
  const id = parseAssetId(params.assetId);
  const { meta, parts } = await parseJson(req, body);
  return completeUpload(id, meta, parts);
});
