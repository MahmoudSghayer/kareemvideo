import { parseQuery } from "@/lib/content/admin/common";
import { listReviews } from "@/lib/content/admin/reviews";
import { reviewListQuerySchema } from "@/lib/content/schemas";
import { adminRoute } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = adminRoute(async (req) => listReviews(parseQuery(req, reviewListQuerySchema)));
