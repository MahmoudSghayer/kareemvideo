import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CutEditor } from "@/components/admin/content/CutEditor";
import { requireAdmin } from "@/lib/auth/guards";
import { listCategories } from "@/lib/content/admin/categories";
import { listPortfolio } from "@/lib/content/admin/portfolio";

export const metadata: Metadata = { title: "Edit cut" };
export const dynamic = "force-dynamic";

export default async function EditCutPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  await requireAdmin();
  const [items, categories] = await Promise.all([listPortfolio({}), listCategories("portfolio")]);
  // Public order, so the position reads the same as on the manager.
  const ordered = [...items.filter((i) => i.isFeatured), ...items.filter((i) => !i.isFeatured)];
  const index = ordered.findIndex((i) => i.id === params.id);
  if (index < 0) notFound();
  // The site numbers only what visitors can see; this cut is counted as if it were already there.
  const shown = ordered.filter((i) => i.publicState === "live" || i.id === params.id);
  const onSite = { position: shown.findIndex((i) => i.id === params.id) + 1, total: shown.length };
  return <CutEditor key={params.id} item={ordered[index]!} categories={categories} position={index + 1} total={ordered.length} onSite={onSite} />;
}
