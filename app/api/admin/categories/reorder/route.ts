import { reorderCategories } from "@/lib/content/admin/categories";
import { revalidateContent } from "@/lib/content/revalidate";
import { categoryReorderSchema } from "@/lib/content/schemas";
import { adminRoute, parseJson } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = adminRoute(async (req) => {
  const { scope, ids } = await parseJson(req, categoryReorderSchema);
  await reorderCategories(scope, ids);
  revalidateContent();
  return {};
});
