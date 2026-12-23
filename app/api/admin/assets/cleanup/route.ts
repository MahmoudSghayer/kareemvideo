import { cleanupAssets } from "@/lib/content/admin/assets";
import { assetCleanupSchema } from "@/lib/content/schemas";
import { adminRoute, parseJson } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const POST = adminRoute(async (req) =>
  cleanupAssets(await parseJson(req, assetCleanupSchema)),
);
