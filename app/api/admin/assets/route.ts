import { listAssets } from "@/lib/content/admin/assets";
import { parseQuery } from "@/lib/content/admin/common";
import { assetListQuerySchema } from "@/lib/content/schemas";
import { adminRoute } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = adminRoute(async (req) => listAssets(parseQuery(req, assetListQuerySchema)));
