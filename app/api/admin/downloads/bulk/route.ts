import { bulkDownloads } from "@/lib/content/admin/downloads";
import { revalidateContent } from "@/lib/content/revalidate";
import { downloadBulkSchema } from "@/lib/content/schemas";
import { adminRoute, parseJson } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const POST = adminRoute(async (req) => {
  const result = await bulkDownloads(await parseJson(req, downloadBulkSchema));
  revalidateContent();
  return result;
});
