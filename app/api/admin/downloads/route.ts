import { createDownload, listDownloads } from "@/lib/content/admin/downloads";
import { parseQuery } from "@/lib/content/admin/common";
import { revalidateContent } from "@/lib/content/revalidate";
import { downloadCreateSchema, downloadQuerySchema } from "@/lib/content/schemas";
import { adminRoute, parseJson } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = adminRoute(async (req) => ({
  downloads: await listDownloads(parseQuery(req, downloadQuerySchema)),
}));

export const POST = adminRoute(async (req) => {
  const download = await createDownload(await parseJson(req, downloadCreateSchema));
  revalidateContent();
  return { download };
});
