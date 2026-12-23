import { z } from "zod";
import { adminRoute, parseJson } from "@/lib/http/admin-route";
import { uploadMetaSchema } from "@/lib/storage/schemas";
import { UPLOAD_PURPOSES } from "@/lib/storage/file-rules";
import { createUpload } from "@/lib/storage/uploads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const body = z.object({
  purpose: z.enum(UPLOAD_PURPOSES),
  filename: z.string().min(1).max(1000),
  contentType: z.string().max(200),
  size: z.int().nonnegative(),
  meta: uploadMetaSchema.optional(),
});

export const POST = adminRoute(async (req) => createUpload(await parseJson(req, body)));
