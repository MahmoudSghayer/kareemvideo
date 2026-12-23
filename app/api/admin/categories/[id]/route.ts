import { deleteCategory, updateCategory } from "@/lib/content/admin/categories";
import { parseId } from "@/lib/content/admin/common";
import { revalidateContent } from "@/lib/content/revalidate";
import { categoryUpdateSchema } from "@/lib/content/schemas";
import { adminRoute, parseJson } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const PATCH = adminRoute<{ id: string }>(async (req, { params }) => {
  const id = parseId(params.id, "category");
  const category = await updateCategory(id, await parseJson(req, categoryUpdateSchema));
  revalidateContent();
  return { category };
});

export const DELETE = adminRoute<{ id: string }>(async (_req, { params }) => {
  const result = await deleteCategory(parseId(params.id, "category"));
  revalidateContent();
  return result;
});
