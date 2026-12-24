import type { Metadata } from "next";
import { PortfolioManager } from "@/components/admin/content/PortfolioManager";
import type { StatusFilter } from "@/components/admin/content/model";
import { requireAdmin } from "@/lib/auth/guards";
import { listCategories } from "@/lib/content/admin/categories";
import { listPortfolio } from "@/lib/content/admin/portfolio";

export const metadata: Metadata = { title: "Featured Cuts" };
export const dynamic = "force-dynamic";

const STATUSES: StatusFilter[] = ["all", "published", "draft", "hidden"];

export default async function PortfolioPage(
  props: {
    searchParams: Promise<{ status?: string; category?: string; missing?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  await requireAdmin();
  const [items, categories] = await Promise.all([listPortfolio({}), listCategories("portfolio")]);
  const { status, category, missing } = searchParams;
  const known = category === "none" || categories.some((c) => c.id === category);
  return (
    <PortfolioManager
      items={items}
      categories={categories}
      initialFilters={{
        q: "",
        status: STATUSES.find((s) => s === status) ?? "all",
        category: known ? category! : "all",
        missingCover: missing === "cover",
      }}
    />
  );
}
