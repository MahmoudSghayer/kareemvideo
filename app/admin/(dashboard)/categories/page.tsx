import type { Metadata } from "next";
import { CategoriesScreen, type CategoryItem } from "@/components/admin/content/CategoriesScreen";
import { previewUrl } from "@/components/admin/content/model";
import { requireAdmin } from "@/lib/auth/guards";
import { listCategories } from "@/lib/content/admin/categories";
import { listDownloads } from "@/lib/content/admin/downloads";
import { listPortfolio } from "@/lib/content/admin/portfolio";

export const metadata: Metadata = { title: "Categories" };
export const dynamic = "force-dynamic";

export default async function CategoriesPage() {
  await requireAdmin();
  const [categories, cuts, downloads] = await Promise.all([listCategories(), listPortfolio({}), listDownloads({})]);
  const items: CategoryItem[] = [
    ...cuts.map((c) => ({ id: c.id, scope: "portfolio" as const, title: c.title, categoryId: c.categoryId, state: c.publicState, image: previewUrl(c), palette: c.palette })),
    ...downloads.map((d) => ({ id: d.id, scope: "download" as const, title: d.title, categoryId: d.categoryId, state: d.publicState, image: d.cover?.url ?? null, palette: null })),
  ];
  return <CategoriesScreen categories={categories} items={items} />;
}
