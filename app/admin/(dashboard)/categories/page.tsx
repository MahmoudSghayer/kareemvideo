import type { Metadata } from "next";
import { CategoriesScreen } from "@/components/admin/content/CategoriesScreen";
import { categoryItems } from "@/components/admin/content/category-items";
import { requireAdmin } from "@/lib/auth/guards";
import { listCategories } from "@/lib/content/admin/categories";
import { listDownloads } from "@/lib/content/admin/downloads";
import { listPortfolio } from "@/lib/content/admin/portfolio";

export const metadata: Metadata = { title: "Categories" };
export const dynamic = "force-dynamic";

export default async function CategoriesPage() {
  await requireAdmin();
  const [categories, cuts, downloads] = await Promise.all([listCategories(), listPortfolio({}), listDownloads({})]);
  return <CategoriesScreen categories={categories} items={categoryItems(cuts, downloads)} />;
}
