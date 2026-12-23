import type { Metadata } from "next";
import { CutEditor } from "@/components/admin/content/CutEditor";
import { requireAdmin } from "@/lib/auth/guards";
import { listCategories } from "@/lib/content/admin/categories";
import { listPortfolio } from "@/lib/content/admin/portfolio";

export const metadata: Metadata = { title: "New cut" };
export const dynamic = "force-dynamic";

export default async function NewCutPage() {
  await requireAdmin();
  const [items, categories] = await Promise.all([listPortfolio({}), listCategories("portfolio")]);
  const total = items.filter((i) => i.publicState === "live").length + 1;
  return <CutEditor item={null} categories={categories} position={null} total={0} onSite={{ position: total, total }} />;
}
