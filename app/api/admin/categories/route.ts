import { createCategory, listCategories } from "@/lib/content/admin/categories";
import { parseQuery } from "@/lib/content/admin/common";
import { revalidateContent } from "@/lib/content/revalidate";
import { categoryCreateSchema, categoryQuerySchema } from "@/lib/content/schemas";
import { adminRoute, parseJson } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = adminRoute(async (req) => ({
  categories: await listCategories(parseQuery(req, categoryQuerySchema).scope),
}));

export const POST = adminRoute(async (req) => {
  const category = await createCategory(await parseJson(req, categoryCreateSchema));
  revalidateContent();
  return { category };
});
