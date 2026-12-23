import { bulkPortfolio } from "@/lib/content/admin/portfolio";
import { revalidateContent } from "@/lib/content/revalidate";
import { portfolioBulkSchema } from "@/lib/content/schemas";
import { adminRoute, parseJson } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const POST = adminRoute(async (req) => {
  const result = await bulkPortfolio(await parseJson(req, portfolioBulkSchema));
  revalidateContent();
  return result;
});
