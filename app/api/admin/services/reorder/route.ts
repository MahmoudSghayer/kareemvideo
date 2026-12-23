import { reorderServices } from "@/lib/content/admin/services";
import { revalidateContent } from "@/lib/content/revalidate";
import { reorderSchema } from "@/lib/content/schemas";
import { adminRoute, parseJson } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = adminRoute(async (req) => {
  await reorderServices((await parseJson(req, reorderSchema)).ids);
  revalidateContent();
  return {};
});
