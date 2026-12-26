import { bulkReviews } from "@/lib/content/admin/reviews";
import { revalidateContent } from "@/lib/content/revalidate";
import { reviewBulkSchema } from "@/lib/content/schemas";
import { adminRoute, parseJson } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = adminRoute(async (req) => {
  const result = await bulkReviews(await parseJson(req, reviewBulkSchema));
  revalidateContent();
  return result;
});
