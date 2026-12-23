import { z } from "zod";
import { adminRoute, parseJson } from "@/lib/http/admin-route";
import { MAX_PARTS_PER_SIGN } from "@/lib/storage/multipart";
import { parseAssetId, signParts } from "@/lib/storage/uploads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const body = z.object({
  partNumbers: z
    .array(z.int().min(1))
    .min(1)
    .max(MAX_PARTS_PER_SIGN)
    .refine((list) => new Set(list).size === list.length, "Part numbers must be unique"),
});

export const POST = adminRoute<{ assetId: string }>(async (req, { params }) => {
  const id = parseAssetId(params.assetId);
  const { partNumbers } = await parseJson(req, body);
  return signParts(id, partNumbers);
});
